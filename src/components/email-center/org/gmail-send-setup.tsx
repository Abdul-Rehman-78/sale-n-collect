"use client";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import type { ConnectionHealth } from "@/lib/email-center/contracts";

import { gmailNeedsReconnect } from "./gmail-setup-model";
import { InlineNotice, TOUCH_BUTTON, useTr } from "./org-primitives";

export const GMAIL_SEND_CONNECT_HREF = "/api/email-center/gmail/start?connectionKey=gmail_send";

type Props = {
  readOnly: boolean;
  /** True when a Gmail send route row exists (connect becomes reconnect). */
  connected: boolean;
  /** Google account the route sends from. Empty before connect. */
  accountEmail?: string;
  health?: ConnectionHealth | null;
  failureCode?: string;
};

/**
 * Gmail send connect and reconnect, with the From hint. The grant itself is handled by the
 * OAuth start route. Reconnect is offered with copy when the send authorization failed.
 * Delivery confirmation (the six-digit code) is rendered by the route dialog with DeliveryConfirmation.
 */
export function GmailSendSetup({ readOnly, connected, accountEmail = "", health = null, failureCode = "" }: Props) {
  const t = useTr();
  const reconnect = connected && gmailNeedsReconnect({ health, failureCode });
  return (
    <div className="min-w-0 space-y-3">
      {accountEmail ? (
        <p className="text-sm font-medium break-all">{t("emailOrg.gmail.account", { account: accountEmail })}</p>
      ) : null}
      {reconnect ? <InlineNotice tone="error">{t("emailOrg.gmail.reconnectNeeded")}</InlineNotice> : null}
      {readOnly ? null : (
        <a
          href={GMAIL_SEND_CONNECT_HREF}
          className={cn(
            "inline-flex items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground",
            TOUCH_BUTTON,
          )}
        >
          {connected ? t("emailOrg.sending.gmail.reconnect") : t("emailOrg.sending.gmail.connect")}
        </a>
      )}
    </div>
  );
}

type DisconnectProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Gmail account the grant belongs to. Named in the title. */
  accountEmail: string;
  /** Clears the Gmail grant. Wired by the connection owner (remove and disconnect). */
  onConfirm: () => void | Promise<void>;
  pending?: boolean;
};

/**
 * Disconnect confirm for the Gmail send route. Names the account and says what stops.
 * The grant is shared with the Gmail mailbox route, so reading that mailbox stops too.
 */
export function GmailSendDisconnectConfirm({ open, onOpenChange, accountEmail, onConfirm, pending = false }: DisconnectProps) {
  const t = useTr();
  const account = accountEmail.trim() || t("emailOrg.gmail.accountFallback");
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("emailOrg.gmail.disconnectTitle", { account })}
      description={t("emailOrg.gmail.disconnectDescription")}
      confirmLabel={t("emailOrg.common.disconnect")}
      cancelLabel={t("emailOrg.common.cancel")}
      confirmVariant="destructive"
      pending={pending}
      onConfirm={onConfirm}
    />
  );
}
