export type BackupRow = Record<string, unknown>;

function timestamp(value: unknown): number {
  if (typeof value !== "string") return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}

/** Keeps the newest mistake record while retaining the largest recorded mistake count. */
export function mergeMistakeRows<T extends BackupRow>(current: T, incoming: T): T {
  const newest = timestamp(incoming.updated_at) >= timestamp(current.updated_at) ? incoming : current;
  const currentCount = typeof current.mistakes === "number" ? current.mistakes : 0;
  const incomingCount = typeof incoming.mistakes === "number" ? incoming.mistakes : 0;
  return { ...current, ...newest, mistakes: Math.max(currentCount, incomingCount) } as T;
}

/** An already unlocked achievement keeps its earliest unlock timestamp. */
export function mergeAchievementRows<T extends BackupRow>(current: T, incoming: T): T {
  return (timestamp(incoming.unlocked_at) < timestamp(current.unlocked_at) ? incoming : current) as T;
}

/** When merging backups, preserve whichever active session was saved most recently. */
export function mergeSessionRows<T extends BackupRow>(current: T, incoming: T): T {
  return (timestamp(incoming.updated_at) >= timestamp(current.updated_at) ? incoming : current) as T;
}

export function findDuplicateKeys(rows: BackupRow[], key: string): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const row of rows) {
    const value = row[key];
    if (typeof value !== "string" && typeof value !== "number") continue;
    const normalized = String(value);
    if (seen.has(normalized)) duplicates.add(normalized);
    seen.add(normalized);
  }
  return [...duplicates];
}
