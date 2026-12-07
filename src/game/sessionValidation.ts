import type { CardRecord, HintType, RoundState, RoundStatus } from "./cardTypes";
type GameMode = "classic" | "endless" | "practice" | "hard" | "voice";

const MODES = new Set<GameMode>(["classic", "endless", "practice", "hard", "voice"]);
const HINTS = new Set<HintType>(["stats", "effect", "flavour"]);
const STATUSES = new Set<RoundStatus>(["playing", "won", "lost", "skipped"]);

function isCard(value: unknown): value is CardRecord {
  if (!value || typeof value !== "object") return false;
  const card = value as Partial<CardRecord>;
  return typeof card.id === "string" && card.id.trim().length > 0 &&
    typeof card.nameRu === "string" && card.nameRu.trim().length > 0 &&
    Array.isArray(card.aliasesRu) && card.aliasesRu.every(x => typeof x === "string") &&
    typeof card.expansion === "string" && typeof card.cardClass === "string" &&
    typeof card.cardType === "string" && Number.isFinite(card.manaCost) &&
    card.rarity === "legendary" && typeof card.effect === "string" &&
    typeof card.flavourText === "string" && typeof card.audioVerified === "boolean" &&
    typeof card.playable === "boolean" &&
    (card.audioPaths === undefined || (Array.isArray(card.audioPaths) && card.audioPaths.every(x => typeof x === "string" && x.length > 0))) &&
    (card.audioVerified !== true || (Array.isArray(card.audioPaths) && card.audioPaths.length > 0)) &&
    (card.artPath === undefined || typeof card.artPath === "string") &&
    (card.attack === undefined || Number.isFinite(card.attack)) &&
    (card.health === undefined || Number.isFinite(card.health)) &&
    (card.durability === undefined || Number.isFinite(card.durability)) &&
    (card.armor === undefined || Number.isFinite(card.armor));
}

function isRound(value: unknown): value is RoundState {
  if (!value || typeof value !== "object") return false;
  const round = value as Partial<RoundState>;
  return typeof round.cardId === "string" && STATUSES.has(round.status as RoundStatus) &&
    Array.isArray(round.mistakes) && round.mistakes.every(x => typeof x === "string") &&
    Array.isArray(round.usedHints) && round.usedHints.every(x => HINTS.has(x)) &&
    new Set(round.usedHints).size === round.usedHints.length &&
    typeof round.answer === "string" && typeof round.score === "number" && Number.isInteger(round.score) && round.score >= 0 && round.score <= 100;
}

/** Validate persisted data before it is offered for recovery. Finished rounds are valid too. */
export function validatePersistedGame(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const state = value as { sessionId?: unknown; mode?: unknown; cards?: unknown[]; order?: unknown[]; index?: unknown; round?: unknown; completed?: unknown };
  if (typeof state.sessionId !== "string" || !state.sessionId.trim() ||
      !MODES.has(state.mode as GameMode) || !Array.isArray(state.cards) || !state.cards.length ||
      !state.cards.every(isCard) || !Array.isArray(state.order) || !state.order.length ||
      !Number.isInteger(state.index) || (state.index as number) < 0 ||
      (state.index as number) >= state.order.length || !Number.isInteger(state.completed) ||
      (state.completed as number) < 0 || (state.completed as number) < (state.index as number) || !isRound(state.round)) return false;

  const cards = state.cards as CardRecord[];
  const order = state.order as string[];
  const round = state.round as RoundState;
  const ids = cards.map(card => card.id);
  if (new Set(ids).size !== ids.length) return false;
  if (cards.some(card => !card.playable || (state.mode === "voice" && !card.audioVerified))) return false;
  if (order.length !== cards.length || order.some(id => !ids.includes(id))) return false;
  if (new Set(order).size !== order.length) return false;
  if ((state.mode === "voice" || state.mode === "hard") && round.usedHints.length > 0) return false;
  if (round.status === "playing" && round.score !== 0) return false;
  if (round.status === "won" && !round.answer.trim()) return false;
  return round.cardId === order[state.index as number];
}
