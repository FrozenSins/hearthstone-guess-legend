export function normalizeAnswer(value: string): string {
  return value.toLocaleLowerCase("ru-RU").replace(/ё/g, "е").normalize("NFKC")
    .replace(/[’'`´]/g, "").replace(/[\s\-‐‑‒–—―]+/g, " ")
    .replace(/[.,!?;:()[\]{}«»"]/g, "").trim().replace(/\s+/g, " ");
}
export function matchesCardAnswer(answer: string, officialName: string, aliases: string[]): boolean {
  const normalized = normalizeAnswer(answer);
  return !!normalized && [officialName, ...aliases].some(x => normalizeAnswer(x) === normalized);
}
