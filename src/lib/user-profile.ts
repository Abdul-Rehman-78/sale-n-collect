import { cache } from "react";
import bcrypt from "bcryptjs";
import { getAccountSetting, setAccountSetting } from "@/lib/app-settings";
import { db } from "@/lib/db";
import { DEFAULT_AVATAR_STYLE, resolveAvatarStyle, type AvatarStyleId } from "@/lib/avatar-styles";
import { normalizeLocale, type AppLocale } from "@/lib/i18n/locale";
import { normalizeRegionPrefs, type RegionPrefs } from "@/lib/region-format";
import { sanitizeAvatarChoice, type AvatarChoice } from "@/lib/avatar-choice";

export { AVATAR_STYLES, avatarStyleBackgroundColor, resolveAvatarStyle } from "@/lib/avatar-styles";
export type { AvatarStyleId } from "@/lib/avatar-styles";

export type UserProfile = {
  phone: string;
  /** ISO time set only after a WhatsApp link code succeeds. Absent means the phone is not a sign-in identifier. */
  phoneVerifiedAt?: string;
  avatarStyle: AvatarStyleId;
  /** Onboarding avatar choice. Absent keeps the default face for this user. */
  avatar?: AvatarChoice;
  preferredLocale?: AppLocale;
  regionPrefs?: RegionPrefs;
};

const DEFAULT_PROFILE: UserProfile = {
  phone: "",
  avatarStyle: DEFAULT_AVATAR_STYLE,
};

export function userProfileSettingKey(userId: string) {
  return `user_profile_${userId}`;
}

function profileKey(userId: string) {
  return userProfileSettingKey(userId);
}

function passwordKey(userId: string) {
  return `user_password_${userId}`;
}

async function readUserProfile(userId: string): Promise<UserProfile> {
  try {
    const raw = await getAccountSetting(profileKey(userId));
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as UserProfile;
    return {
      phone: parsed.phone || "",
      phoneVerifiedAt: parsed.phoneVerifiedAt || undefined,
      avatarStyle: resolveAvatarStyle(parsed.avatarStyle),
      avatar: sanitizeAvatarChoice(parsed.avatar) ?? undefined,
      preferredLocale: parsed.preferredLocale
        ? normalizeLocale(parsed.preferredLocale)
        : undefined,
      regionPrefs: parsed.regionPrefs ? normalizeRegionPrefs(parsed.regionPrefs) : undefined,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

/** Per-request memo: the layout, sidebar, and permission helpers all read the same profile. */
const readUserProfileOncePerRequest = cache(readUserProfile);

// Cross-request cache: the profile (avatar style, phone, locale) changes rarely, so polls and
// navigations reuse it for a short time. saveUserProfile clears this instance's entry at once.
const PROFILE_TTL_MS = 15_000;
const PROFILE_CACHE_MAX = 500;
const profileCache = new Map<string, { expiresAt: number; value: Promise<UserProfile> }>();

export function getUserProfile(userId: string): Promise<UserProfile> {
  const hit = profileCache.get(userId);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = readUserProfileOncePerRequest(userId);
  profileCache.set(userId, { expiresAt: Date.now() + PROFILE_TTL_MS, value });
  value.catch(() => {
    if (profileCache.get(userId)?.value === value) profileCache.delete(userId);
  });
  if (profileCache.size > PROFILE_CACHE_MAX) {
    const oldest = profileCache.keys().next().value;
    if (oldest !== undefined) profileCache.delete(oldest);
  }
  return value;
}

export async function getAvatarStylesForUsers(
  userIds: string[],
): Promise<Map<string, AvatarStyleId>> {
  const ids = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))];
  const styles = new Map<string, AvatarStyleId>();
  for (const id of ids) styles.set(id, DEFAULT_AVATAR_STYLE);
  if (ids.length === 0) return styles;

  const keys = ids.map((id) => profileKey(id));
  const rows = await db.appSetting.findMany({ where: { key: { in: keys } } });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));

  for (const id of ids) {
    const raw = byKey.get(profileKey(id));
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      styles.set(id, resolveAvatarStyle(parsed.avatarStyle));
    } catch {
      styles.set(id, DEFAULT_AVATAR_STYLE);
    }
  }

  return styles;
}

/** Onboarding avatar choices for a set of users. Users without one are absent from the map. */
export async function getAvatarChoicesForUsers(
  userIds: string[],
): Promise<Map<string, AvatarChoice>> {
  const ids = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))];
  const choices = new Map<string, AvatarChoice>();
  if (ids.length === 0) return choices;

  const rows = await db.appSetting.findMany({
    where: { key: { in: ids.map((id) => profileKey(id)) } },
  });
  for (const row of rows) {
    const userId = row.key.replace(/^user_profile_/, "");
    try {
      const parsed = JSON.parse(row.value) as Partial<UserProfile>;
      const choice = sanitizeAvatarChoice(parsed.avatar);
      if (choice) choices.set(userId, choice);
    } catch {
      // Malformed profile rows fall back to the default face.
    }
  }
  return choices;
}

export async function saveUserProfile(userId: string, profile: UserProfile) {
  await setAccountSetting(profileKey(userId), JSON.stringify(profile));
  profileCache.delete(userId);
}

export async function getUserPassword(userId: string) {
  try {
    return (await getAccountSetting(passwordKey(userId))) || "";
  } catch {
    return "";
  }
}

export async function setUserPassword(userId: string, password: string) {
  const hash = await bcrypt.hash(password, 12);
  await setAccountSetting(passwordKey(userId), hash);
}

export async function verifyUserPassword(userId: string, password: string) {
  const stored = await getUserPassword(userId);
  if (!stored) return false;

  // bcrypt-only. Legacy plaintext hashes (pre-bcrypt accounts) no longer
  // authenticate — those users must recover access via Forgot password, which
  // sets a fresh bcrypt hash.
  if (!stored.startsWith("$2")) return false;
  return bcrypt.compare(password, stored);
}
