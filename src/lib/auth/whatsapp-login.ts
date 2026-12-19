import "server-only";

import { clearAccountSetting, getAccountSetting, setAccountSetting } from "@/lib/app-settings";
import { userProfileSettingKey } from "@/lib/user-profile";

/** AppSetting key for a verified WhatsApp sign-in number. Value is the user id. */
export function whatsAppLoginKey(e164: string) {
  return `whatsapp_login:${e164}`;
}

type StoredProfile = {
  phone?: string;
  phoneVerifiedAt?: string;
  avatarStyle?: string;
  preferredLocale?: string;
};

async function readStoredProfile(userId: string): Promise<StoredProfile> {
  const raw = await getAccountSetting(userProfileSettingKey(userId));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as StoredProfile;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** User id for a verified binding, or null when the number is not a sign-in identifier. */
export async function findUserIdByVerifiedPhone(e164: string): Promise<string | null> {
  const userId = (await getAccountSetting(whatsAppLoginKey(e164)))?.trim();
  if (!userId) return null;
  const profile = await readStoredProfile(userId);
  if (!profile.phoneVerifiedAt || profile.phone !== e164) return null;
  return userId;
}

export async function isWhatsAppLoginLinked(userId: string): Promise<boolean> {
  const profile = await readStoredProfile(userId);
  if (!profile.phone || !profile.phoneVerifiedAt) return false;
  const owner = (await getAccountSetting(whatsAppLoginKey(profile.phone)))?.trim();
  return owner === userId;
}

/**
 * Binds an E.164 number to one user. Returns false when another account
 * already owns that number. Replaces this user's previous verified number.
 */
export async function bindVerifiedWhatsApp(userId: string, e164: string): Promise<boolean> {
  const key = whatsAppLoginKey(e164);
  const owner = (await getAccountSetting(key))?.trim();
  if (owner && owner !== userId) return false;

  const profile = await readStoredProfile(userId);
  if (profile.phoneVerifiedAt && profile.phone && profile.phone !== e164) {
    const previousOwner = (await getAccountSetting(whatsAppLoginKey(profile.phone)))?.trim();
    if (previousOwner === userId) await clearAccountSetting(whatsAppLoginKey(profile.phone));
  }

  await setAccountSetting(key, userId);
  await setAccountSetting(
    userProfileSettingKey(userId),
    JSON.stringify({
      ...profile,
      phone: e164,
      phoneVerifiedAt: new Date().toISOString(),
    }),
  );
  return true;
}

/** Removes this user's verified sign-in number. The number can be linked again later. */
export async function unlinkVerifiedWhatsApp(userId: string): Promise<void> {
  const profile = await readStoredProfile(userId);
  if (profile.phone) {
    const owner = (await getAccountSetting(whatsAppLoginKey(profile.phone)))?.trim();
    if (owner === userId) await clearAccountSetting(whatsAppLoginKey(profile.phone));
  }
  const next = { ...profile };
  delete next.phone;
  delete next.phoneVerifiedAt;
  await setAccountSetting(userProfileSettingKey(userId), JSON.stringify(next));
}
