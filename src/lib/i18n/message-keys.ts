import { buildNavMessages } from "@/lib/i18n/nav-messages";
import { STATIC_EN } from "@/lib/i18n/static-en";

const EN_MESSAGES = { ...buildNavMessages(), ...STATIC_EN };

export type MessageKey = Extract<keyof typeof EN_MESSAGES, string>;

export const MESSAGE_KEYS = Object.keys(EN_MESSAGES) as MessageKey[];

export function assertMessageKey(key: string): MessageKey {
  return key as MessageKey;
}
