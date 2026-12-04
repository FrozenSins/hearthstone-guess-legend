import type { CardRecord, RoundState } from "./cardTypes";
import { belongsInMistakeCollection, roundEventId, xpForRoundStatus } from "./roundAccounting";

export interface FinishedRoundRecord {
  sessionId: string;
  mode: string;
  card: CardRecord;
  round: RoundState;
  roundIndex: number;
}

/** Narrow persistence port keeps transaction orchestration testable without Tauri. */
export interface RoundPersistencePort {
  begin(): Promise<void>;
  hasRound(id: string): Promise<boolean>;
  insertRound(id: string, record: FinishedRoundRecord): Promise<void>;
  insertXp(id: string, amount: number, reason: string): Promise<void>;
  upsertMistake(record: FinishedRoundRecord): Promise<void>;
  removeMistake(cardId: string): Promise<void>;
  refreshAchievements(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

/**
 * Persists a finished round and all derived effects as one transaction.
 * The stable round ID makes repeated callbacks (answer -> next, or restore)
 * harmless: an already committed event is not processed a second time.
 */
export async function persistFinishedRound(
  port: RoundPersistencePort,
  record: FinishedRoundRecord
): Promise<boolean> {
  if (!record.sessionId.trim()) throw new Error("Не задан идентификатор игровой сессии.");
  if (!Number.isInteger(record.roundIndex) || record.roundIndex < 0) throw new Error("Некорректный номер раунда.");
  if (!record.card.id || record.round.cardId !== record.card.id) throw new Error("Карта результата не совпадает с текущим раундом.");
  if (!(record.round.status === "won" || record.round.status === "lost" || record.round.status === "skipped")) {
    throw new Error("Нельзя сохранять незавершённый раунд.");
  }
  if (!Number.isFinite(record.round.score) || record.round.score < 0 ||
      !Array.isArray(record.round.mistakes) || !Array.isArray(record.round.usedHints)) {
    throw new Error("Результат раунда содержит некорректные данные.");
  }

  const id = roundEventId(record.sessionId, record.roundIndex);
  await port.begin();
  try {
    if (await port.hasRound(id)) {
      await port.commit();
      return false;
    }

    await port.insertRound(id, record);
    const xp = xpForRoundStatus(record.round.status);
    if (xp > 0) await port.insertXp(id, xp, "Правильный ответ");

    if (belongsInMistakeCollection(record.round.status)) await port.upsertMistake(record);
    else await port.removeMistake(record.card.id);

    await port.refreshAchievements();
    await port.commit();
    return true;
  } catch (error) {
    try { await port.rollback(); } catch { /* preserve the original failure */ }
    throw error;
  }
}
