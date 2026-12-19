"use server";

import { cookies } from "next/headers";
import { requireSession } from "@/lib/auth/session";
import { LOCALE_COOKIE, normalizeLocale, type AppLocale } from "@/lib/i18n/locale";
import { getUserProfile, saveUserProfile } from "@/lib/user-profile";

export async function saveUserLocale(locale: string) {
  const session = await requireSession();
  const next = normalizeLocale(locale);
  const profile = await getUserProfile(session.id);
  await saveUserProfile(session.id, { ...profile, preferredLocale: next });
  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, next, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}

export async function getUserPreferredLocale(): Promise<AppLocale | null> {
  const session = await requireSession();
  const profile = await getUserProfile(session.id);
  return profile.preferredLocale ?? null;
}
