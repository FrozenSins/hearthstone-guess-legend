import type { BackupPayloadLike, BackupRow } from "./backupValidation";

export interface BackupRestorePort {
  execute(sql: string, bindValues?: unknown[]): Promise<unknown>;
}

const TABLES = ["player_profile", "xp_events", "game_sessions", "game_rounds", "mistake_collection", "achievement_unlocks", "user_settings"] as const;
const INSERTS: Record<(typeof TABLES)[number], { columns: string[]; key: string }> = {
  player_profile: { columns: ["id", "profile_json", "updated_at"], key: "id" },
  xp_events: { columns: ["source_id", "amount", "reason", "created_at"], key: "source_id" },
  game_sessions: { columns: ["id", "mode", "state_json", "updated_at"], key: "id" },
  game_rounds: { columns: ["id", "session_id", "mode", "card_id", "card_json", "status", "mistakes", "hints", "score", "completed_at"], key: "id" },
  mistake_collection: { columns: ["card_id", "card_json", "last_status", "mistakes", "updated_at"], key: "card_id" },
  achievement_unlocks: { columns: ["achievement_id", "unlocked_at"], key: "achievement_id" },
  user_settings: { columns: ["key", "value", "updated_at"], key: "key" }
};

/** Apply a validated backup atomically. Kept independent of Tauri for real SQLite integration tests. */
export async function applyBackupRows(
  db: BackupRestorePort,
  backup: BackupPayloadLike,
  strategy: "replace" | "merge",
  refreshAchievements: () => Promise<void>
): Promise<void> {
  await db.execute("BEGIN TRANSACTION");
  try {
    if (strategy === "replace") {
      for (const table of TABLES) await db.execute(`DELETE FROM ${table}`);
    }
    for (const table of TABLES) {
      const spec = INSERTS[table];
      for (const row of ((backup.data as Record<string, BackupRow[]>)[table] ?? [])) {
        const columns = spec.columns.filter(column => row[column] !== undefined);
        if (!columns.length) continue;
        const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
        const updates = columns.filter(column => column !== spec.key).map(column => `${column} = excluded.${column}`).join(", ");
        let conflict = updates ? `DO UPDATE SET ${updates}` : "DO NOTHING";
        if (strategy === "merge") {
          if (table === "xp_events" || table === "game_rounds") conflict = "DO NOTHING";
          else if (table === "achievement_unlocks") {
            conflict = "DO UPDATE SET unlocked_at = CASE WHEN excluded.unlocked_at < achievement_unlocks.unlocked_at THEN excluded.unlocked_at ELSE achievement_unlocks.unlocked_at END";
          } else if (table === "mistake_collection") {
            conflict = "DO UPDATE SET card_json = CASE WHEN excluded.updated_at >= mistake_collection.updated_at THEN excluded.card_json ELSE mistake_collection.card_json END, last_status = CASE WHEN excluded.updated_at >= mistake_collection.updated_at THEN excluded.last_status ELSE mistake_collection.last_status END, mistakes = MAX(mistake_collection.mistakes, excluded.mistakes), updated_at = MAX(mistake_collection.updated_at, excluded.updated_at)";
          } else if (table === "game_sessions") {
            conflict = "DO UPDATE SET mode = CASE WHEN excluded.updated_at >= game_sessions.updated_at THEN excluded.mode ELSE game_sessions.mode END, state_json = CASE WHEN excluded.updated_at >= game_sessions.updated_at THEN excluded.state_json ELSE game_sessions.state_json END, updated_at = MAX(game_sessions.updated_at, excluded.updated_at)";
          }
        }
        await db.execute(
          `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) ON CONFLICT(${spec.key}) ${conflict}`,
          columns.map(column => row[column] ?? null)
        );
      }
    }
    await db.execute(
      `INSERT OR REPLACE INTO user_settings (key, value, updated_at) VALUES ('app_settings', $1, CURRENT_TIMESTAMP)`,
      [JSON.stringify(backup.appSettings)]
    );
    await refreshAchievements();
    await db.execute("COMMIT");
  } catch (error) {
    try { await db.execute("ROLLBACK"); } catch { /* preserve original restore failure */ }
    throw error;
  }
}
