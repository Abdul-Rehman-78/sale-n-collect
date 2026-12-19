"use server";

import { cookies } from "next/headers";
import { requireSession } from "@/lib/auth/session";
import { REGION_COOKIE, normalizeRegionPrefs, serializeRegionPrefs, type RegionPrefs } from "@/lib/region-format";
import { getUserProfile, saveUserProfile } from "@/lib/user-profile";

export async function saveRegionPrefs(input: RegionPrefs) {
  const session = await requireSession();
  const next = normalizeRegionPrefs(input);
  const profile = await getUserProfile(session.id);
  await saveUserProfile(session.id, { ...profile, regionPrefs: next });
  (await cookies()).set(REGION_COOKIE, serializeRegionPrefs(next), {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return next;
}
