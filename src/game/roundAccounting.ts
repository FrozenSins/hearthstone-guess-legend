import type { RoundStatus } from "./cardTypes";

/** XP is granted only for a successfully guessed card. Losses and skips grant none. */
export function xpForRoundStatus(status: RoundStatus): number {
  return status === "won" ? 25 : 0;
}

/** Stable idempotency key for one completed round in a game session. */
export function roundEventId(sessionId: string, roundSequence: number): string {
  if (!sessionId.trim()) throw new Error("Не задан идентификатор игровой сессии.");
  if (!Number.isInteger(roundSequence) || roundSequence < 0) {
    throw new Error("Номер раунда должен быть целым неотрицательным числом.");
  }
  return `${sessionId}:${roundSequence}`;
}

export function belongsInMistakeCollection(status: RoundStatus): boolean {
  return status === "lost" || status === "skipped";
}
