export interface CardRecord {
  id: string; nameRu: string; aliasesRu: string[]; expansion: string;
  cardClass: string; cardType: string; manaCost: number; attack?: number; health?: number; durability?: number; armor?: number;
  rarity: "legendary"; effect: string; flavourText: string;
  /** Relative path under public/, e.g. ./media/card-id/art.webp */
  artPath?: string;
  /** One or more verified Russian Play voice files under public/. */
  audioPaths?: string[];
  audioVerified: boolean; playable: boolean;
}
export type HintType = "stats" | "effect" | "flavour";
export type RoundStatus = "playing" | "won" | "lost" | "skipped";
export interface RoundState {
  cardId: string; status: RoundStatus; mistakes: string[];
  usedHints: HintType[]; answer: string; score: number;
}
