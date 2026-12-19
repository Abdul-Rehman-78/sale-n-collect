import "server-only";

import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import { readMark } from "@/lib/email-center/engine/resend-accounts";
import type { ResendExhaustionStore } from "@/lib/email-center/contracts";

const SETTING_KEY = "email_resend_exhausted";

function parse(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
  } catch {
    return {};
  }
}

/** Remembers, in the platform settings, which platform Resend accounts are out of quota until when. */
export function createResendExhaustionStore(): ResendExhaustionStore {
  return {
    async load() {
      return parse(await getPlatformSetting(SETTING_KEY));
    },
    async mark(fingerprint, untilIso) {
      const current = parse(await getPlatformSetting(SETTING_KEY));
      const now = Date.now();
      // Drop entries that have already cleared so the setting stays tiny.
      const live = Object.fromEntries(Object.entries(current).filter(([, value]) => (readMark(value)?.untilMs ?? 0) > now));
      live[fingerprint] = untilIso;
      await setPlatformSetting(SETTING_KEY, JSON.stringify(live));
    },
    async unmark(fingerprint) {
      const current = parse(await getPlatformSetting(SETTING_KEY));
      if (!(fingerprint in current)) return;
      delete current[fingerprint];
      await setPlatformSetting(SETTING_KEY, JSON.stringify(current));
    },
  };
}
