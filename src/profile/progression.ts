export interface ProgressionState {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  totalXp: number;
  rank: string;
  nextRank: string | null;
}

const RANKS = [
  { level: 1, name: "Ученик" },
  { level: 3, name: "Искатель приключений" },
  { level: 5, name: "Следопыт" },
  { level: 7, name: "Ветеран" },
  { level: 9, name: "Герой Азерота" },
  { level: 11, name: "Чемпион" },
  { level: 13, name: "Мастер легенд" },
  { level: 15, name: "Легенда" }
];

export function xpRequiredForLevel(level: number): number {
  return 100 + Math.max(0, level - 1) * 35;
}

export function getProgression(totalXp: number): ProgressionState {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let required = xpRequiredForLevel(level);
  while (remaining >= required && level < 100) {
    remaining -= required;
    level += 1;
    required = xpRequiredForLevel(level);
  }
  const rankIndex = RANKS.reduce((found, rank, index) => level >= rank.level ? index : found, 0);
  return {
    level,
    currentLevelXp: remaining,
    nextLevelXp: required,
    totalXp: Math.max(0, Math.floor(totalXp)),
    rank: RANKS[rankIndex].name,
    nextRank: RANKS[rankIndex + 1]?.name ?? null
  };
}
