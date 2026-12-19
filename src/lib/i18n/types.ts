import type { MessageKey } from "@/lib/i18n/message-keys";

export type Messages = Record<string, string>;

export type TranslateParams = Record<string, string | number>;

export type TFunction = (key: MessageKey, params?: TranslateParams) => string;
