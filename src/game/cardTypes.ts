export interface CardRecord {
  id: string; nameRu: string; aliasesRu: string[]; expansion: string;
  cardClass: string; cardType: string; manaCost: number; attack?: number; health?: number; durability?: number; armor?: number;
  rarity: "legendary"; effect: string; flavourText: string;
  /** Local art path during JSON import; stored as a Tauri asset URL after ZIP import. */
  artPath?: string;
  /** Verified Russian Play voice paths; stored as Tauri asset URLs after ZIP import. */
  audioPaths?: string[];
  audioVerified: boolean; playable: boolean;
}
export type HintType = "stats" | "effect" | "flavour";
export type RoundStatus = "playing" | "won" | "lost" | "skipped";
export interface RoundState {
  cardId: string; status: RoundStatus; mistakes: string[];
  usedHints: HintType[]; answer: string; score: number;
}
