export type Screen =
  | "home"
  | "play"
  | "catalog"
  | "collection"
  | "statistics"
  | "achievements"
  | "profile"
  | "settings";

export type GameMode = "classic" | "endless" | "practice" | "hard" | "voice";

export interface AudioSettings {
  cardVoicesEnabled: boolean;
  musicEnabled: boolean;
  interfaceSoundsEnabled: boolean;
  correctAnswerEnabled: boolean;
  incorrectAnswerEnabled: boolean;
  hintsEnabled: boolean;
  voiceVolume: number;
  musicVolume: number;
  effectsVolume: number;
}

export interface AppSettings {
  audio: AudioSettings;
  windowScale: number;
}
