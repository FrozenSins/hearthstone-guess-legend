import type { HintType } from "./cardTypes";
const penalties: Record<HintType, number> = { stats: 10, effect: 15, flavour: 20 };
export function calculateScore(mistakes: number, hints: HintType[]): number {
  return Math.max(0, 100 - mistakes * 30 - hints.reduce((sum, hint) => sum + penalties[hint], 0));
}
