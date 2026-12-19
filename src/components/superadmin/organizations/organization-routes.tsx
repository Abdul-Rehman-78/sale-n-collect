"use client";

import { useState, useTransition } from "react";
import {
  activateCompanyConnectionAction,
  disconnectCompanyConnectionAction,
  pauseCompanyConnectionAction,
  saveCompanyConnectionDraftAction,
  sendCompanyTestEmailAction,
  verifyCompanyConnectionAction,
  type CompanyConnectionDraftInput,
} from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { formatEmptyCell } from "@/components/platform/format-empty-cell";
import { EmailProviderTile, EmailStatusBadge, type EmailProviderKey } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { MessageKey } from "@/lib/i18n/message-keys";
import {
  RouteSetupPanel,
  type SetupDraft,
} from "@/components/superadmin/email-center/route-setup-panel";
import {
  EMAIL_BUTTON,
  EMAIL_FULLSCREEN_DIALOG,
  HealthBadge,
  PromptDialog,
  SectionCard,
  toastResult,
} from "@/components/superadmin/email-center/ui";
import type { ConnectionView, EmailActionResult, ProviderFlagsView } from "@/components/superadmin/email-center/view-types";
import { ReceiveChannelAdd } from "@/components/superadmin/email-center/receive-channel-add";
import { healthToneFor } from "@/components/email-center/ui";
import { RouteRow } from "@/components/email-center/org/route-row";
import { failureMessageFor } from "@/components/email-center/org/view-model";
import { healthLabelKey } from "@/components/superadmin/email-center/health-view";
import { GmailConnectButton, GmailConnectEntry } from "./gmail-connect-entry";
import { isGmailConnectionKey } from "./gmail-connect-model";
import { CompanyDeliveryBlock, companyDeliveryVisible } from "./company-delivery-block";
import { orgSetupOptions, type OrgSetupOption } from "./org-setup-options";

export type { OrgSetupKind } from "./org-setup-options";

const CONNECTION_LABEL_KEY: Partial<Record<string, MessageKey>> = {
  resend_send: "emailSuper.company.route.resend_send",
  smtp_send: "emailSuper.company.route.smtp_send",
  managed_send: "emailSuper.company.route.managed_send",
  outlook_send: "emailSuper.company.route.outlook_send",
  gmail_send: "emailSuper.company.route.gmail_send",
  gmail_mailbox: "emailSuper.company.route.gmail_mailbox",
  resend_receiving: "emailSuper.company.route.resend_receiving",
};

/** Custom IMAP mailboxes are stored as imap_mailbox:<id> rows. */
export function connectionLabelKey(connectionKey: string): MessageKey | undefined {
  if (connectionKey.startsWith("imap_mailbox:")) return "emailSuper.route.custom_mailbox";
  return CONNECTION_LABEL_KEY[connectionKey];
}

const PROVIDER_FOR_CONNECTION: Partial<Record<string, EmailProviderKey>> = {
  resend_send: "resend",
  smtp_send: "smtp",
  managed_send: "platform",
  outlook_send: "outlook",
  gmail_send: "gmail",
  gmail_mailbox: "gmail",
  resend_receiving: "resend",
};

function providerForConnection(connectionKey: string): EmailProviderKey {
  if (connectionKey.startsWith("imap_mailbox:")) return "imap";
  return PROVIDER_FOR_CONNECTION[connectionKey] ?? "custom";
}

/** Add another send channel rows: Resend, then one SMTP row per provider preset. */
const SETUP_OPTIONS = orgSetupOptions();

/** Connection rows that send. Every other row is a receiving row. */
export function isSendConnection(row: Pick<ConnectionView, "capabilities">): boolean {
  return row.capabilities.includes("send");
}

type PendingRouteAction = { kind: "pause" | "test" | "disconnect"; key: string } | null;

/**
 * Route actions for one organization. Verify, activate, pause, test and disconnect go
 * through the company actions. Activating over an active route asks first.
 */
export function useOrgRouteActions(tenantId: string) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useState<PendingRouteAction>(null);
  const [replaceKey, setReplaceKey] = useState<string | null>(null);

  async function activate(key: string, replaceActive: boolean) {
    const result = await activateCompanyConnectionAction(tenantId, key, replaceActive);
    if (!result.ok && result.code === "replace_required") {
      setReplaceKey(key);
    } else {
      setReplaceKey(null);
      toastResult(t, result, "emailSuper.company.activated");
    }
    router.refresh();
    return result;
  }

  return {
    pending,
    pendingAction,
    setPendingAction,
    replaceKey,
    setReplaceKey,
    verify(key: string) {
      startTransition(async () => {
        const result = await verifyCompanyConnectionAction(tenantId, key);
        toastResult(t, result, "emailSuper.company.verified");
        router.refresh();
      });
    },
    activate(key: string) {
      return activate(key, false);
    },
    confirmReplace(key: string) {
      startTransition(async () => {
        await activate(key, true);
      });
    },
    /** Switch on activates the route. Switch off asks for a pause reason. */
    toggleActive(key: string, next: boolean) {
      if (next) {
        startTransition(async () => {
          await activate(key, false);
        });
      } else {
        setPendingAction({ kind: "pause", key });
      }
    },
    pause(key: string, reason: string) {
      startTransition(async () => {
        const result = await pauseCompanyConnectionAction(tenantId, key, reason);
        toastResult(t, result, "emailSuper.company.paused");
        if (result.ok) setPendingAction(null);
        router.refresh();
      });
    },
    disconnect(key: string) {
      startTransition(async () => {
        const result = await disconnectCompanyConnectionAction(tenantId, key);
        toastResult(t, result, "emailSuper.company.disconnected");
        setPendingAction(null);
        router.refresh();
      });
    },
    sendTest(key: string, to: string) {
      startTransition(async () => {
        const result = await sendCompanyTestEmailAction(tenantId, key, to);
        toastResult(t, result, "emailSuper.company.test_sent");
        if (result.ok) setPendingAction(null);
      });
    },
  };
}

export type OrgRouteActions = ReturnType<typeof useOrgRouteActions>;

function OrgRouteRow({
  tenantId,
  row,
  actions,
  receive = false,
}: {
  tenantId: string;
  row: ConnectionView;
  actions: OrgRouteActions;
  receive?: boolean;
}) {
  const { t } = useI18n();
  const send = isSendConnection(row);
  const provider = providerForConnection(row.connectionKey);
  const labelKey = connectionLabelKey(row.connectionKey);
  const name = labelKey ? t(labelKey) : row.connectionKey;
  const showVerify = row.health !== "ready" && row.health !== "verifying" && row.health !== "pending_approval";
  const subline = [row.outboundIdentityEmail, row.lastVerifiedAt ? row.lastVerifiedAt.slice(0, 10) : null]
    .filter(Boolean)
    .join(" · ");
  const gmail = isGmailConnectionKey(row.connectionKey) ? row.connectionKey : null;
  // The six-digit delivery block shows only while a send route waits for its code.
  const deliveryBlock = send && companyDeliveryVisible(row) ? <CompanyDeliveryBlock tenantId={tenantId} row={row} /> : null;

  return (
    <li className="min-w-0">
      <RouteRow
        provider={provider}
        title={name}
        tone={healthToneFor(row.health)}
        statusLabel={t(healthLabelKey(row.health))}
        activeLabel={row.active ? t("emailSuper.route.active") : null}
        subline={formatEmptyCell(subline || (receive ? "" : t("emailSuper.org.no_identity")))}
        error={row.failureCode ? failureMessageFor(row.failureCode) : null}
        note={deliveryBlock}
        switchControl={{
          checked: row.active,
          disabled: actions.pending || (!row.active && row.health !== "ready"),
          ariaLabel: send ? t("emailSuper.org.switch_active_send") : t("emailSuper.org.switch_receive_sync"),
          onCheckedChange: (next) => actions.toggleActive(row.connectionKey, next),
        }}
        actions={
          <>
            {showVerify ? (
              <Button type="button" variant="outline" className={EMAIL_BUTTON} disabled={actions.pending} onClick={() => actions.verify(row.connectionKey)}>
                {t("emailSuper.common.verify")}
              </Button>
            ) : null}
            {send ? (
              <Button
                type="button"
                variant="outline"
                className={EMAIL_BUTTON}
                disabled={actions.pending}
                onClick={() => actions.setPendingAction({ kind: "test", key: row.connectionKey })}
              >
                {t("emailSuper.common.send_test")}
              </Button>
            ) : null}
            {gmail ? <GmailConnectButton tenantId={tenantId} connectionKey={gmail} label="emailSuper.org.reconnect" /> : null}
            <Button
              type="button"
              variant="destructive"
              className={EMAIL_BUTTON}
              disabled={actions.pending}
              onClick={() => actions.setPendingAction({ kind: "disconnect", key: row.connectionKey })}
            >
              {t("emailSuper.company.disconnect")}
            </Button>
          </>
        }
        diagnostics={{
          stages: row.diagnosticStages,
          failureCode: row.failureCode,
          health: row.health,
          onRepair: () => actions.verify(row.connectionKey),
        }}
      />
    </li>
  );
}

/** One "Add another channel" entry: a Set up toggle and the inline setup panel under it. */
function OrgSetupEntry({
  tenantId,
  option,
  flags,
  health,
  open,
  onToggle,
  actions,
}: {
  tenantId: string;
  option: OrgSetupOption;
  flags: ProviderFlagsView | null;
  health: ConnectionView["health"] | null;
  open: boolean;
  onToggle: () => void;
  actions: OrgRouteActions;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const title = t(option.label);
  const description = t(option.description);

  async function save(draft: SetupDraft) {
    const input: CompanyConnectionDraftInput = {
      connectionKey: option.kind,
      fromEmail: draft.fromEmail,
      apiKey: draft.apiKey,
      sendWebhookSecret: draft.sendWebhookSecret,
      smtp: {
        host: draft.smtp.host,
        port: Number(draft.smtp.port),
        secure: draft.smtp.secure,
        username: draft.smtp.username,
        password: draft.smtp.password,
      },
    };
    const result = await saveCompanyConnectionDraftAction(tenantId, input);
    toastResult(t, result, "emailSuper.company.draft_saved");
    router.refresh();
    return result;
  }

  async function verify() {
    const result = await verifyCompanyConnectionAction(tenantId, option.kind);
    toastResult(t, result, "emailSuper.company.verified");
    router.refresh();
    return result;
  }

  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <EmailProviderTile provider={option.provider} host={option.preset?.host} decorative />
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-foreground">{title}</p>
            <p className="mt-0.5 break-words text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {/* The saved SMTP route has one health, not one per preset, so preset rows show no badge. */}
          {health && !option.preset ? <HealthBadge health={health} /> : null}
          <Button type="button" variant={open ? "secondary" : "outline"} aria-expanded={open} className={EMAIL_BUTTON} onClick={onToggle}>
            {t("emailSuper.org.set_up")}
          </Button>
        </div>
      </div>
      {open ? (
        <RouteSetupPanel
          idPrefix={`org-${tenantId}-${option.id}`}
          kind={option.kind}
          title={title}
          description={description}
          flags={flags}
          initialFromEmail=""
          smtp={null}
          preset={option.preset}
          health={health ?? "not_configured"}
          active={false}
          onClose={onToggle}
          onSave={save}
          onVerify={verify}
          onActivate={() => actions.activate(option.kind)}
        />
      ) : null}
    </li>
  );
}

/**
 * Small chip for JadeedX-managed sending: the platform mark and the address mail goes out from.
 * Shown when the company has no sending route of its own.
 */
export function ManagedSenderChip({ email }: { email: string }) {
  const { t } = useI18n();
  return (
    <span
      title={t("emailSuper.org.managed_title")}
      className="inline-flex h-7 w-fit max-w-full min-w-0 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-muted/40 pl-1 pr-2.5 text-xs text-foreground"
    >
      <EmailProviderTile provider="platform" className="size-5" decorative />
      <span className="sr-only">{t("emailSuper.org.managed_title")}: </span>
      <span className="min-w-0 truncate">{email}</span>
    </span>
  );
}

/** Sending emails: send routes with the active switch, and the Add another send channel entries. */
export function OrgSendingCard({
  tenantId,
  managedByLabel,
  connections,
  providers,
  managedSend = null,
  actions,
}: {
  tenantId: string;
  managedByLabel: string;
  connections: ConnectionView[];
  providers: ProviderFlagsView[];
  /** Set when the company sends through JadeedX-managed sending (no active route of its own). */
  managedSend?: { fromEmail: string } | null;
  actions: OrgRouteActions;
}) {
  const { t } = useI18n();
  /** Id of the add-channel row whose setup panel is open. */
  const [openSetup, setOpenSetup] = useState<string | null>(null);  const sendRows = connections.filter(isSendConnection).sort((a, b) => a.connectionKey.localeCompare(b.connectionKey));

  return (
    <SectionCard
      id="sending-emails"
      title={t("emailSuper.org.sending_title")}
      badge={<EmailStatusBadge tone="neutral" label={managedByLabel} />}
    >
      <div className="flex min-w-0 flex-col gap-5">
        {managedSend ? (
          <ul className="flex min-w-0 flex-col gap-3">
            <li className="min-w-0">
              {/* Same row as the company Sending card: the active managed route, which cannot be paused. */}
              <RouteRow
                provider="platform"
                title={t("emailSuper.org.managed_title")}
                tone="ready"
                statusLabel={null}
                activeLabel={t("emailSuper.route.active")}
                subline={managedSend.fromEmail}
                switchControl={{
                  checked: true,
                  disabled: true,
                  ariaLabel: t("emailSuper.org.switch_active_send"),
                  onCheckedChange: () => undefined,
                }}
                highlighted
                compact
              />
            </li>
          </ul>
        ) : null}
        {sendRows.length === 0 ? (
          managedSend ? null : (
          <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-4 text-sm text-muted-foreground">
            {t("emailSuper.company.no_connections")}
          </p>
          )
        ) : (
          <ul className="flex min-w-0 flex-col gap-3">
            {sendRows.map((row) => (
              <OrgRouteRow key={row.connectionKey} tenantId={tenantId} row={row} actions={actions} />
            ))}
          </ul>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <ul className="flex min-w-0 flex-col gap-3">
            {SETUP_OPTIONS.map((option) => (
              <OrgSetupEntry
                key={option.id}
                tenantId={tenantId}
                option={option}
                flags={providers.find((view) => view.provider === (option.kind === "smtp_send" ? "smtp" : "resend")) ?? null}
                health={sendRows.find((row) => row.connectionKey === option.kind)?.health ?? null}
                open={openSetup === option.id}
                onToggle={() => setOpenSetup((current) => (current === option.id ? null : option.id))}
                actions={actions}
              />
            ))}
            {sendRows.some((row) => row.connectionKey === "gmail_send") ? null : (
              <GmailConnectEntry
                tenantId={tenantId}
                connectionKey="gmail_send"
                title="emailSuper.company.route.gmail_send"
                description="emailSuper.org.gmail_send_description"
              />
            )}
          </ul>
        </div>
      </div>
    </SectionCard>
  );
}

/** Receiving emails: the receive rows, then the Add another receive channel block. */
export function OrgReceivingCard({
  tenantId,
  origin,
  managedByLabel,
  connections,
  providers,
  actions,
}: {
  tenantId: string;
  /** Public app origin, for the Resend Receiving endpoint shown in the setup panel. */
  origin: string;
  managedByLabel: string;
  connections: ConnectionView[];
  providers: ProviderFlagsView[];
  actions: OrgRouteActions;
}) {
  const { t } = useI18n();
  const receiveRows = connections.filter((row) => !isSendConnection(row)).sort((a, b) => a.connectionKey.localeCompare(b.connectionKey));
  const resendRow = connections.find((row) => row.connectionKey === "resend_receiving") ?? null;
  return (
    <SectionCard
      id="receiving-emails"
      title={t("emailSuper.org.receiving_title")}
      badge={<EmailStatusBadge tone="neutral" label={managedByLabel} />}
    >
      <div className="flex min-w-0 flex-col gap-5">
        {receiveRows.length === 0 ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-4 text-sm text-muted-foreground">
            {t("emailSuper.org.no_receive_channels")}
          </p>
        ) : (
          <ul className="flex min-w-0 flex-col gap-3">
            {receiveRows.map((row) => (
              <OrgRouteRow key={row.connectionKey} tenantId={tenantId} row={row} actions={actions} receive />
            ))}
          </ul>
        )}
        <ReceiveChannelAdd
          tenantId={tenantId}
          origin={origin}
          resendRow={resendRow}
          resendFlags={providers.find((view) => view.provider === "resend_receiving") ?? null}
          gmailMailboxRow={connections.find((row) => row.connectionKey === "gmail_mailbox") ?? null}
          mailboxCount={receiveRows.filter((row) => row.connectionKey.startsWith("imap_mailbox:")).length}
          onActivate={(key: string): Promise<EmailActionResult> => actions.activate(key)}
        />
      </div>
    </SectionCard>
  );
}

/** Confirmations and prompts for the organization's route actions. Render once per organization. */
export function OrgRouteDialogs({ actions }: { actions: OrgRouteActions }) {
  const { t } = useI18n();
  const action = actions.pendingAction;
  const replaceKey = actions.replaceKey;
  return (
    <>
      <ConfirmDialog
        open={replaceKey !== null}
        onOpenChange={(open) => {
          if (!open) actions.setReplaceKey(null);
        }}
        title={t("emailSuper.replace.title")}
        description={t("emailSuper.replace.body")}
        confirmLabel={t("emailSuper.replace.confirm")}
        cancelLabel={t("emailSuper.common.cancel")}
        confirmVariant="destructive"
        pending={actions.pending}
        contentClassName={EMAIL_FULLSCREEN_DIALOG}
        onConfirm={() => {
          if (replaceKey) actions.confirmReplace(replaceKey);
        }}
      />
      <PromptDialog
        open={action?.kind === "pause"}
        onOpenChange={(open) => {
          if (!open) actions.setPendingAction(null);
        }}
        title={t("emailSuper.pause.title")}
        description={t("emailSuper.pause.body")}
        label={t("emailSuper.pause.reason")}
        inputType="textarea"
        confirmLabel={t("emailSuper.common.pause")}
        confirmVariant="destructive"
        pending={actions.pending}
        onSubmit={(reason) => {
          if (action?.kind === "pause") actions.pause(action.key, reason);
        }}
      />
      <PromptDialog
        open={action?.kind === "test"}
        onOpenChange={(open) => {
          if (!open) actions.setPendingAction(null);
        }}
        title={t("emailSuper.test.title")}
        description={t("emailSuper.test.body")}
        label={t("emailSuper.test.recipient")}
        inputType="email"
        confirmLabel={t("emailSuper.common.send_test")}
        pending={actions.pending}
        onSubmit={(to) => {
          if (action?.kind === "test") actions.sendTest(action.key, to);
        }}
      />
      <ConfirmDialog
        open={action?.kind === "disconnect"}
        onOpenChange={(open) => {
          if (!open) actions.setPendingAction(null);
        }}
        title={t("emailSuper.company.disconnect_title")}
        description={t("emailSuper.company.disconnect_body")}
        confirmLabel={t("emailSuper.company.disconnect")}
        cancelLabel={t("emailSuper.common.cancel")}
        confirmVariant="destructive"
        pending={actions.pending}
        contentClassName={EMAIL_FULLSCREEN_DIALOG}
        onConfirm={() => {
          if (action?.kind === "disconnect") actions.disconnect(action.key);
        }}
      />
    </>
  );
}
