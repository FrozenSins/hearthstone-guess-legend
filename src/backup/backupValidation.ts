import { ACHIEVEMENTS } from "../achievements/definitions";
import { validatePersistedGame } from "../game/sessionValidation";

export type BackupRow = Record<string, unknown>;
export const BACKUP_FORMAT = "hearthstone-guess-legend-backup" as const;
export const BACKUP_VERSION = 1 as const;
const TABLES = ["player_profile", "xp_events", "game_sessions", "game_rounds", "mistake_collection", "achievement_unlocks", "user_settings"] as const;
const MODES = new Set(["classic", "endless", "practice", "hard", "voice"]);
const ROUND_STATUSES = new Set(["won", "lost", "skipped"]);
const HINTS = new Set(["stats", "effect", "flavour"]);
const ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map(item => item.id));
const BOOL_SETTINGS = ["cardVoicesEnabled", "musicEnabled", "interfaceSoundsEnabled", "correctAnswerEnabled", "incorrectAnswerEnabled", "hintsEnabled"];
const VOLUME_SETTINGS = ["voiceVolume", "musicVolume", "effectsVolume"];

export interface BackupPayloadLike {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  appSettings: unknown;
  data: object;
}

function isRecord(value: unknown): value is BackupRow {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function nonNegativeInt(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}
function parseJson(value: unknown, label: string): unknown {
  if (typeof value !== "string") throw new Error(`${label}: ожидалась строка JSON.`);
  try { return JSON.parse(value) as unknown; }
  catch { throw new Error(`${label}: повреждён JSON.`); }
}
function assertCardJson(raw: unknown, expectedId: unknown, label: string): void {
  const card = parseJson(raw, label);
  if (!isRecord(card) || !nonEmptyString(card.id) || card.id !== expectedId ||
      !nonEmptyString(card.nameRu) || card.rarity !== "legendary" ||
      !Array.isArray(card.aliasesRu) || !card.aliasesRu.every(x => typeof x === "string") ||
      !nonEmptyString(card.expansion) || !nonEmptyString(card.cardClass) || !nonEmptyString(card.cardType) ||
      typeof card.manaCost !== "number" || !Number.isFinite(card.manaCost) ||
      typeof card.effect !== "string" || typeof card.flavourText !== "string") {
    throw new Error(`${label}: данные карты не соответствуют её ID или структуре.`);
  }
}
function validateSettings(settings: unknown): asserts settings is Record<string, unknown> {
  if (!isRecord(settings) || !isRecord(settings.audio) || typeof settings.windowScale !== "number" ||
      !Number.isFinite(settings.windowScale) || settings.windowScale < 80 || settings.windowScale > 140) {
    throw new Error("В резервной копии отсутствуют корректные настройки приложения.");
  }
  const audio = settings.audio;
  if (BOOL_SETTINGS.some(key => typeof audio[key] !== "boolean") ||
      VOLUME_SETTINGS.some(key => typeof audio[key] !== "number" || !Number.isFinite(audio[key]) || (audio[key] as number) < 0 || (audio[key] as number) > 100)) {
    throw new Error("В резервной копии содержатся некорректные параметры звука.");
  }
}

/** Validate every imported section and its cross-record relationships before opening a DB transaction. */
export function validateBackupPayload(value: unknown): asserts value is BackupPayloadLike {
  if (!isRecord(value) || value.format !== BACKUP_FORMAT || value.version !== BACKUP_VERSION ||
      !nonEmptyString(value.createdAt) || !Number.isFinite(Date.parse(value.createdAt)) || !isRecord(value.data)) {
    throw new Error("Файл не является резервной копией этой игры или имеет неподдерживаемую версию.");
  }
  validateSettings(value.appSettings);
  const data = value.data;
  for (const table of TABLES) {
    if (table === "achievement_unlocks" && data[table] === undefined) continue;
    if (!Array.isArray(data[table]) || !(data[table] as unknown[]).every(isRecord)) {
      throw new Error(`Повреждён раздел данных: ${table}.`);
    }
  }
  const keyByTable: Record<(typeof TABLES)[number], string> = {
    player_profile: "id", xp_events: "source_id", game_sessions: "id", game_rounds: "id",
    mistake_collection: "card_id", achievement_unlocks: "achievement_id", user_settings: "key"
  };
  for (const table of TABLES) {
    const seen = new Set<string>();
    for (const row of (data[table] ?? []) as BackupRow[]) {
      const key = row[keyByTable[table]];
      if ((typeof key !== "string" && typeof key !== "number") || String(key).trim() === "") throw new Error(`В разделе ${table} отсутствует ключ записи.`);
      if (seen.has(String(key))) throw new Error(`В резервной копии повторяется ключ ${String(key)} в разделе ${table}.`);
      seen.add(String(key));
    }
  }

  const profiles = data.player_profile as BackupRow[];
  if (profiles.length > 1 || profiles.some(row => row.id !== 1 || typeof row.profile_json !== "string")) throw new Error("Некорректная запись профиля игрока.");
  for (const row of profiles) {
    const profile = parseJson(row.profile_json, "Профиль игрока");
    if (!isRecord(profile) || typeof profile.displayName !== "string" || typeof profile.avatar !== "string" ||
        !(profile.avatarDataUrl === null || typeof profile.avatarDataUrl === "string") ||
        typeof profile.createdAt !== "string" || typeof profile.updatedAt !== "string") throw new Error("Некорректное содержимое профиля игрока.");
  }

  const rounds = data.game_rounds as BackupRow[];
  const roundsById = new Map<string, BackupRow>();
  for (const row of rounds) {
    if (!["id", "session_id", "mode", "card_id", "card_json", "status"].every(key => nonEmptyString(row[key])) ||
        !MODES.has(row.mode as string) || !ROUND_STATUSES.has(row.status as string) ||
        !nonNegativeInt(row.mistakes) || !nonNegativeInt(row.hints) || !nonNegativeInt(row.score)) throw new Error("Некорректная запись игрового раунда.");
    assertCardJson(row.card_json, row.card_id, `Раунд ${String(row.id)}`);
    const card = JSON.parse(row.card_json as string) as BackupRow;
    if ((row.hints as number) > 3) throw new Error(`Раунд ${String(row.id)} содержит некорректное число подсказок.`);
    roundsById.set(row.id as string, row);
  }

  for (const row of data.xp_events as BackupRow[]) {
    if (!nonEmptyString(row.source_id) || !nonNegativeInt(row.amount) || !nonEmptyString(row.reason)) throw new Error("Некорректные данные опыта.");
    if (row.created_at !== undefined && !nonEmptyString(row.created_at)) throw new Error("Некорректная дата события опыта.");
    const matchingRound = roundsById.get(row.source_id as string);
    if (matchingRound && matchingRound.status !== "won") throw new Error(`Опыт привязан к раунду без победы: ${String(row.source_id)}.`);
  }

  for (const row of data.game_sessions as BackupRow[]) {
    if (!nonEmptyString(row.id) || !nonEmptyString(row.mode) || !MODES.has(row.mode as string)) throw new Error("Некорректные данные игровой сессии.");
    const state = parseJson(row.state_json, `Игровая сессия ${String(row.id)}`);
    if (!validatePersistedGame(state) || !isRecord(state) || state.mode !== row.mode) throw new Error(`Игровая сессия ${String(row.id)} не прошла проверку целостности.`);
  }
  for (const row of data.mistake_collection as BackupRow[]) {
    if (!nonEmptyString(row.card_id) || !nonEmptyString(row.last_status) || !["lost", "skipped"].includes(row.last_status as string) || !nonNegativeInt(row.mistakes)) throw new Error("Некорректная запись коллекции ошибок.");
    assertCardJson(row.card_json, row.card_id, `Коллекция ошибок: ${String(row.card_id)}`);
  }
  for (const row of (data.achievement_unlocks ?? []) as BackupRow[]) {
    if (!nonEmptyString(row.achievement_id) || !ACHIEVEMENT_IDS.has(row.achievement_id as string)) throw new Error(`Неизвестное достижение: ${String(row.achievement_id)}.`);
    if (row.unlocked_at !== undefined && !nonEmptyString(row.unlocked_at)) throw new Error("Некорректная дата получения достижения.");
  }
  for (const row of data.user_settings as BackupRow[]) {
    if (!nonEmptyString(row.key) || typeof row.value !== "string") throw new Error("Некорректная пользовательская настройка.");
    parseJson(row.value, `Настройка ${row.key}`);
  }
}
