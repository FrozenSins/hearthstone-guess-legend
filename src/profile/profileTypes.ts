export interface PlayerProfile {
  displayName: string;
  avatar: string;
  avatarDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
  equippedTitle?: string | null;
  equippedFrame?: string | null;
  equippedBackground?: string | null;
  featuredBadge?: string | null;
}

export const DEFAULT_PROFILE: PlayerProfile = {
  displayName: "",
  avatar: "🧙",
  avatarDataUrl: null,
  createdAt: "",
  updatedAt: ""
};

export const AVATAR_PRESETS = ["🧙", "🧝", "🧛", "🧟", "🧚", "🦸", "🛡️", "🐉"];
