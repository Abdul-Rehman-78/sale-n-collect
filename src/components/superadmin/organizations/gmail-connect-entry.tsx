"use client";

import { useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/language-provider";
import { EmailProviderTile } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import type { MessageKey } from "@/lib/i18n/message-keys";

import { EMAIL_BUTTON } from "@/components/superadmin/email-center/ui";
import type { GmailConnectionKey } from "./gmail-connect-model";
import { startGmailConnect } from "./gmail-connect";

/** Opens the Gmail consent flow for the company (selects the company first). Errors show as a toast. */
export function GmailConnectButton({
  tenantId,
  connectionKey,
  label,
}: {
  tenantId: string;
  connectionKey: GmailConnectionKey;
  label: MessageKey;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      className={EMAIL_BUTTON}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const result = await startGmailConnect(tenantId, connectionKey);
        if (!result.ok) {
          setBusy(false);
          toast.error(result.message || t("emailSuper.error.failed"));
        }
      }}
    >
      {t(label)}
    </Button>
  );
}

/** "Add another channel" entry for a Gmail route that is not set up yet. Hidden once the route has a row. */
export function GmailConnectEntry({
  tenantId,
  connectionKey,
  title,
  description,
}: {
  tenantId: string;
  connectionKey: GmailConnectionKey;
  title: MessageKey;
  description: MessageKey;
}) {
  const { t } = useI18n();
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <EmailProviderTile provider="gmail" decorative />
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-foreground">{t(title)}</p>
            <p className="mt-0.5 break-words text-xs text-muted-foreground">{t(description)}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <GmailConnectButton tenantId={tenantId} connectionKey={connectionKey} label="emailSuper.org.connect" />
        </div>
      </div>
    </li>
  );
}
