import { getDatabase, refreshAchievementUnlocks } from "../db/database";
import type { AppSettings } from "../types";
import { BACKUP_FORMAT, BACKUP_VERSION, validateBackupPayload } from "./backupValidation";
import { applyBackupRows } from "./backupRestore";
export { BACKUP_FORMAT, BACKUP_VERSION } from "./backupValidation";

type Row = Record<string, unknown>;
export interface BackupPayload {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  appSettings: AppSettings;
  data: {
    player_profile: Row[];
    xp_events: Row[];
    game_sessions: Row[];
    game_rounds: Row[];
    mistake_collection: Row[];
    achievement_unlocks?: Row[];
    user_settings: Row[];
  };
}

const TABLES = ["player_profile", "xp_events", "game_sessions", "game_rounds", "mistake_collection", "achievement_unlocks", "user_settings"] as const;

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    `INSERT OR REPLACE INTO user_settings (key, value, updated_at) VALUES ('app_settings', $1, CURRENT_TIMESTAMP)`,
    [JSON.stringify(settings)]
  );
}

export async function loadAppSettings(): Promise<AppSettings | null> {
  const db = await getDatabase();
  const rows = await db.select<{ value: string }[]>(`SELECT value FROM user_settings WHERE key = 'app_settings' LIMIT 1`);
  if (!rows.length) return null;
  try {
    const value = JSON.parse(rows[0].value) as AppSettings;
    if (!value || !value.audio || typeof value.windowScale !== "number") return null;
    return value;
  } catch { return null; }
}

export async function createBackup(settings: AppSettings): Promise<BackupPayload> {
  const db = await getDatabase();
  await saveAppSettings(settings);
  const data = {} as BackupPayload["data"];
  for (const table of TABLES) {
    // Table names come only from the fixed allowlist above.
    data[table] = await db.select<Row[]>(`SELECT * FROM ${table}`) as never;
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: new Date().toISOString(), appSettings: settings, data };
}

function validateBackup(value: unknown): asserts value is BackupPayload {
  validateBackupPayload(value);
}

export async function restoreBackup(raw: unknown, strategy: "replace" | "merge"): Promise<void> {
  validateBackup(raw);
  const backup = raw;
  const db = await getDatabase();
  await applyBackupRows({ execute: (sql, bindValues) => db.execute(sql, bindValues) }, backup, strategy, refreshAchievementUnlocks);
}

export function downloadBackup(payload: BackupPayload): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `hearthstone-guess-legend-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
