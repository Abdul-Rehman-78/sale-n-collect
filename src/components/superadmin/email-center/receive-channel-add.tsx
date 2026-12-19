"use client";

import { useState } from "react";
import { saveCompanyConnectionDraftAction, verifyCompanyConnectionAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailProviderTile } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { GmailConnectEntry } from "@/components/superadmin/organizations/gmail-connect-entry";
import { IMAP_PRESETS, type ImapPresetId } from "@/lib/email-center/imap-presets";
import type { EmailActionResult, ConnectionView, ProviderFlagsView } from "./view-types";
import { companyInboundWebhookUrl } from "./webhook-urls";
import { CustomMailboxSetupPanel } from "./mailbox-setup-panel";
import { RouteSetupPanel, type SetupDraft } from "./route-setup-panel";
import { EMAIL_BUTTON, HealthBadge, toastResult } from "./ui";

/** Copy keys for each IMAP preset row (superadmin). Labels and hints are translated through t(). */
const IMAP_PRESET_COPY_KEYS: Record<ImapPresetId, { label: string; hint: string }> = {
  hostinger: { label: "emailSuper.imapPreset.hostinger.label", hint: "emailSuper.imapPreset.hostinger.hint" },
  godaddy: { label: "emailSuper.imapPreset.godaddy.label", hint: "emailSuper.imapPreset.godaddy.hint" },
  outlook: { label: "emailSuper.imapPreset.outlook.label", hint: "emailSuper.imapPreset.outlook.hint" },
  gmail: { label: "emailSuper.imapPreset.gmail.label", hint: "emailSuper.imapPreset.gmail.hint" },
  custom: { label: "emailSuper.imapPreset.custom.label", hint: "emailSuper.imapPreset.custom.hint" },
};

/** The open setup panel: the Resend Receiving webhook, or one IMAP preset row. */
type ReceiveSetup = "resend" | ImapPresetId;

/**
 * "Add another receive channel" for a company (reference 2.1): the Resend Receiving webhook
 * and one custom mailbox row per IMAP preset. Outlook receive is not offered as OAuth (no backend);
 * the Outlook / Microsoft 365 row only pre-fills the IMAP host. Each opens an inline setup panel
 * that uses the connection actions with the company tenant.
 */
export function ReceiveChannelAdd({
  tenantId,
  origin,
  resendRow,
  resendFlags,
  gmailMailboxRow,
  mailboxCount,
  onActivate,
}: {
  tenantId: string;
  origin: string;
  resendRow: ConnectionView | null;
  resendFlags: ProviderFlagsView | null;
  /** The company's Gmail mailbox route, or null when it is not set up. */
  gmailMailboxRow: ConnectionView | null;
  /** Custom IMAP mailboxes the company already has (limit check in the mailbox panel). */
  mailboxCount: number;
  onActivate: (connectionKey: string) => Promise<EmailActionResult>;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState<ReceiveSetup | null>(null);
  const receivingUrl = companyInboundWebhookUrl(origin, tenantId);

  function toggle(next: ReceiveSetup) {
    setOpen((current) => (current === next ? null : next));
  }

  async function saveResend(draft: SetupDraft): Promise<EmailActionResult> {
    const result = await saveCompanyConnectionDraftAction(tenantId, {
      connectionKey: "resend_receiving",
      apiKey: draft.apiKey,
      webhookSecret: draft.webhookSecret,
    });
    toastResult(t, result, "emailSuper.company.draft_saved");
    router.refresh();
    return result;
  }

  async function verifyResend(): Promise<EmailActionResult> {
    const result = await verifyCompanyConnectionAction(tenantId, "resend_receiving");
    toastResult(t, result, "emailSuper.company.verified");
    router.refresh();
    return result;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ul className="flex min-w-0 flex-col gap-3">
        <li className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <EmailProviderTile provider="resend" decorative />
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-foreground">{t("emailSuper.route.resend_receiving")}</p>
                <p className="mt-0.5 break-words text-xs text-muted-foreground">
                  {t("emailSuper.org.setup_receiving_resend_description")}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {resendRow ? <HealthBadge health={resendRow.health} /> : null}
              <Button
                type="button"
                variant={open === "resend" ? "secondary" : "outline"}
                aria-expanded={open === "resend"}
                className={EMAIL_BUTTON}
                onClick={() => toggle("resend")}
              >
                {t("emailSuper.org.connect")}
              </Button>
            </div>
          </div>
          {open === "resend" ? (
            <RouteSetupPanel
              idPrefix={`org-${tenantId}-resend_receiving`}
              kind="resend_receiving"
              title={t("emailSuper.route.resend_receiving")}
              description={t("emailSuper.org.setup_receiving_resend_description")}
              flags={resendFlags}
              initialFromEmail=""
              smtp={null}
              health={resendRow?.health ?? "not_configured"}
              active={resendRow?.active ?? false}
              receivingUrl={receivingUrl}
              onClose={() => setOpen(null)}
              onSave={saveResend}
              onVerify={verifyResend}
              onActivate={() => onActivate("resend_receiving")}
            />
          ) : null}
        </li>

        {IMAP_PRESETS.map((preset) => (
          <li
            key={preset.id}
            className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4"
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <EmailProviderTile provider="imap" host={preset.host} decorative />
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-foreground">{t(IMAP_PRESET_COPY_KEYS[preset.id].label)}</p>
                  <p className="mt-0.5 break-words text-xs text-muted-foreground">{t(IMAP_PRESET_COPY_KEYS[preset.id].hint)}</p>
                </div>
              </div>
              <Button
                type="button"
                variant={open === preset.id ? "secondary" : "outline"}
                aria-expanded={open === preset.id}
                className={EMAIL_BUTTON}
                onClick={() => toggle(preset.id)}
              >
                {t("emailSuper.org.add_mailbox")}
              </Button>
            </div>
            {open === preset.id ? (
              <CustomMailboxSetupPanel
                tenantId={tenantId}
                idPrefix={`org-${tenantId}-custom-mailbox-${preset.id}`}
                mailboxCount={mailboxCount}
                preset={preset}
                onClose={() => setOpen(null)}
              />
            ) : null}
          </li>
        ))}
        {gmailMailboxRow ? null : (
          <GmailConnectEntry
            tenantId={tenantId}
            connectionKey="gmail_mailbox"
            title="emailSuper.company.route.gmail_mailbox"
            description="emailSuper.org.gmail_mailbox_description"
          />
        )}
      </ul>
    </div>
  );
}
