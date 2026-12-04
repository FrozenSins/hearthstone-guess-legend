import { create } from "zustand";
import type { AppSettings, Screen } from "../types";

interface AppState {
  screen: Screen;
  settings: AppSettings;
  setScreen: (screen: Screen) => void;
  updateAudio: (key: keyof AppSettings["audio"], value: boolean | number) => void;
  setWindowScale: (value: number) => void;
  replaceSettings: (settings: AppSettings) => void;
}

const defaults: AppSettings = {
  audio: {
    cardVoicesEnabled: true,
    musicEnabled: true,
    interfaceSoundsEnabled: true,
    correctAnswerEnabled: true,
    incorrectAnswerEnabled: true,
    hintsEnabled: true,
    voiceVolume: 80,
    musicVolume: 45,
    effectsVolume: 70
  },
  windowScale: 100
};

export const useAppStore = create<AppState>((set) => ({
  screen: "home",
  settings: defaults,
  setScreen: (screen) => set({ screen }),
  updateAudio: (key, value) =>
    set((state) => ({
      settings: {
        ...state.settings,
        audio: { ...state.settings.audio, [key]: value }
      }
    })),
  setWindowScale: (windowScale) =>
    set((state) => ({ settings: { ...state.settings, windowScale } })),
  replaceSettings: (settings) => set({ settings })
}));
