import { create } from "zustand";
import type { CardRecord, HintType, RoundState } from "./cardTypes";
import { canAdvanceRound, createRound, skipRound, submitAnswer, useHint } from "./gameEngine";
import { validatePersistedGame } from "./sessionValidation";
import { clearActiveGame, recordFinishedRound, saveActiveGame } from "../db/database";

export type GameMode = "classic" | "endless" | "practice" | "hard" | "voice";
export interface PersistedGameState {
  sessionId: string; mode: GameMode; cards: CardRecord[]; order: string[];
  index: number; round: RoundState | null; completed: number;
}
interface GameState extends PersistedGameState {
  start: (mode: GameMode, cards?: CardRecord[]) => void;
  answer: (value: string) => void; hint: (hint: HintType) => void;
  skip: () => void; next: () => void; reset: () => void;
  restore: (state: PersistedGameState) => void;
}

function shuffled(cards: CardRecord[]) {
  const ids = cards.map(x => x.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
function makeSessionId() {
  return `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
function snapshot(state: GameState): PersistedGameState {
  return {
    sessionId: state.sessionId, mode: state.mode, cards: state.cards,
    order: state.order, index: state.index, round: state.round, completed: state.completed
  };
}
function persist(state: GameState) {
  if (!state.sessionId || !state.round) return;
  void saveActiveGame(snapshot(state)).catch(error => console.error("Не удалось сохранить игровой прогресс:", error));
}
function recordIfFinished(state: GameState) {
  const round = state.round;
  if (!canAdvanceRound(round) || !round) return;
  const card = state.cards.find(x => x.id === round.cardId);
  if (card) void recordFinishedRound(state.sessionId, state.mode, card, round, state.completed)
    .catch(error => console.error("Не удалось сохранить результат раунда:", error));
}

export const useGameStore = create<GameState>((set, get) => ({
  sessionId: "", mode: "classic", cards: [], order: [], index: 0, round: null, completed: 0,
  start: (mode, importedCards = []) => {
    // Обычные режимы используют все проверенные игровые карты; голосовой режим — только карты с проверенной озвучкой.
    const cards = importedCards.filter(card => card.playable && (mode !== "voice" || card.audioVerified));
    const order = shuffled(cards);
    const card = cards.find(x => x.id === order[0]);
    const next: GameState = { ...get(), sessionId: makeSessionId(), mode, cards, order, index: 0,
      round: card ? createRound(card) : null, completed: 0 };
    set(next); persist(next);
  },
  answer: value => {
    const state = get(); if (!state.round) return;
    const card = state.cards.find(x => x.id === state.round?.cardId); if (!card) return;
    const round = submitAnswer(card, state.round, value, state.mode === "practice" ? Number.POSITIVE_INFINITY : 3);
    const next = { ...state, round }; set({ round });
    if (round.status !== "playing") recordIfFinished(next);
    persist(next);
  },
  hint: hint => {
    const state = get(); if (!state.round) return;
    const round = useHint(state.round, hint); const next = { ...state, round };
    set({ round }); persist(next);
  },
  skip: () => {
    const state = get(); if (!state.round) return;
    const round = skipRound(state.round); const next = { ...state, round };
    set({ round }); recordIfFinished(next); persist(next);
  },
  next: () => {
    const state = get();
    // Prevent advancing an unfinished round through direct store calls.
    if (!canAdvanceRound(state.round)) return;
    recordIfFinished(state);
    const completed = state.completed + 1;
    if (state.index + 1 >= state.order.length) {
      if (state.mode === "endless" && state.cards.length) {
        const order = shuffled(state.cards); const card = state.cards.find(x => x.id === order[0]);
        const next = { ...state, order, index: 0, round: card ? createRound(card) : null, completed };
        set({ order, index: 0, round: next.round, completed }); persist(next); return;
      }
      const next = { ...state, round: null, completed };
      set({ round: null, completed }); void clearActiveGame().catch(console.error); return;
    }
    const index = state.index + 1; const card = state.cards.find(x => x.id === state.order[index]);
    const next = { ...state, index, round: card ? createRound(card) : null, completed };
    set({ index, round: next.round, completed }); persist(next);
  },
  reset: () => {
    set({ sessionId: "", order: [], index: 0, round: null, completed: 0, cards: [] });
    void clearActiveGame().catch(console.error);
  },
  restore: state => {
    // Do not silently repair a corrupt snapshot by dropping cards or rounds.
    if (!validatePersistedGame(state)) {
      console.error("Сохранённая игровая сессия не прошла проверку целостности.");
      return;
    }
    const restored: GameState = { ...get(), ...state };
    set(restored); persist(restored);
  }
}));
