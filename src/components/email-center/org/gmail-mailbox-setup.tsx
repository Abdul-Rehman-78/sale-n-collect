"use client";

import type { OrgRouteView } from "./view-model";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { gmailMailboxConfigured } from "./gmail-setup-model";
import { TOUCH_BUTTON, useTr } from "./org-primitives";

export const GMAIL_MAILBOX_CONNECT_HREF = "/api/email-center/gmail/start?connectionKey=gmail_mailbox";

type FooterProps = {
  readOnly: boolean;
  route: OrgRouteView | null;
  /** Whether the Google connection can be started from here (the company allows Gmail OAuth). */
  allowOAuth: boolean;
  /** Removes the Gmail connection. Wired by the owner of remove and disconnect. Omit to hide. */
  onRemove?: () => void;
};

/**
 * Footer actions for the Gmail mailbox route: Reconnect (or Connect) and Remove connection.
 * Gmail OAuth is ready once it connects, so there is no verify action.
 */
export function GmailMailboxSetupFooter({ readOnly, route, allowOAuth, onRemove }: FooterProps) {
  const t = useTr();
  const configured = gmailMailboxConfigured(route?.health ?? null);
  const showConnect = !readOnly && allowOAuth;
  const showRemove = !readOnly && configured && onRemove !== undefined;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {showConnect ? (
        <a
          href={GMAIL_MAILBOX_CONNECT_HREF}
          className={cn(
            "inline-flex items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card px-4 text-sm font-medium",
            TOUCH_BUTTON,
          )}
        >
          {configured ? t("emailOrg.sending.gmail.reconnect") : t("emailOrg.sending.gmail.connect")}
        </a>
      ) : null}
      {showRemove ? (
        <Button type="button" variant="outline" className={cn(TOUCH_BUTTON, "rounded-full px-4 text-destructive hover:text-destructive")} onClick={onRemove}>
          {t("emailOrg.gmail.removeConnection")}
        </Button>
      ) : null}
    </div>
  );
}
