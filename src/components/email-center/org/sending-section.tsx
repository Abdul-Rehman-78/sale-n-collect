"use client";

import { Fragment, useEffect, useState } from "react";

import { EmailSectionCard, healthToneFor } from "@/components/email-center/ui";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";
import { SMTP_PRESETS, presetForHost, type SmtpPreset } from "@/lib/email-center/smtp-presets";

import * as Calls from "./connection-calls";
import { AddChannelBlock, AddChannelItem, RouteRow, type RouteRowSwitch } from "./route-row";
import { RouteSetupDialog } from "./route-setup-dialog";
import { SMTP_PRESET_COPY_KEYS } from "./smtp-preset-copy";
import { PauseRouteDialog } from "./pause-route-dialog";
import { GMAIL_SEND_CONNECT_HREF, GmailSendDisconnectConfirm } from "./gmail-send-setup";
import { canShowDisconnect, disconnectCopyKeys, routeDiagnostics } from "./route-actions";
import { InlineNotice, Pill, TOUCH_BUTTON, useEmailAction, useTr } from "./org-primitives";

/** Row action pill: outlined and rounded, matching the Gmail reconnect button. */
const ROUTE_ACTION_BUTTON = `${TOUCH_BUTTON} rounded-full px-4`;
import {
  addableSendRoutes,
  isSmtpRouteKey,
  providerForSendRoute,
  routeDescriptionKeyFor,
  routeTitleKeyFor,
  HEALTH_LABEL_KEYS,
  failureMessageFor,
  findRoute,
  healthLabelFor,
  isSendRouteKey,
  joinSubline,
  needsReplaceConfirm,
  routeDateLabel,
  sendRouteRows,
  withoutDisconnectedGmail,
  sendSwitchModel,
  healthStateForLabel,
  type HealthLabel,
  type OrgEmailView,
  type SendRouteKey,
} from "./view-model";

type Props = { view: OrgEmailView; readOnly: boolean; managed: boolean };

/** Health label for one send route row. The managed route has no row until it is used. */
function rowLabel(key: SendRouteKey, view: OrgEmailView): HealthLabel {
  const route = findRoute(view.routes, key);
  if (route) return healthLabelFor(route.health);
  if (key === "managed_send") return view.managedAvailable ? "ready" : "not_enabled";
  return "not_enabled";
}

/** Name of a send route. An SMTP mailbox is named after its saved provider, for example "Hostinger mailbox". */
function titleFor(key: string, view: OrgEmailView, t: (key: string, params?: Record<string, string | number>) => string): string {
  if (!isSendRouteKey(key)) return key;
  if (isSmtpInstanceKey(key)) {
    const preset = presetForHost(findRoute(view.routes, key)?.smtpSettings?.host ?? "");
    return preset ? t("emailOrg.testSend.mailboxName", { provider: preset.label }) : t("emailOrg.sending.smtp.mailbox");
  }
  return t(routeTitleKeyFor(key));
}

/** Send routes whose unfinished setup can be removed outright (Gmail has its own disconnect flow). */
const REMOVABLE_SEND_KEYS: ReadonlySet<string> = new Set(["resend_send", "smtp_send", "outlook_send"]);

/** The provider preset whose host the saved SMTP route uses, or undefined for a custom host or any other route. */
function savedSmtpPreset(key: SendRouteKey, view: OrgEmailView): SmtpPreset | undefined {
  if (isSmtpInstanceKey(key)) return presetForHost(findRoute(view.routes, key)?.smtpSettings?.host ?? "");
  return key === "smtp_send" ? presetForHost(view.smtp?.host ?? "") : undefined;
}

/** A new SMTP send mailbox: each setup gets its own route key, so mailboxes never share settings. */
function newSmtpRouteKey(): SendRouteKey {
  return `smtp_send:${crypto.randomUUID()}`;
}

/** Sending emails card: one row per send route, add channels, and sender identity. */
export function SendingSection({ view, readOnly, managed }: Props) {
  const t = useTr();
  const { run, loader } = useEmailAction();
  const [dialogKey, setDialogKey] = useState<SendRouteKey | null>(null);
  /** SMTP provider preset the setup dialog was opened from. Null for Custom SMTP and for Edit. */
  const [smtpPreset, setSmtpPreset] = useState<SmtpPreset | null>(null);
  /** True when the SMTP dialog opened from an add-channel row (a new setup), false when it opened from Edit. */
  const [smtpNewSetup, setSmtpNewSetup] = useState(false);
  const [replaceKey, setReplaceKey] = useState<SendRouteKey | null>(null);
  const [pauseKey, setPauseKey] = useState<SendRouteKey | null>(null);
  // The route whose switch is saving, so only that switch shows the spinner.
  const [switchPending, setSwitchPending] = useState<string | null>(null);
  const [disconnectKey, setDisconnectKey] = useState<SendRouteKey | null>(null);
  // Disconnect in progress: the confirm shows its button spinner, not the full-page loader.
  const [disconnecting, setDisconnecting] = useState(false);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  // The route the user just activated. It shows as active at once; the server view catches up on refresh.
  const [activatedKey, setActivatedKey] = useState<SendRouteKey | null>(null);

  // Any new server view (the refresh after an action) is the source of truth again.
  useEffect(() => {
    setActivatedKey(null);
  }, [view]);

  const activeKey = activatedKey ?? view.activeSendKey;
  const liveRoutes = withoutDisconnectedGmail(view.routes);
  const rows = sendRouteRows(liveRoutes);
  const addable = addableSendRoutes(liveRoutes);

  async function activate(key: SendRouteKey, replaceActive: boolean) {
    setSwitchPending(key);
    const result = await run(() => Calls.activateRoute(key, replaceActive), { silent: true, quiet: true });
    setSwitchPending(null);
    if (result.ok) setActivatedKey(key);
    setNotice(
      result.ok
        ? { tone: "success", text: t("emailOrg.route.activated") }
        : { tone: "error", text: result.message ?? t("emailOrg.route.failed") },
    );
  }

  function requestActivate(key: SendRouteKey) {
    if (needsReplaceConfirm(activeKey, key)) {
      setReplaceKey(key);
      return;
    }
    void activate(key, false);
  }

  async function verify(key: SendRouteKey) {
    const result = await run(() => Calls.verifyRoute(key), { silent: true });
    // A check still waiting on its email is not verified yet: the card shows that state, so no banner.
    if (result.ok && result.status === "waiting") {
      setNotice(null);
      return;
    }
    setNotice(
      result.ok
        ? { tone: "success", text: t("emailOrg.route.verified") }
        : { tone: "error", text: result.message ?? t("emailOrg.route.failed") },
    );
  }

  /** Disconnect clears the route's credentials on the server (disconnectRoute); the confirm came first. */
  async function disconnect(key: SendRouteKey) {
    setDisconnecting(true);
    const result = await run(() => Calls.disconnectRoute(key), { silent: true, quiet: true });
    setDisconnecting(false);
    setNotice(
      result.ok
        ? { tone: "success", text: t("emailOrg.disconnect.done") }
        : { tone: "error", text: result.message ?? t("emailOrg.common.error") },
    );
    setDisconnectKey(null);
  }

  const disconnectCopy = disconnectKey && disconnectKey !== "gmail_send" ? disconnectCopyKeys(disconnectKey) : null;

  return (
    <EmailSectionCard
      id="email-sending"
      title={t("emailOrg.sending.title")}
      badge={managed ? <Pill>{t("emailOrg.managed.badge")}</Pill> : null}
    >
      <div className="min-w-0 space-y-4">
        {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}

        <div className="grid min-w-0 gap-3">
          {rows.map((key) => {
            const route = findRoute(view.routes, key);
            const label = rowLabel(key, view);
            const isActive = key === activeKey;
            // A saved SMTP route on a known host carries that provider's name and logo.
            const savedPreset = savedSmtpPreset(key, view);
            const model = sendSwitchModel({
              key,
              route,
              isActive,
              managedAvailable: view.managedAvailable,
              readOnly,
            });
            const switchControl: RouteRowSwitch = {
              checked: model.checked,
              disabled: model.disabled,
              pending: switchPending === key,
              ariaLabel: t(model.ariaKey),
              onCheckedChange: () => {
                if (model.action === "pause") setPauseKey(key);
                else if (model.action === "activate") requestActivate(key);
              },

            };
            const managedNow = key === "managed_send" && view.managedAvailable ? view.managedSending : null;
            const subline = managedNow
              ? joinSubline([managedNow.fromEmail, managedNow.usingBackup ? t("emailOrg.sending.managed.backup") : null])
              : route === null
                ? ""
                : joinSubline([route.outboundIdentityEmail, routeDateLabel(route)]);
            const actions =
              route && !readOnly ? (
                <>
                  {key === "managed_send" ? null : (
                    <Button
                      type="button"
                      variant="outline"
                      className={ROUTE_ACTION_BUTTON}
                      onClick={() => {
                        setSmtpNewSetup(false);
                        setDialogKey(key);
                      }}
                    >
                      {t("emailOrg.common.edit")}
                    </Button>
                  )}
                  {key === "managed_send" || key === "gmail_send" ? null : (
                    <Button type="button" variant="outline" className={ROUTE_ACTION_BUTTON} onClick={() => verify(key)}>
                      {t("emailOrg.common.verifyAgain")}
                    </Button>
                  )}
                  {/* A setup that is not ready yet is removed completely: its card leaves the list. A ready route keeps Disconnect. */}
                  {(REMOVABLE_SEND_KEYS.has(key) || isSmtpInstanceKey(key)) && route && route.health !== "ready" ? (
                    readOnly ? null : (
                      <Button
                        type="button"
                        variant="outline"
                        className={`${ROUTE_ACTION_BUTTON} text-destructive hover:text-destructive`}
                        onClick={() => setDisconnectKey(key)}
                      >
                        {t("emailOrg.common.remove")}
                      </Button>
                    )
                  ) : canShowDisconnect(key, route, readOnly) ? (
                    <Button
                      type="button"
                      variant="outline"
                      className={`${ROUTE_ACTION_BUTTON} text-destructive hover:text-destructive`}
                      onClick={() => setDisconnectKey(key)}
                    >
                      {t("emailOrg.common.disconnect")}
                    </Button>
                  ) : null}
                </>
              ) : null;
            return (
              <RouteRow
                key={key}
                provider={savedPreset?.provider ?? providerForSendRoute(key)}
                title={savedPreset && !isSmtpInstanceKey(key) ? t(SMTP_PRESET_COPY_KEYS[savedPreset.id].label) : titleFor(key, view, t)}
                tone={healthToneFor(healthStateForLabel(label))}
                statusLabel={key === "managed_send" && label === "ready" && isActive ? null : t(HEALTH_LABEL_KEYS[label])}
                activeLabel={isActive ? t("emailOrg.sending.active") : null}
                subline={subline}
                reason={model.reasonKey ? t(model.reasonKey) : null}
                error={route?.failureCode ? failureMessageFor(route.failureCode) : null}
                actions={actions}
                switchControl={switchControl}
                highlighted={isActive}
                compact={key === "managed_send"}
                diagnostics={routeDiagnostics(route, { readOnly, onRepair: () => void verify(key) })}
              />
            );
          })}
        </div>

        {!readOnly ? (
          <AddChannelBlock>
            {/* SMTP provider rows always show while the card is editable; the other send channels only while addable. */}
            {([...addable.filter((key) => key !== "smtp_send"), "smtp_send"] as SendRouteKey[]).map((key) =>
              key === "smtp_send" ? (
                <Fragment key={key}>
                  {/* Gmail is connected with Google sign-in in its own row, so its SMTP preset lives only in the setup form. */}
                  {SMTP_PRESETS.filter((preset) => preset.id !== "gmail").map((preset) => (
                    <AddChannelItem
                      key={preset.id}
                      provider={preset.provider}
                      title={t(SMTP_PRESET_COPY_KEYS[preset.id].label)}
                      description={t(SMTP_PRESET_COPY_KEYS[preset.id].hint)}
                      action={
                        <Button
                          type="button"
                          variant="outline"
                          className={TOUCH_BUTTON}
                          onClick={() => {
                            setSmtpPreset(preset);
                            setSmtpNewSetup(true);
                            setDialogKey(newSmtpRouteKey());
                          }}
                        >
                          {t("emailOrg.common.setUp")}
                        </Button>
                      }
                    />
                  ))}
                  <AddChannelItem
                    provider={providerForSendRoute(key)}
                    title={t(routeTitleKeyFor(key))}
                    description={t(routeDescriptionKeyFor(key))}
                    action={
                      <Button
                        type="button"
                        variant="outline"
                        className={TOUCH_BUTTON}
                        onClick={() => {
                          setSmtpPreset(null);
                          setSmtpNewSetup(true);
                          setDialogKey(newSmtpRouteKey());
                        }}
                      >
                        {t("emailOrg.common.setUp")}
                      </Button>
                    }
                  />
                </Fragment>
              ) : (
                <AddChannelItem
                  key={key}
                  provider={providerForSendRoute(key)}
                  title={t(routeTitleKeyFor(key))}
                  description={t(routeDescriptionKeyFor(key))}
                  action={
                    key === "gmail_send" ? (
                      // Gmail uses OAuth, so Connect goes straight to the grant with no setup dialog.
                      <Button variant="outline" className={TOUCH_BUTTON} nativeButton={false} render={<a href={GMAIL_SEND_CONNECT_HREF} />}>
                        {t("emailOrg.common.connect")}
                      </Button>
                    ) : (
                      <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => setDialogKey(key)}>
                        {t("emailOrg.common.setUp")}
                      </Button>
                    )
                  }
                />
              ),
            )}
          </AddChannelBlock>
        ) : null}
      </div>

      {dialogKey ? (
        <RouteSetupDialog
          key={isSmtpRouteKey(dialogKey) ? `${dialogKey}:${smtpNewSetup ? "new" : "edit"}:${smtpPreset?.id ?? "custom"}` : dialogKey}
          open
          onOpenChange={(open) => {
            if (!open) {
              setDialogKey(null);
              setSmtpPreset(null);
            }
          }}
          routeKey={dialogKey}
          view={view}
          route={findRoute(view.routes, dialogKey)}
          readOnly={readOnly}
          onActivate={() => {
            requestActivate(dialogKey);
            setDialogKey(null);
            setSmtpPreset(null);
          }}
          smtpPreset={isSmtpRouteKey(dialogKey) ? smtpPreset : null}
          newSetup={isSmtpRouteKey(dialogKey) && smtpNewSetup}
        />
      ) : null}

      <PauseRouteDialog
        open={pauseKey !== null}
        onOpenChange={(open) => {
          if (!open) setPauseKey(null);
        }}
        title={pauseKey ? t("emailOrg.pause.title", { route: titleFor(pauseKey, view, t) }) : ""}
        onConfirm={async (reason) => {
          if (!pauseKey) return;
          setSwitchPending(pauseKey);
          const result = await run(() => Calls.pauseRoute(pauseKey, reason), { silent: true, quiet: true });
          setSwitchPending(null);
          setNotice(
            result.ok
              ? { tone: "success", text: t("emailOrg.pause.paused") }
              : { tone: "error", text: result.message ?? t("emailOrg.route.failed") },
          );
        }}
      />

      <ConfirmDialog
        open={replaceKey !== null}
        onOpenChange={(open) => {
          if (!open) setReplaceKey(null);
        }}
        title={t("emailOrg.sending.replace.title")}
        description={
          replaceKey
            ? t("emailOrg.sending.replace.description", {
                current: titleFor(activeKey, view, t),
                next: titleFor(replaceKey, view, t),
              })
            : undefined
        }
        confirmLabel={t("emailOrg.sending.replace.confirm")}
        cancelLabel={t("emailOrg.common.cancel")}
        pending={replaceKey !== null && switchPending === replaceKey}
        onConfirm={async () => {
          if (replaceKey) await activate(replaceKey, true);
          setReplaceKey(null);
        }}
      />

      <GmailSendDisconnectConfirm
        open={disconnectKey === "gmail_send"}
        onOpenChange={(open) => {
          if (!open) setDisconnectKey(null);
        }}
        pending={disconnecting}
        accountEmail={findRoute(view.routes, "gmail_send")?.outboundIdentityEmail ?? ""}
        onConfirm={() => disconnect("gmail_send")}
      />

      <ConfirmDialog
        open={disconnectCopy !== null}
        onOpenChange={(open) => {
          if (!open) setDisconnectKey(null);
        }}
        title={disconnectCopy ? t(disconnectCopy.titleKey) : ""}
        description={disconnectCopy ? t(disconnectCopy.descriptionKey) : undefined}
        confirmLabel={disconnectCopy ? t(disconnectCopy.confirmKey) : t("emailOrg.common.disconnect")}
        cancelLabel={t("emailOrg.common.cancel")}
        confirmVariant="destructive"
        pending={disconnecting}
        onConfirm={() => {
          if (disconnectKey && disconnectKey !== "gmail_send") return disconnect(disconnectKey);
        }}
      />
      {loader}
    </EmailSectionCard>
  );
}
