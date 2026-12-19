"use client";

import { useState } from "react";

import { EmailSectionCard, healthToneFor } from "@/components/email-center/ui";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IMAP_PRESETS, imapPresetIdForHost, type ImapPresetId } from "@/lib/email-center/imap-presets";
import { cn } from "@/lib/utils";

import * as Calls from "./connection-calls";
import { GmailMailboxSetupFooter } from "./gmail-mailbox-setup";
import { GmailSendDisconnectConfirm } from "./gmail-send-setup";
import { ImapMailboxDialog } from "./imap-mailbox-dialog";
import { IMAP_PRESET_COPY_KEYS } from "./imap-preset-copy";
import type { RouteDiagnosticsProps } from "./diagnostic-panel";
import { PauseRouteDialog } from "./pause-route-dialog";
import { AddChannelBlock, AddChannelItem, RouteRow, type RouteRowSwitch } from "./route-row";
import { canShowDisconnect, canShowRemove, disconnectCopyKeys, routeDiagnostics } from "./route-actions";
import { ResendReceivingDialog } from "./resend-receiving-dialog";
import { InlineNotice, Pill, TOUCH_BUTTON, useEmailAction, useTr } from "./org-primitives";
import {
  MAX_IMAP_MAILBOXES_UI,
  findRoute,
  HEALTH_LABEL_KEYS,
  healthLabelFor,
  healthStateForLabel,
  joinSubline,
  formatActivityTime,
  receiveSwitchModel,
  resendReceivingStage,
  routeDateLabel,
  failureMessageFor,
  type HealthLabel,
  type OrgEmailView,
  type OrgMailboxView,
  type OrgRouteView,
} from "./view-model";

type Props = { view: OrgEmailView; readOnly: boolean; managed: boolean };

type PauseTarget = { key: string; title: string };

/** Gmail, custom mailbox (IMAP) and Resend Receiving rows, with add-channel blocks. */
/** Card action pill: outlined and rounded, matching the Gmail card's buttons. */
const ROUTE_ACTION_BUTTON = `${TOUCH_BUTTON} rounded-full px-4`;

export function ReceivingSection({ view, readOnly, managed }: Props) {
  const t = useTr();
  const { run, loader } = useEmailAction();
  const { stage, route: resendRequest } = resendReceivingStage(view.inboundRoutes);
  const receivingRoute = findRoute(view.routes, "resend_receiving");
  const [imapEditing, setImapEditing] = useState<OrgMailboxView | "new" | null>(null);
  /** IMAP preset row the new-mailbox dialog was opened from. */
  const [imapPresetId, setImapPresetId] = useState<ImapPresetId | null>(null);
  const [imapRemoving, setImapRemoving] = useState<OrgMailboxView | null>(null);
  const [resendOpen, setResendOpen] = useState(false);
  const [resendDisconnect, setResendDisconnect] = useState(false);
  const [gmailDisconnect, setGmailDisconnect] = useState(false);
  // Disconnect or remove in progress: the confirm shows its button spinner, not the full-page loader.
  const [disconnecting, setDisconnecting] = useState(false);
  const [pauseTarget, setPauseTarget] = useState<PauseTarget | null>(null);
  // The receive route whose switch is saving, so only that switch shows the spinner.
  const [switchPending, setSwitchPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  // A disconnected Gmail route reads as absent, so the Connect entry comes back.
  const gmail = view.gmailMailbox && view.gmailMailbox.health !== "not_configured" ? view.gmailMailbox : null;
  const atImapLimit = view.mailboxes.length >= MAX_IMAP_MAILBOXES_UI;
  const resendLive = stage !== "none";
  const resendApproved = stage === "approved";
  const showGmailAdd = !readOnly && view.allowGmailOAuth && gmail === null;
  const showResendAdd = !readOnly && stage === "none";
  // At the limit the add item stays, with its button disabled and the limit copy in place of the description.
  const showImapAdd = !readOnly;
  const hasAddBlock = showGmailAdd || showResendAdd || showImapAdd;

  function renderImapAdd(preset: (typeof IMAP_PRESETS)[number]) {
    return (
      <AddChannelItem
        key={preset.id}
        provider="imap"
        host={preset.host}
        title={t(IMAP_PRESET_COPY_KEYS[preset.id].label)}
        description={
          atImapLimit
            ? t("emailOrg.receiving.imap.limit", { max: MAX_IMAP_MAILBOXES_UI })
            : t(IMAP_PRESET_COPY_KEYS[preset.id].hint)
        }
        action={
          <Button
            type="button"
            variant="outline"
            className={TOUCH_BUTTON}
            disabled={atImapLimit}
            onClick={() => {
              setImapPresetId(preset.id);
              setImapEditing("new");
            }}
          >
            {t("emailOrg.receiving.imap.add")}
          </Button>
        }
      />
    );
  }
  const resendCopy = disconnectCopyKeys("resend_receiving", { incompleteResendSetup: stage === "pending" });

  function resendLabel(): HealthLabel {
    if (stage === "pending") return "pending_approval";
    if (stage === "approved") return receivingRoute ? healthLabelFor(receivingRoute.health) : "action_needed";
    if (stage === "rejected" || stage === "revoked") return "blocked";
    return "not_enabled";
  }

  /** Turns a ready, paused receiving route back on and shows the outcome. */
  async function activateReceive(key: string) {
    setSwitchPending(key);
    const result = await run(() => Calls.activateRoute(key), { silent: true, quiet: true });
    setSwitchPending(null);
    setNotice(result.ok ? { tone: "success", text: t("emailOrg.route.activated") } : { tone: "error", text: result.message ?? t("emailOrg.route.failed") });
  }

  /** Re-runs verification for one receiving route and shows the outcome. */
  async function verifyKey(key: string) {
    const result = await run(() => Calls.verifyRoute(key), { silent: true });
    // A check still waiting on its email is not verified yet: the card shows that state, so no banner.
    if (result.ok && result.status === "waiting") {
      setNotice(null);
      return;
    }
    setNotice(result.ok ? { tone: "success", text: t("emailOrg.route.verified") } : { tone: "error", text: result.message ?? t("emailOrg.route.failed") });
  }

  /** Disconnect (or, for IMAP, remove) through the single server path, then show the outcome. */
  async function disconnectKey(key: string, doneText: string) {
    setDisconnecting(true);
    const result = await run(() => Calls.disconnectRoute(key), { silent: true, quiet: true });
    setDisconnecting(false);
    setNotice(result.ok ? { tone: "success", text: doneText } : { tone: "error", text: result.message ?? t("emailOrg.common.error") });
  }

  return (
    <EmailSectionCard
      id="email-receiving"
      title={t("emailOrg.receiving.title")}
      badge={managed ? <Pill>{t("emailOrg.managed.badge")}</Pill> : null}
    >
      <div className="min-w-0 space-y-4">
        {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}
        {readOnly && atImapLimit ? <InlineNotice tone="info">{t("emailOrg.receiving.imap.limit", { max: MAX_IMAP_MAILBOXES_UI })}</InlineNotice> : null}

        <div className="grid min-w-0 gap-3">
          {gmail ? (
            <GmailRow
              route={gmail}
              readOnly={readOnly}
              allowOAuth={view.allowGmailOAuth}
              diagnostics={routeDiagnostics(gmail, { readOnly, onRepair: () => void verifyKey("gmail_mailbox") })}
              onDisconnect={() => setGmailDisconnect(true)}
              onPause={() => setPauseTarget({ key: "gmail_mailbox", title: t("emailOrg.receiving.gmail.title") })}
              pending={switchPending === "gmail_mailbox"}
              onResume={() => void activateReceive("gmail_mailbox")}
            />
          ) : null}

          {view.mailboxes.map((mailbox) => {
            const route = mailbox.route;
            const key = `imap_mailbox:${mailbox.instanceId}`;
            const label: HealthLabel = route ? healthLabelFor(route.health) : "not_enabled";
            const model = route ? receiveSwitchModel({ route, readOnly }) : null;
            const switchControl: RouteRowSwitch | undefined = model
              ? {
                  checked: model.checked,
                  disabled: model.disabled,
                  pending: switchPending === key,
                  ariaLabel: t(model.ariaKey),
                  onCheckedChange: () =>
                    model.action === "activate"
                      ? void activateReceive(key)
                      : setPauseTarget({ key, title: mailbox.label || mailbox.host }),
                }
              : undefined;
            // A known provider host shows its logo and name. Any other host keeps the generic mail icon.
            const vendor = imapPresetIdForHost(mailbox.host);
            const vendorName = vendor === "custom" ? null : t(IMAP_PRESET_COPY_KEYS[vendor].label);
            return (
              <RouteRow
                key={mailbox.instanceId}
                provider={vendor === "custom" ? "smtp" : vendor}
                title={mailbox.label || vendorName || mailbox.host}
                tone={healthToneFor(healthStateForLabel(label))}
                statusLabel={t(HEALTH_LABEL_KEYS[label])}
                subline={joinSubline([
                  mailbox.username,
                  route ? routeDateLabel(route) : "",
                ])}
                reason={model?.reasonKey ? t(model.reasonKey) : null}
                error={route?.failureCode ? failureMessageFor(route.failureCode) : null}
                actions={
                  readOnly ? null : (
                    <>
                      <Button type="button" variant="outline" className={ROUTE_ACTION_BUTTON} onClick={() => void verifyKey(key)}>
                        {t("emailOrg.common.verifyAgain")}
                      </Button>
                      <Button type="button" variant="outline" className={ROUTE_ACTION_BUTTON} onClick={() => setImapEditing(mailbox)}>
                        {t("emailOrg.common.edit")}
                      </Button>
                      {canShowRemove(key, readOnly) ? (
                        <Button
                          type="button"
                          variant="outline"
                          className={cn(ROUTE_ACTION_BUTTON, "text-destructive hover:text-destructive")}
                          onClick={() => setImapRemoving(mailbox)}
                        >
                          {t("emailOrg.common.remove")}
                        </Button>
                      ) : null}
                    </>
                  )
                }
                switchControl={switchControl}
                diagnostics={routeDiagnostics(route, { readOnly, onRepair: () => void verifyKey(key) })}
              />
            );
          })}

          {resendLive ? (
            <RouteRow
              provider="resend"
              title={t("emailOrg.receiving.resend.title")}
              tone={healthToneFor(healthStateForLabel(resendLabel()))}
              statusLabel={t(HEALTH_LABEL_KEYS[resendLabel()])}
              subline={joinSubline([
                resendRequest?.address,
                resendRequest?.requestedAt ? formatActivityTime(resendRequest.requestedAt) : "",
              ])}
              actions={
                <>
                  {readOnly && stage !== "approved" ? null : (
                    <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => setResendOpen(true)}>
                      {stage === "approved" ? t("emailOrg.common.edit") : t("emailOrg.receiving.resend.manage")}
                    </Button>
                  )}
                  {canShowDisconnect("resend_receiving", receivingRoute, readOnly) ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className={cn(TOUCH_BUTTON, "text-destructive hover:text-destructive")}
                      onClick={() => setResendDisconnect(true)}
                    >
                      {stage === "pending" ? t("emailOrg.receiving.resend.cancelSetup") : t("emailOrg.common.disconnect")}
                    </Button>
                  ) : null}
                </>
              }
              switchControl={
                resendApproved && receivingRoute
                  ? (() => {
                      const model = receiveSwitchModel({ route: receivingRoute, readOnly });
                      return {
                        checked: model.checked,
                        disabled: model.disabled,
                        pending: switchPending === "resend_receiving",
                        ariaLabel: t(model.ariaKey),
                        onCheckedChange: () =>
                          model.action === "activate"
                            ? void activateReceive("resend_receiving")
                            : setPauseTarget({ key: "resend_receiving", title: t("emailOrg.receiving.resend.title") }),
                      };
                    })()
                  : undefined
              }
              reason={
                resendApproved && receivingRoute
                  ? (receiveSwitchModel({ route: receivingRoute, readOnly }).reasonKey ?? null)
                  : null
              }
              diagnostics={routeDiagnostics(receivingRoute, { readOnly, onRepair: () => void verifyKey("resend_receiving") })}
            />
          ) : null}
        </div>

        {hasAddBlock ? (
          <AddChannelBlock>
            {showResendAdd ? (
              <AddChannelItem
                provider="resend"
                title={t("emailOrg.receiving.resend.addTitle")}
                description={t("emailOrg.receiving.resend.addDescription")}
                action={
                  <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => setResendOpen(true)}>
                    {t("emailOrg.receiving.resend.connect")}
                  </Button>
                }
              />
            ) : null}
            {showGmailAdd ? (
              <AddChannelItem
                provider="gmail"
                title={t("emailOrg.receiving.gmail.title")}
                description={t("emailOrg.receiving.gmail.description")}
                action={
                  <a
                    href="/api/email-center/gmail/start?connectionKey=gmail_mailbox"
                    className={cn(buttonVariants({ variant: "outline" }), TOUCH_BUTTON)}
                  >
                    {t("emailOrg.common.connect")}
                  </a>
                }
              />
            ) : null}
            {/* Gmail is connected with Google sign-in in its own row, so its IMAP preset lives only in the setup form. */}
            {showImapAdd ? IMAP_PRESETS.filter((preset) => preset.id !== "custom" && preset.id !== "gmail").map(renderImapAdd) : null}
            {showImapAdd ? IMAP_PRESETS.filter((preset) => preset.id === "custom").map(renderImapAdd) : null}
          </AddChannelBlock>
        ) : null}

        {!gmail && !resendLive && view.mailboxes.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("emailOrg.receiving.empty")}</p>
        ) : null}
      </div>

      {imapEditing ? (
        <ImapMailboxDialog
          key={imapEditing === "new" ? `new:${imapPresetId ?? "custom"}` : imapEditing.instanceId}
          mailbox={imapEditing === "new" ? null : imapEditing}
          view={view}
          initialPresetId={imapEditing === "new" ? (imapPresetId ?? undefined) : undefined}
          onOpenChange={(open) => {
            if (!open) {
              setImapEditing(null);
              setImapPresetId(null);
            }
          }}
        />
      ) : null}

      <ResendReceivingDialog
        open={resendOpen}
        onOpenChange={setResendOpen}
        view={view}
        stage={stage}
        route={resendRequest}
        readOnly={readOnly}
      />

      <ConfirmDialog
        open={imapRemoving !== null}
        onOpenChange={(open) => {
          if (!open) setImapRemoving(null);
        }}
        title={t("emailOrg.receiving.imap.removeTitle")}
        description={t("emailOrg.receiving.imap.removeDescription")}
        confirmLabel={t("emailOrg.common.remove")}
        cancelLabel={t("emailOrg.common.cancel")}
        confirmVariant="destructive"
        pending={disconnecting}
        onConfirm={async () => {
          if (imapRemoving) {
            await disconnectKey(`imap_mailbox:${imapRemoving.instanceId}`, t("emailOrg.receiving.imap.removed"));
          }
          setImapRemoving(null);
        }}
      />

      <GmailSendDisconnectConfirm
        open={gmailDisconnect}
        onOpenChange={setGmailDisconnect}
        accountEmail={gmail?.outboundIdentityEmail ?? ""}
        pending={disconnecting}
        onConfirm={async () => {
          await disconnectKey("gmail_mailbox", t("emailOrg.disconnect.done"));
          setGmailDisconnect(false);
        }}
      />

      {resendCopy ? (
        <ConfirmDialog
          open={resendDisconnect}
          onOpenChange={setResendDisconnect}
          title={t(resendCopy.titleKey)}
          description={t(resendCopy.descriptionKey)}
          confirmLabel={t(resendCopy.confirmKey)}
          cancelLabel={t("emailOrg.common.cancel")}
          confirmVariant="destructive"
          pending={disconnecting}
          onConfirm={async () => {
            await disconnectKey("resend_receiving", t("emailOrg.disconnect.done"));
            setResendDisconnect(false);
          }}
        />
      ) : null}

      <PauseRouteDialog
        open={pauseTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPauseTarget(null);
        }}
        title={pauseTarget ? t("emailOrg.pause.title", { route: pauseTarget.title }) : ""}
        description={t("emailOrg.pause.receiveDescription")}
        onConfirm={async (reason) => {
          if (!pauseTarget) return;
          setSwitchPending(pauseTarget.key);
          const result = await run(() => Calls.pauseRoute(pauseTarget.key, reason), { silent: true, quiet: true });
          setSwitchPending(null);
          setNotice(
            result.ok
              ? { tone: "success", text: t("emailOrg.pause.paused") }
              : { tone: "error", text: result.message ?? t("emailOrg.route.failed") },
          );
        }}
      />
      {loader}
    </EmailSectionCard>
  );
}

/**
 * Gmail mailbox row. Gmail OAuth is ready once it connects, so there is no self-check or verify
 * step. The footer carries Reconnect (or Connect) and Remove connection. Remove opens the Gmail disconnect confirm.
 */
function GmailRow({
  route,
  readOnly,
  allowOAuth,
  diagnostics,
  onDisconnect,
  onPause,
  onResume,
  pending,
}: {
  route: OrgRouteView;
  readOnly: boolean;
  allowOAuth: boolean;
  diagnostics: RouteDiagnosticsProps | undefined;
  onDisconnect: () => void;
  onPause: () => void;
  onResume: () => void;
  pending: boolean;
}) {
  const t = useTr();
  const label = healthLabelFor(route.health);
  const model = receiveSwitchModel({ route, readOnly });
  return (
    <RouteRow
      provider="gmail"
      title={t("emailOrg.receiving.gmail.title")}
      tone={healthToneFor(healthStateForLabel(label))}
      statusLabel={t(HEALTH_LABEL_KEYS[label])}
      subline={joinSubline([route.outboundIdentityEmail, routeDateLabel(route)])}
      reason={null}
      error={route.failureCode ? failureMessageFor(route.failureCode) : null}
      actions={
        <GmailMailboxSetupFooter
          readOnly={readOnly}
          route={route}
          allowOAuth={allowOAuth}
          onRemove={onDisconnect}
        />
      }
      switchControl={{
        checked: model.checked,
        disabled: model.disabled,
        pending,
        ariaLabel: t(model.ariaKey),
        onCheckedChange: model.action === "activate" ? onResume : onPause,
      }}
      diagnostics={diagnostics}
    />
  );
}
