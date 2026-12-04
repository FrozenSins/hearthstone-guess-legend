export type UpdateManifest = {
  version: string;
  publishedAt: string;
  sizeBytes: number;
  downloadUrl: string;
  sha256: string;
  notes: string[];
};

const semverPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/;

export function compareVersions(left: string, right: string): number {
  const a = left.match(semverPattern);
  const b = right.match(semverPattern);
  if (!a || !b) throw new Error("Некорректный номер версии.");
  for (let i = 1; i <= 3; i += 1) {
    const delta = Number(a[i]) - Number(b[i]);
    if (delta !== 0) return Math.sign(delta);
  }
  if (a[4] && !b[4]) return -1;
  if (!a[4] && b[4]) return 1;
  return (a[4] ?? "").localeCompare(b[4] ?? "", undefined, { numeric: true });
}

export function parseUpdateManifest(value: unknown): UpdateManifest {
  if (!value || typeof value !== "object") throw new Error("Манифест обновления имеет неверный формат.");
  const item = value as Record<string, unknown>;
  if (typeof item.version !== "string" || !semverPattern.test(item.version)) throw new Error("В манифесте указан некорректный номер версии.");
  if (typeof item.publishedAt !== "string" || Number.isNaN(Date.parse(item.publishedAt))) throw new Error("В манифесте некорректная дата выпуска.");
  if (!Number.isSafeInteger(item.sizeBytes) || Number(item.sizeBytes) <= 0) throw new Error("В манифесте некорректный размер обновления.");
  if (typeof item.downloadUrl !== "string") throw new Error("В манифесте отсутствует ссылка на установщик.");
  let url: URL;
  try { url = new URL(item.downloadUrl); } catch { throw new Error("Ссылка на установщик некорректна."); }
  if (url.protocol !== "https:") throw new Error("Для обновлений разрешены только HTTPS-ссылки.");
  if (typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(item.sha256)) throw new Error("В манифесте некорректная SHA-256 контрольная сумма.");
  if (!Array.isArray(item.notes) || item.notes.length > 50 || !item.notes.every(note => typeof note === "string" && note.length <= 500)) throw new Error("Список изменений имеет неверный формат.");
  return { version: item.version, publishedAt: item.publishedAt, sizeBytes: Number(item.sizeBytes), downloadUrl: url.toString(), sha256: item.sha256.toLowerCase(), notes: item.notes as string[] };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} МБ`;
}
