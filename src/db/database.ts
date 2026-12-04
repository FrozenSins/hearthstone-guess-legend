import Database from "@tauri-apps/plugin-sql";
import type { CardRecord, RoundState } from "../game/cardTypes";
import { persistFinishedRound, type RoundPersistencePort } from "../game/roundPersistence";
import type { GameMode, PersistedGameState } from "../game/gameStore";
import { validatePersistedGame } from "../game/sessionValidation";
import { roundEventId } from "../game/roundAccounting";
import { createPendingWriteBarrier } from "./pendingWriteBarrier";
import type { PlayerProfile } from "../profile/profileTypes";
import { ACHIEVEMENTS, buildAchievementViews, type AchievementMetrics, type AchievementView } from "../achievements/definitions";

let databasePromise: Promise<Database> | null = null;
let activeGameWriteQueue: Promise<void> = Promise.resolve();
let finishedRoundWriteQueue: Promise<void> = Promise.resolve();
const finishedRoundBarrier = createPendingWriteBarrier();

export async function getDatabase(): Promise<Database> {
  if (!databasePromise) databasePromise = Database.load("sqlite:game.db");
  return databasePromise;
}

export async function initializeDatabase(): Promise<void> {
  const db = await getDatabase();
  await db.execute(`CREATE TABLE IF NOT EXISTS app_metadata (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)`);
  await db.execute(`CREATE TABLE IF NOT EXISTS user_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await db.execute(`CREATE TABLE IF NOT EXISTS error_log (id TEXT PRIMARY KEY NOT NULL, type TEXT NOT NULL, message TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await db.execute(`CREATE TABLE IF NOT EXISTS player_profile (id INTEGER PRIMARY KEY CHECK (id = 1), profile_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await db.execute(`CREATE TABLE IF NOT EXISTS xp_events (source_id TEXT PRIMARY KEY NOT NULL, amount INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await db.execute(`CREATE TABLE IF NOT EXISTS achievement_unlocks (achievement_id TEXT PRIMARY KEY NOT NULL, unlocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await db.execute(`CREATE TABLE IF NOT EXISTS game_sessions (id TEXT PRIMARY KEY NOT NULL, mode TEXT NOT NULL, state_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await db.execute(`CREATE TABLE IF NOT EXISTS game_rounds (
    id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL, mode TEXT NOT NULL, card_id TEXT NOT NULL,
    card_json TEXT NOT NULL, status TEXT NOT NULL, mistakes INTEGER NOT NULL, hints INTEGER NOT NULL,
    score INTEGER NOT NULL, completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await db.execute(`CREATE TABLE IF NOT EXISTS mistake_collection (
    card_id TEXT PRIMARY KEY NOT NULL, card_json TEXT NOT NULL, last_status TEXT NOT NULL,
    mistakes INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await db.execute(`INSERT OR IGNORE INTO app_metadata (key, value) VALUES ('schema_version', '4')`);
  await db.execute(`UPDATE app_metadata SET value = '4' WHERE key = 'schema_version'`);
  await refreshAchievementUnlocks();
}

export async function saveImportedCards(cards: CardRecord[]): Promise<void> {
  if (!cards.length) throw new Error("Нельзя заменить каталог пустым набором карт.");
  const ids = new Set<string>();
  for (const card of cards) {
    if (!card.id || ids.has(card.id)) throw new Error(`Повторяющийся или пустой ID карты: ${card.id || "(пусто)"}.`);
    ids.add(card.id);
  }

  const db = await getDatabase();
  await db.execute(`CREATE TABLE IF NOT EXISTS card_catalog (id TEXT PRIMARY KEY NOT NULL, card_json TEXT NOT NULL, imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await db.execute("BEGIN TRANSACTION");
  try {
    // Каталог заменяется целиком: записи от предыдущего импорта не остаются устаревшими.
    await db.execute("DELETE FROM card_catalog");
    for (const card of cards) {
      await db.execute(
        'INSERT INTO card_catalog (id, card_json, imported_at) VALUES ($1, $2, CURRENT_TIMESTAMP)',
        [card.id, JSON.stringify(card)]
      );
    }
    await db.execute("COMMIT");
  } catch (error) {
    await db.execute("ROLLBACK");
    throw error;
  }
}

export async function loadImportedCards(): Promise<CardRecord[]> {
  const db = await getDatabase();
  await db.execute(`CREATE TABLE IF NOT EXISTS card_catalog (id TEXT PRIMARY KEY NOT NULL, card_json TEXT NOT NULL, imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  const rows = await db.select<{ card_json: string }[]>('SELECT card_json FROM card_catalog ORDER BY id');
  return rows.map(row => JSON.parse(row.card_json) as CardRecord);
}

export function saveActiveGame(state: PersistedGameState): Promise<void> {
  const operation = activeGameWriteQueue.then(async () => {
    // A snapshot that has advanced past a finished round must not reach disk
    // before that round's result, XP and achievements have committed.
    await finishedRoundBarrier.wait();
    const db = await getDatabase();
    await db.execute(
      `INSERT OR REPLACE INTO game_sessions (id, mode, state_json, updated_at) VALUES ('active', $1, $2, CURRENT_TIMESTAMP)`,
      [state.mode, JSON.stringify(state)]
    );
  });
  // Keep the queue alive after a failed write; the caller still receives the failure.
  activeGameWriteQueue = operation.catch(() => undefined);
  return operation;
}

export async function loadActiveGame(): Promise<PersistedGameState | null> {
  await activeGameWriteQueue;
  const db = await getDatabase();
  const rows = await db.select<{ state_json: string }[]>(`SELECT state_json FROM game_sessions WHERE id = 'active' LIMIT 1`);
  if (!rows.length) return null;
  try {
    const parsed: unknown = JSON.parse(rows[0].state_json);
    return validatePersistedGame(parsed) ? parsed as PersistedGameState : null;
  } catch { return null; }
}

export function clearActiveGame(): Promise<void> {
  const operation = Promise.all([activeGameWriteQueue, finishedRoundBarrier.wait()]).then(async () => {
    const db = await getDatabase();
    await db.execute(`DELETE FROM game_sessions WHERE id = 'active'`);
  });
  activeGameWriteQueue = operation.catch(() => undefined);
  return operation;
}

export function recordFinishedRound(
  sessionId: string, mode: GameMode, card: CardRecord, round: RoundState, roundIndex: number
): Promise<void> {
  const eventId = roundEventId(sessionId, roundIndex);
  const operation = finishedRoundWriteQueue.then(() => recordFinishedRoundNow(sessionId, mode, card, round, roundIndex));
  finishedRoundWriteQueue = operation.catch(() => undefined);
  return finishedRoundBarrier.track(eventId, operation);
}

async function recordFinishedRoundNow(
  sessionId: string, mode: GameMode, card: CardRecord, round: RoundState, roundIndex: number
): Promise<void> {
  const db = await getDatabase();
  const port: RoundPersistencePort = {
    begin: async () => { await db.execute("BEGIN TRANSACTION"); },
    hasRound: async id => (await db.select<{ id: string }[]>("SELECT id FROM game_rounds WHERE id = $1 LIMIT 1", [id])).length > 0,
    insertRound: async (id, record) => {
      await db.execute(
        `INSERT INTO game_rounds (id, session_id, mode, card_id, card_json, status, mistakes, hints, score)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, record.sessionId, record.mode, record.card.id, JSON.stringify(record.card), record.round.status,
          record.round.mistakes.length, record.round.usedHints.length, record.round.score]
      );
    },
    insertXp: async (id, amount, reason) => {
      await db.execute(`INSERT OR IGNORE INTO xp_events (source_id, amount, reason) VALUES ($1, $2, $3)`, [id, amount, reason]);
    },
    upsertMistake: async record => {
      await db.execute(
        `INSERT OR REPLACE INTO mistake_collection (card_id, card_json, last_status, mistakes, updated_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
        [record.card.id, JSON.stringify(record.card), record.round.status, record.round.mistakes.length]
      );
    },
    removeMistake: async cardId => { await db.execute(`DELETE FROM mistake_collection WHERE card_id = $1`, [cardId]); },
    refreshAchievements: refreshAchievementUnlocks,
    commit: async () => { await db.execute("COMMIT"); },
    rollback: async () => { await db.execute("ROLLBACK"); }
  };
  await persistFinishedRound(port, { sessionId, mode, card, round, roundIndex });
}

export interface GameStatisticsRow {
  mode: string; rounds: number; won: number; not_won: number; points: number; hints: number;
}
export async function loadGameStatistics(): Promise<GameStatisticsRow[]> {
  const db = await getDatabase();
  return db.select<GameStatisticsRow[]>(`
    SELECT mode, COUNT(*) AS rounds,
      SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) AS won,
      SUM(CASE WHEN status <> 'won' THEN 1 ELSE 0 END) AS not_won,
      SUM(score) AS points, SUM(hints) AS hints
    FROM game_rounds GROUP BY mode ORDER BY mode
  `);
}

export async function loadMistakeCollection(): Promise<CardRecord[]> {
  const db = await getDatabase();
  const rows = await db.select<{ card_json: string }[]>(`SELECT card_json FROM mistake_collection ORDER BY updated_at DESC`);
  return rows.map(row => JSON.parse(row.card_json) as CardRecord);
}


export async function loadPlayerProfile(): Promise<PlayerProfile | null> {
  const db = await getDatabase();
  const rows = await db.select<{ profile_json: string }[]>(`SELECT profile_json FROM player_profile WHERE id = 1 LIMIT 1`);
  if (!rows.length) return null;
  try {
    const value = JSON.parse(rows[0].profile_json) as PlayerProfile;
    if (typeof value.displayName !== "string" || typeof value.avatar !== "string") return null;
    return value;
  } catch { return null; }
}

export async function savePlayerProfile(profile: PlayerProfile): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    `INSERT OR REPLACE INTO player_profile (id, profile_json, updated_at) VALUES (1, $1, CURRENT_TIMESTAMP)`,
    [JSON.stringify(profile)]
  );
}

export async function awardRoundXp(sessionId: string, roundIndex: number, amount: number, reason: string): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    `INSERT OR IGNORE INTO xp_events (source_id, amount, reason) VALUES ($1, $2, $3)`,
    [`${sessionId}:${roundIndex}`, Math.max(0, Math.floor(amount)), reason]
  );
}

export async function loadTotalXp(): Promise<number> {
  const db = await getDatabase();
  const rows = await db.select<{ total: number | null }[]>(`SELECT SUM(amount) AS total FROM xp_events`);
  return Number(rows[0]?.total ?? 0);
}


async function readAchievementMetrics(): Promise<AchievementMetrics> {
  const db = await getDatabase();
  const rows = await db.select<{
    rounds: number | null; wins: number | null; perfect: number | null;
    voice_wins: number | null; hard_wins: number | null; points: number | null; unique_cards: number | null;
  }[]>(`SELECT COUNT(*) AS rounds,
      SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) AS wins,
      SUM(CASE WHEN status = 'won' AND mistakes = 0 AND hints = 0 THEN 1 ELSE 0 END) AS perfect,
      SUM(CASE WHEN status = 'won' AND mode = 'voice' THEN 1 ELSE 0 END) AS voice_wins,
      SUM(CASE WHEN status = 'won' AND mode = 'hard' THEN 1 ELSE 0 END) AS hard_wins,
      SUM(score) AS points, COUNT(DISTINCT card_id) AS unique_cards FROM game_rounds`);
  const row = rows[0];
  return {
    rounds: Number(row?.rounds ?? 0), wins: Number(row?.wins ?? 0),
    perfect: Number(row?.perfect ?? 0), voiceWins: Number(row?.voice_wins ?? 0),
    hardWins: Number(row?.hard_wins ?? 0), points: Number(row?.points ?? 0),
    uniqueCards: Number(row?.unique_cards ?? 0)
  };
}

export async function refreshAchievementUnlocks(): Promise<void> {
  const db = await getDatabase();
  const metrics = await readAchievementMetrics();
  for (const achievement of ACHIEVEMENTS) {
    if (metrics[achievement.metric] >= achievement.target) {
      await db.execute(
        `INSERT OR IGNORE INTO achievement_unlocks (achievement_id) VALUES ($1)`,
        [achievement.id]
      );
    }
  }
}

export async function loadAchievements(): Promise<AchievementView[]> {
  const db = await getDatabase();
  const [metrics, rows] = await Promise.all([
    readAchievementMetrics(),
    db.select<{ achievement_id: string; unlocked_at: string }[]>(
      `SELECT achievement_id, unlocked_at FROM achievement_unlocks ORDER BY unlocked_at`
    )
  ]);
  const unlocked = Object.fromEntries(rows.map(row => [row.achievement_id, row.unlocked_at]));
  return buildAchievementViews(metrics, unlocked);
}


export interface ErrorLogEntry {
  id: string; type: string; message: string; details: string; created_at: string;
}

export async function addErrorLogEntry(entry: { type: string; message: string; details?: string }): Promise<void> {
  const db = await getDatabase();
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await db.execute(
    `INSERT INTO error_log (id, type, message, details) VALUES ($1, $2, $3, $4)`,
    [id, entry.type.slice(0, 80), entry.message.slice(0, 2000), (entry.details ?? "").slice(0, 4000)]
  );
  await db.execute(`DELETE FROM error_log WHERE id NOT IN (SELECT id FROM error_log ORDER BY created_at DESC LIMIT 200)`);
}

export async function loadRecentErrorLogs(limit = 20): Promise<ErrorLogEntry[]> {
  const db = await getDatabase();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  return db.select<ErrorLogEntry[]>(
    `SELECT id, type, message, details, created_at FROM error_log ORDER BY created_at DESC LIMIT ${safeLimit}`
  );
}

export async function clearErrorLog(): Promise<void> {
  const db = await getDatabase();
  await db.execute(`DELETE FROM error_log`);
}
