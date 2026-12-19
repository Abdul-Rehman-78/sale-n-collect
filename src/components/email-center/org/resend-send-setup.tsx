"use client";

import { ArrowUpRight } from "lucide-react";

import { SecretField, useTr, type SecretMode } from "./org-primitives";

type Props = {
  readOnly: boolean;
  apiKeyMode: SecretMode;
  onApiKeyModeChange: (mode: SecretMode) => void;
  apiKey: string;
  onApiKeyChange: (value: string) => void;
  /** Remove on a stored key. The dialog shell confirms, then resets the route (Remove key). */
  onRemove: () => void;
  /** False when no key is stored, so Keep current is not offered. */
  keepAvailable?: boolean;
};

/** Resend send credential: one key field, with the key link on its label row. */
export function ResendSendSetup({ readOnly, apiKeyMode, onApiKeyModeChange, apiKey, onApiKeyChange, onRemove, keepAvailable = true }: Props) {
  const t = useTr();
  return (
    <SecretField
      id="email-route-api-key"
      label={t("emailOrg.route.apiKey")}
      mode={apiKeyMode}
      onModeChange={onApiKeyModeChange}
      value={apiKey}
      onValueChange={onApiKeyChange}
      placeholder={t("emailOrg.route.keyPlaceholder")}
      disabled={readOnly}
      storedLabel={t("emailOrg.common.usingStoredKey")}
      onRemove={onRemove}
      keepAvailable={keepAvailable}
      labelAction={
        <a
          href="https://resend.com/api-keys"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-medium underline underline-offset-4 md:min-h-0"
        >
          {t("emailOrg.sending.resend.link")}
          <ArrowUpRight aria-hidden className="size-3.5" />
        </a>
      }
    />
  );
}
