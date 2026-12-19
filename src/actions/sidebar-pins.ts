"use server";

import { clearAccountSetting, getAccountSettingCached, setAccountSetting } from "@/lib/app-settings";
import { requireSession } from "@/lib/auth/session";
import { parsePins, sanitizePins, sidebarPinsSettingKey } from "@/lib/sidebar-pins-settings";

/** The signed-in user's pinned sidebar links. Reads only the session's own user. */
export async function getSidebarPinsForSession(): Promise<string[]> {
  const session = await requireSession();
  return parsePins(await getAccountSettingCached(sidebarPinsSettingKey(session.id)));
}

/** Replace the signed-in user's pins with the list the client sends. Called in the background after an optimistic toggle. */
export async function saveSidebarPins(input: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await requireSession();
  const pins = sanitizePins(input);
  const key = sidebarPinsSettingKey(session.id);
  try {
    if (pins.length === 0) {
      await clearAccountSetting(key);
    } else {
      await setAccountSetting(key, JSON.stringify(pins));
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "Could not save pinned links." };
  }
}
