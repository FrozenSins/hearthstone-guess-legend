import type { CardRecord, HintType, RoundState } from "./cardTypes";
import { matchesCardAnswer, normalizeAnswer } from "./normalizeAnswer";
import { calculateScore } from "./score";
export function canAdvanceRound(state: RoundState | null): boolean {
  return state !== null && state.status !== "playing";
}

export function createRound(card: CardRecord): RoundState {
  return { cardId: card.id, status: "playing", mistakes: [], usedHints: [], answer: "", score: 0 };
}
export function submitAnswer(card: CardRecord, state: RoundState, answer: string, maxMistakes = 3): RoundState {
  if (state.status !== "playing" || !answer.trim()) return state;
  if (matchesCardAnswer(answer, card.nameRu, card.aliasesRu)) {
    return { ...state, answer, status: "won", score: calculateScore(state.mistakes.length, state.usedHints) };
  }
  const key = normalizeAnswer(answer);
  if (!key || state.mistakes.some(x => normalizeAnswer(x) === key)) return state;
  const mistakes = [...state.mistakes, answer.trim()];
  return mistakes.length >= maxMistakes
    ? { ...state, answer, mistakes, status: "lost", score: 0 }
    : { ...state, answer, mistakes };
}
export function useHint(state: RoundState, hint: HintType): RoundState {
  if (state.status !== "playing" || state.usedHints.includes(hint)) return state;
  return { ...state, usedHints: [...state.usedHints, hint] };
}
export function skipRound(state: RoundState): RoundState {
  return state.status === "playing" ? { ...state, status: "skipped", score: 0 } : state;
}
