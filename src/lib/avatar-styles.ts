/** Client-safe avatar presentation. Kept apart from user-profile.ts, which is server-only. */

export const AVATAR_STYLES = [
  { id: "lilac", label: "Lilac", backgroundColor: "e8e4f4" },
  { id: "lime", label: "Lime", backgroundColor: "d4f5a8" },
  { id: "forest", label: "Forest", backgroundColor: "1e4d3a" },
  { id: "peach", label: "Peach", backgroundColor: "ffd8c2" },
  { id: "sky", label: "Sky", backgroundColor: "cfe8ff" },
  { id: "ink", label: "Ink", backgroundColor: "141414" },
  { id: "violet", label: "Violet", backgroundColor: "b7a4f4" },
  { id: "blush", label: "Blush", backgroundColor: "f8c9d4" },
  { id: "sand", label: "Sand", backgroundColor: "f3e0be" },
  { id: "mint", label: "Mint", backgroundColor: "c9f0dc" },
  { id: "amber", label: "Amber", backgroundColor: "f8d48a" },
  { id: "plum", label: "Plum", backgroundColor: "4c3d6b" },
  { id: "coral", label: "Coral", backgroundColor: "f4a99a" },
  { id: "ocean", label: "Ocean", backgroundColor: "2f5d8a" },
  { id: "butter", label: "Butter", backgroundColor: "f6ecb0" },
  { id: "slate", label: "Slate", backgroundColor: "c8cdd6" },
] as const;

export type AvatarStyleId = (typeof AVATAR_STYLES)[number]["id"];

export const DEFAULT_AVATAR_STYLE: AvatarStyleId = "lilac";

export function resolveAvatarStyle(styleId?: string | null): AvatarStyleId {
  return AVATAR_STYLES.some((s) => s.id === styleId) ? (styleId as AvatarStyleId) : DEFAULT_AVATAR_STYLE;
}

export function avatarStyleBackgroundColor(styleId: AvatarStyleId): string {
  return AVATAR_STYLES.find((s) => s.id === styleId)?.backgroundColor ?? AVATAR_STYLES[0].backgroundColor;
}
