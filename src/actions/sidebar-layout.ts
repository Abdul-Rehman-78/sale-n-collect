"use server";

import { clearAccountSetting, getAccountSettingCached, setAccountSetting } from "@/lib/app-settings";
import { requireSession } from "@/lib/auth/session";
import {
  isEmptySidebarLayout,
  parseSidebarLayout,
  sanitizeSidebarLayout,
  sidebarLayoutSettingKey,
  type SidebarLayout,
} from "@/lib/sidebar-layout";

/** The signed-in user's saved sidebar order. Reads only the session's own user. */
export async function getSidebarLayoutForSession(): Promise<SidebarLayout> {
  const session = await requireSession();
  return parseSidebarLayout(await getAccountSettingCached(sidebarLayoutSettingKey(session.id)));
}

export async function saveSidebarLayout(input: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await requireSession();
  const layout = sanitizeSidebarLayout(input);
  const key = sidebarLayoutSettingKey(session.id);
  if (isEmptySidebarLayout(layout)) {
    await clearAccountSetting(key);
    return { ok: true };
  }
  await setAccountSetting(key, JSON.stringify(layout));
  return { ok: true };
}
