"use client";

import { useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import {
  activatePlatformRouteAction,
  pausePlatformRouteAction,
  savePlatformCredentialsAction,
  verifyPlatformRouteAction,
  type PlatformCredentialsInput,
} from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailStatusBadge, healthToneFor, type EmailProviderKey } from "@/components/email-center/ui";
import { RouteRow } from "@/components/email-center/org/route-row";
import { DiagnosticLiveRegion, DiagnosticPanel, diagnosticsVisible } from "@/components/email-center/org/diagnostic-panel";
import { failureMessageFor } from "@/components/email-center/org/view-model";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PLATFORM_TENANT_ID, type PlatformConnectionKey } from "@/lib/email-center/contracts";
import { SendTestDialog } from "@/components/email-center/org/send-test-dialog";
import { EMAIL_BUTTON, EMAIL_FULLSCREEN_DIALOG, HealthBadge, PromptDialog, SectionCard, toastResult } from "./ui";
import { RouteSetupPanel, type SetupDraft, type SetupKind } from "./route-setup-panel";
import { isPlatformSendKey } from "./platform-connections";
import { healthLabelKey } from "./health-view";
import { OutreachEventsCard } from "./outreach-events-card";
import { PlatformFallbackAccounts } from "./platform-fallback-accounts";
import { COMPANY_TAB_ID, SmtpProviderTabs } from "./smtp-provider-tabs";
import { CompanyDeliveryBlock, companyDeliveryVisible } from "@/components/superadmin/organizations/company-delivery-block";
import { codeInboxFor } from "@/lib/email-center/delivery-inbox";
import { platformPresetForHost, type PlatformSmtpPreset } from "@/lib/email-center/smtp-presets";
import type { PlatformEmailView, PlatformRouteCard } from "./view-types";

const SETUP_KIND: Record<PlatformConnectionKey, SetupKind> = {
  platform_resend_send: "resend_send",
  platform_smtp_send: "smtp_send",
  platform_resend_receiving: "resend_receiving",
};

function credentialInput(kind: SetupKind, key: PlatformConnectionKey, draft: SetupDraft): PlatformCredentialsInput {
  if (kind === "smtp_send") {
    return {
      connectionKey: key,
      fromEmail: draft.fromEmail,
      fromName: draft.fromName,
      smtp: {
        host: draft.smtp.host,
        port: Number(draft.smtp.port),
        secure: draft.smtp.secure,
        username: draft.smtp.username,
        password: draft.smtp.password,
      },
    };
  }
  if (kind === "resend_receiving") {
    return { connectionKey: key, apiKey: draft.apiKey, webhookSecret: draft.webhookSecret };
  }
  return {
    connectionKey: key,
    fromEmail: draft.fromEmail,
    fromName: draft.fromName,
    apiKey: draft.apiKey,
    sendWebhookSecret: draft.sendWebhookSecret,
  };
}

/** Save, verify, activate and pause for one platform route. Activating over an active route asks first. */
function usePlatformRouteActions(route: PlatformRouteCard) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const key = route.key;
  const kind = SETUP_KIND[key];

  async function save(draft: SetupDraft) {
    const result = await savePlatformCredentialsAction(credentialInput(kind, key, draft));
    toastResult(t, result, "emailSuper.route.saved");
    router.refresh();
    return result;
  }

  async function verify() {
    const result = await verifyPlatformRouteAction(key);
    toastResult(t, result, "emailSuper.route.verified");
    router.refresh();
    return result;
  }

  async function activate(replaceActive: boolean) {
    const result = await activatePlatformRouteAction(key, replaceActive);
    if (!result.ok && result.code === "replace_required") {
      setReplaceOpen(true);
    } else {
      setReplaceOpen(false);
      toastResult(t, result, "emailSuper.route.activated");
    }
    router.refresh();
    return result;
  }

  function confirmReplace() {
    startTransition(async () => {
      await activate(true);
    });
  }

  function pause(reason: string) {
    startTransition(async () => {
      const result = await pausePlatformRouteAction(key, reason);
      toastResult(t, result, "emailSuper.route.paused");
      if (result.ok) setPauseOpen(false);
      router.refresh();
    });
  }

  return {
    pending,
    replaceOpen,
    setReplaceOpen,
    pauseOpen,
    setPauseOpen,
    save,
    verify,
    activate: () => activate(false),
    confirmReplace,
    pause,
  };
}

type RouteActions = ReturnType<typeof usePlatformRouteActions>;

/**
 * One platform route inside a card: the shared route row (status, subline, failure copy and the
 * Diagnostics disclosure, the same as the organization rows), a Configure toggle, and the inline
 * setup panel under it. Repair opens the setup panel, where the route can be verified again.
 */
function PlatformRouteSummary({
  route,
  title,
  description,
  provider,
  receivingUrl,
  sendEventsUrl,
}: {
  route: PlatformRouteCard;
  title: string;
  description: string;
  provider: EmailProviderKey;
  receivingUrl?: string;
  sendEventsUrl?: string;
}) {
  const { t } = useI18n();
  const actions: RouteActions = usePlatformRouteActions(route);
  const [open, setOpen] = useState(false);
  const connection = route.connection;
  const health = connection?.health ?? "not_configured";
  const active = connection?.active ?? false;
  const offersPause = active;
  // The Resend route shows the account that is sending now: a backup one when the main account is out of quota.
  const inUseIndex = route.sendAccounts.findIndex((account) => account.inUse);
  const sendingNow = inUseIndex >= 0 ? route.sendAccounts[inUseIndex]! : null;
  const subline = [
    sendingNow ? sendingNow.fromEmail : route.fromEmail,
    inUseIndex > 0 ? t("emailSuper.fallback.backup_in_use") : null,
    connection?.lastVerifiedAt ? connection.lastVerifiedAt.slice(0, 10) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  // SMTP provider tabs live on the card. Picking one opens the form pre-filled for that provider.
  const isSmtp = SETUP_KIND[route.key] === "smtp_send";
  const savedHost = (route.smtp?.host ?? "").trim();
  const savedTabId = platformPresetForHost(savedHost)?.id ?? (savedHost ? COMPANY_TAB_ID : null);
  const [pick, setPick] = useState<{ id: string; preset: PlatformSmtpPreset | null; seq: number } | null>(null);
  // Diagnostics expands under the actions row, next to Configure.
  const [diagOpen, setDiagOpen] = useState(false);
  const stages = connection?.diagnosticStages ?? [];
  const failureCode = connection?.failureCode ?? "";
  const showDiagnostics = diagnosticsVisible(stages, failureCode);
  // Send routes have no description: the provider or key is enough.
  const sendRoute = isPlatformSendKey(route.key);
  const selectedTab = pick ? pick.id : savedTabId;
  // Company keeps a typed custom host, and only clears a saved provider host so the form starts empty.
  const startSmtp =
    pick?.id === COMPANY_TAB_ID && platformPresetForHost(savedHost) && route.smtp
      ? { ...route.smtp, host: "" }
      : route.smtp;
  function pickProvider(preset: PlatformSmtpPreset | null) {
    setPick({ id: preset?.id ?? COMPANY_TAB_ID, preset, seq: (pick?.seq ?? 0) + 1 });
    setOpen(true);
  }

  // The six-digit delivery block shows only while this send route waits for its code (same rule as companies).
  // The code goes to the route's From address, so that address is the saved inbox the block shows.
  const deliveryRow = connection ? { ...connection, deliveryInboxEmail: codeInboxFor(connection) } : null;
  const deliveryBlock = deliveryRow && companyDeliveryVisible(deliveryRow) ? (
    <CompanyDeliveryBlock tenantId={PLATFORM_TENANT_ID} row={deliveryRow} compact />
  ) : null;

  return (
    <div className="flex h-full min-w-0 flex-col gap-3">
      <RouteRow
        className="h-full"

        provider={provider}
        title={title}
        tone={healthToneFor(health)}
        statusLabel={t(healthLabelKey(health))}
        activeLabel={active ? t("emailSuper.route.active") : null}
        subline={subline || (SETUP_KIND[route.key] === "resend_receiving" ? "" : t("emailSuper.platform.no_from"))}
        note={
          <>
            {sendRoute ? null : <p className="min-w-0 text-xs break-words text-muted-foreground">{description}</p>}
            {isSmtp ? (
              <SmtpProviderTabs selectedId={selectedTab} disabled={actions.pending} onPick={pickProvider} />
            ) : null}
            {deliveryBlock}
          </>
        }
        error={connection?.failureCode ? failureMessageFor(connection.failureCode) : null}
        actions={
          <>
            {/* SMTP opens its form from the provider tabs, so it has no Configure button. */}
            {isSmtp ? null : (
              <Button
                type="button"
                variant={open ? "secondary" : "outline"}
                aria-expanded={open}
                className={EMAIL_BUTTON}
                onClick={() => setOpen((value) => !value)}
              >
                {t("emailSuper.platform.configure")}
              </Button>
            )}
            {showDiagnostics ? (
              <Button
                type="button"
                variant="outline"
                aria-expanded={diagOpen}
                className={EMAIL_BUTTON}
                onClick={() => setDiagOpen((value) => !value)}
              >
                {t("emailOrg.diagnostics.toggle")}
                <ChevronDown aria-hidden className={diagOpen ? "size-4 rotate-180 transition-transform" : "size-4 transition-transform"} />
              </Button>
            ) : null}
          </>
        }
        footer={
          showDiagnostics ? (
            <>
              <DiagnosticLiveRegion stages={stages} />
              {diagOpen ? (
                <DiagnosticPanel
                  stages={stages}
                  failureCode={failureCode}
                  health={health}
                  onRepair={() => setOpen(true)}
                  liveRegion={false}
                />
              ) : null}
            </>
          ) : null
        }
      />
      {route.key === "platform_resend_send" && sendEventsUrl ? (
        <PlatformFallbackAccounts route={route} sendEventsUrl={sendEventsUrl} />
      ) : null}
      {open ? (
        <RouteSetupPanel
          key={pick?.seq ?? 0}
          idPrefix={`platform-${route.key}`}
          kind={SETUP_KIND[route.key]}
          title={title}
          description={description}
          flags={route.flags}
          initialFromEmail={route.fromEmail}
          showFromName={isPlatformSendKey(route.key)}
          initialFromName={route.fromName}
          smtp={startSmtp}
          preset={pick?.preset ?? undefined}
          health={health}
          active={active}
          receivingUrl={receivingUrl}
          onClose={() => setOpen(false)}
          onSave={actions.save}
          onVerify={actions.verify}
          onActivate={actions.activate}
          onPause={offersPause ? () => actions.setPauseOpen(true) : undefined}
        />
      ) : null}
      <ConfirmDialog
        open={actions.replaceOpen}
        onOpenChange={actions.setReplaceOpen}
        title={t("emailSuper.replace.title")}
        description={t("emailSuper.replace.body")}
        confirmLabel={t("emailSuper.replace.confirm")}
        cancelLabel={t("emailSuper.common.cancel")}
        confirmVariant="destructive"
        pending={actions.pending}
        contentClassName={EMAIL_FULLSCREEN_DIALOG}
        onConfirm={actions.confirmReplace}
      />
      <PromptDialog
        open={actions.pauseOpen}
        onOpenChange={actions.setPauseOpen}
        title={t("emailSuper.pause.title")}
        description={t("emailSuper.pause.body")}
        label={t("emailSuper.pause.reason")}
        inputType="textarea"
        confirmLabel={t("emailSuper.common.pause")}
        confirmVariant="destructive"
        pending={actions.pending}
        onSubmit={actions.pause}
      />
    </div>
  );
}

/** Platform sending: the active route, Test Emails, and the Resend and SMTP send routes. */
export function PlatformSendingCard({ view }: { view: PlatformEmailView }) {
  const { t } = useI18n();
  const [helpOpen, setHelpOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);

  const sendRoutes = view.routes.filter((route) => isPlatformSendKey(route.key));
  const active = sendRoutes.find((route) => route.connection?.active) ?? null;
  const resend = sendRoutes.find((route) => route.key === "platform_resend_send");
  const smtp = sendRoutes.find((route) => route.key === "platform_smtp_send");

  const isSmtp = active?.key === "platform_smtp_send";
  const activeInUseIndex = active ? active.sendAccounts.findIndex((account) => account.inUse) : -1;
  const activeFrom = (activeInUseIndex >= 0 ? active?.sendAccounts[activeInUseIndex]?.fromEmail : null) || active?.fromEmail;
  // No description when no route is active: the card's status badge already says so.
  const subline = active
    ? [
        activeFrom || t("emailSuper.platform.no_from"),
        activeInUseIndex > 0 ? t("emailSuper.fallback.backup_in_use") : null,
        isSmtp && active.smtp?.host ? `${active.smtp.host}${active.smtp.port ? `:${active.smtp.port}` : ""}` : null,
        t("emailSuper.platform.route_kind", { kind: isSmtp ? "SMTP" : "Resend" }),
        active.connection?.lastVerifiedAt ? active.connection.lastVerifiedAt.slice(0, 10) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  const activeLabel = active ? (isSmtp ? t("emailSuper.route.smtp_send") : t("emailSuper.route.resend_send")) : null;

  return (
    <>
      <SectionCard
        id="platform-sending"
        title={
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span>{t("emailSuper.platform.sending_title")}</span>
            {activeLabel ? <span className="text-sm font-normal text-muted-foreground">· {activeLabel}</span> : null}
          </span>
        }
        description={subline}
        badge={
          active ? (
            <HealthBadge health={active.connection?.health ?? "not_configured"} />
          ) : (
            <EmailStatusBadge tone="not_enabled" label={t("emailSuper.health.not_configured")} />
          )
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className={EMAIL_BUTTON}
              disabled={!active}
              onClick={() => setTestOpen(true)}
            >
              {t("emailSuper.platform.test_emails")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("emailSuper.platform.help_label")}
              aria-expanded={helpOpen}
              className="size-11 md:size-9"
              onClick={() => setHelpOpen((value) => !value)}
            >
              ?
            </Button>
          </div>
        }
      >
        <div className="flex min-w-0 flex-col gap-4">
          {helpOpen ? (
            <p className="rounded-[var(--radius-card)] bg-[var(--color-field)] p-3 text-sm text-muted-foreground">
              {t("emailSuper.platform.help_body")}
            </p>
          ) : null}
          <div className="grid min-w-0 gap-3 md:grid-cols-2">
            {resend ? (
              <PlatformRouteSummary
                route={resend}
                title={t("emailSuper.route.resend_send")}
                description={t("emailSuper.route.resend_send_description")}
                provider="resend"
                sendEventsUrl={view.sendEventsUrl}
              />
            ) : null}
            {smtp ? (
              <PlatformRouteSummary
                route={smtp}
                title={t("emailSuper.route.smtp_send")}
                description={t("emailSuper.route.smtp_send_description")}
                provider="smtp"
              />
            ) : null}
          </div>
        </div>
      </SectionCard>
      {active ? (
        <SendTestDialog open={testOpen} onOpenChange={setTestOpen} tenantId={PLATFORM_TENANT_ID} />
      ) : null}
    </>
  );
}

/** Platform receiving: the shared inbound webhook, separate from outbound Resend. */
export function PlatformReceivingCard({ view }: { view: PlatformEmailView }) {
  const { t } = useI18n();
  const receiving = view.routes.find((route) => route.key === "platform_resend_receiving") ?? null;
  if (!receiving) return null;
  const active = receiving.connection?.active ?? false;
  return (
    <SectionCard
      id="platform-receiving"
      title={t("emailSuper.platform.receiving_title")}
      badge={
        <EmailStatusBadge
          tone={active ? "active" : "not_enabled"}
          label={active ? t("emailSuper.route.active") : t("emailSuper.platform.not_enabled")}
        />
      }
    >
      <PlatformRouteSummary
        route={receiving}
        title={t("emailSuper.route.resend_receiving")}
        description={t("emailSuper.platform.receiving_route_description")}
        provider="resend"
        receivingUrl={view.receivingUrl}
      />
    </SectionCard>
  );
}

/** Platform outreach delivery events: the Resend Sending webhook URL for the platform route. */
export function PlatformOutreachCard({ view }: { view: PlatformEmailView }) {
  const resend = view.routes.find((route) => route.key === "platform_resend_send") ?? null;
  if (!resend) return null;
  return (
    <OutreachEventsCard
      id="platform-outreach"
      url={view.sendEventsUrl}
      secretSaved={resend.flags?.hasSendWebhookSecret ?? false}
    />
  );
}
