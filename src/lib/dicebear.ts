/** Client-safe DiceBear HTTP API helpers (Notionists for staff, Line Face for parties and contacts). */

import type { AvatarStyleId } from "@/lib/avatar-styles";
import { avatarStyleBackgroundColor } from "@/lib/avatar-styles";

export const DICEBEAR_NOTIONISTS_BASE = "https://api.dicebear.com/10.x/notionists/svg";

export const DICEBEAR_LINE_FACE_BASE = "https://api.dicebear.com/11.x/line-face/svg";

export type DicebearLineFaceOptions = {
  /** Background behind the face, hex with or without `#`. */
  backgroundColor?: string;
  /** Colour of the face's brush strokes, hex with or without `#`. */
  inkColor?: string;
};

/**
 * DiceBear Line Face URL (party and contact avatars). The same seed always draws the same face.
 * The background and ink are set from ERP colour tokens so the avatars sit with the rest of the UI.
 */
export function dicebearLineFaceUrl(seed: string, options?: DicebearLineFaceOptions): string {
  const params = new URLSearchParams();
  params.set("seed", seed);
  const bg = options?.backgroundColor?.replace(/^#/, "");
  if (bg) params.set("backgroundColor", bg);
  const ink = options?.inkColor?.replace(/^#/, "");
  if (ink) params.set("inkColor", ink);
  return `${DICEBEAR_LINE_FACE_BASE}?${params.toString()}`;
}

export function userAvatarSeed(userId: string, avatarStyleId: AvatarStyleId): string {
  return `${userId}:${avatarStyleId}`;
}

export type DicebearNotionistsOptions = {
  backgroundColor?: string;
  radius?: number;
};

export function dicebearNotionistsUrl(seed: string, options?: DicebearNotionistsOptions): string {
  const params = new URLSearchParams();
  params.set("seed", seed);
  params.set("radius", String(options?.radius ?? 50));
  const bg = options?.backgroundColor?.replace(/^#/, "");
  if (bg) params.set("backgroundColor", bg);
  return `${DICEBEAR_NOTIONISTS_BASE}?${params.toString()}`;
}

export function userDicebearAvatarUrl(
  userId: string,
  avatarStyleId: AvatarStyleId,
  options?: Omit<DicebearNotionistsOptions, "backgroundColor">
): string {
  return dicebearNotionistsUrl(userAvatarSeed(userId, avatarStyleId), {
    ...options,
    backgroundColor: avatarStyleBackgroundColor(avatarStyleId),
  });
}
