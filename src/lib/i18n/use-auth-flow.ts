"use client";

import { useI18n } from "@/components/language-provider";
import {
  formatAuthCopy,
  getAuthFlowMessages,
  translateAuthServerMessage,
} from "@/lib/i18n/auth-flow";
import type { AuthFlowMessages } from "@/lib/i18n/auth-flow-messages-en";
import type { AppLocale } from "@/lib/i18n/locale";

/**
 * Sign-in flow copy for the language currently selected in the page's language toggle.
 * Reads from the shared language provider, so switching language re-renders the flow at once.
 */
export function useAuthFlow(): {
  locale: AppLocale;
  dir: "ltr" | "rtl";
  copy: AuthFlowMessages;
  format: typeof formatAuthCopy;
  /** Translates a known English server message; `null` passes through unchanged. */
  serverMessage: <T extends string | null>(message: T) => T;
} {
  const { locale, dir } = useI18n();
  return {
    locale,
    dir,
    copy: getAuthFlowMessages(locale),
    format: formatAuthCopy,
    serverMessage: <T extends string | null>(message: T): T =>
      (message === null ? null : translateAuthServerMessage(locale, message)) as T,
  };
}
