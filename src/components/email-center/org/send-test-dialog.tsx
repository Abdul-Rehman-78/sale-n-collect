"use client";

import { useEffect, useId, useState } from "react";
import { Check, Loader2 } from "lucide-react";

import { EMAIL_DIALOG_CLOSE_BUTTON, EmailProviderTile } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import type { SendTestListResult, SendTestReason, SendTestRoute } from "@/actions/email-center/send-test";

import * as Calls from "./connection-calls";
import { FIELD_INPUT, FIELD_LABEL, InlineNotice, TOUCH_BUTTON, useTr, type Tr } from "./org-primitives";
import {
  canSubmitTest,
  defaultRouteKey,
  isSelectableRoute,
  reasonKey,
  readyRoutes,
  recipientError,
  routeLabelKey,
} from "./send-test-model";
import { presetForHost } from "@/lib/email-center/smtp-presets";

import { PROVIDER_BY_SEND_ROUTE } from "./view-model";

export type SendTestDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Superadmin surfaces name the company, or "platform". Company users leave it unset. */
  tenantId?: string;
  /** Address prefilled in the To field. */
  defaultTo?: string;
};

/**
 * Test Emails picker, shared by the company and superadmin surfaces. Lists the
 * ready send routes with their From address and sends through the one picked.
 * Full screen below md, centred from md.
 */
export function SendTestDialog({ open, onOpenChange, tenantId, defaultTo = "" }: SendTestDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-md:inset-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:overflow-y-auto max-md:rounded-none md:max-w-md"
        closeButtonClassName={EMAIL_DIALOG_CLOSE_BUTTON}
      >
        {open ? <SendTestForm tenantId={tenantId} defaultTo={defaultTo} onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type Notice = { tone: "error" | "success"; text: string };

/**
 * Route list loaded ahead of the dialog (on hover or focus of the Test button). The next
 * open uses it once, then every later open fetches fresh, so route changes are never stale.
 */
let prefetched: { tenantKey: string; load: Promise<SendTestListResult> } | null = null;

export function prefetchSendTestRoutes(tenantId?: string): void {
  const tenantKey = tenantId ?? "";
  if (prefetched?.tenantKey === tenantKey) return;
  const load = Calls.listSendTestRoutes(tenantId);
  load.catch(() => undefined); // a failed prefetch is reported when the dialog takes it
  prefetched = { tenantKey, load };
}

function takeSendTestRoutes(tenantId?: string): Promise<SendTestListResult> {
  const tenantKey = tenantId ?? "";
  if (prefetched && prefetched.tenantKey === tenantKey) {
    const { load } = prefetched;
    prefetched = null;
    return load;
  }
  return Calls.listSendTestRoutes(tenantId);
}

/** Mounted only while the dialog is open, so every open starts from fresh state. */
function SendTestForm({ tenantId, defaultTo, onClose }: { tenantId?: string; defaultTo: string; onClose: () => void }) {
  const t = useTr();
  const toId = useId();
  const errorId = useId();
  const [routes, setRoutes] = useState<SendTestRoute[] | null>(null);
  const [loadFailure, setLoadFailure] = useState<SendTestReason | null>(null);
  const [connectionKey, setConnectionKey] = useState("");
  const [to, setTo] = useState(defaultTo);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let current = true;
    takeSendTestRoutes(tenantId)
      .then((result) => {
        if (!current) return;
        if (result.ok) {
          setRoutes(result.routes);
          setConnectionKey(defaultRouteKey(result.routes));
        } else {
          setRoutes([]);
          setLoadFailure(result.reason);
        }
      })
      .catch(() => {
        if (!current) return;
        setRoutes([]);
        setLoadFailure("send_failed");
      });
    return () => {
      current = false;
    };
  }, [tenantId]);

  const list = routes ?? [];
  const ready = readyRoutes(list);
  const recipient = recipientError(to);
  const showError = touched && recipient !== null;
  const canSubmit = canSubmitTest({ routes: list, connectionKey, to, busy });

  async function send() {
    setTouched(true);
    if (!canSubmit) return;
    const address = to.trim().toLowerCase();
    setBusy(true);
    setNotice(null);
    try {
      const result = await Calls.sendTestVia({ tenantId, connectionKey, to: address });
      if (result.ok) {
        setNotice({
          tone: "success",
          text: t("emailOrg.testSend.sentFromTo", {
            from: result.from,
            to: result.to,
            route: routeName(t, result.connectionKey),
          }),
        });
      } else {
        const text = result.reason === "send_failed" && result.message ? result.message : t(reasonKey(result.reason));
        setNotice({ tone: "error", text });
      }
    } catch {
      setNotice({ tone: "error", text: t("emailOrg.common.error") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("emailOrg.testSend.title")}</DialogTitle>
        {/* Kept for screen readers only; the visible copy was removed. */}
        <DialogDescription className="sr-only">{t("emailOrg.testSend.pickDescription")}</DialogDescription>
      </DialogHeader>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">{t("emailOrg.testSend.routeGroup")}</p>
          {routes === null ? (
            <p className="text-sm text-muted-foreground">{t("emailOrg.testSend.loadingRoutes")}</p>
          ) : loadFailure ? (
            <InlineNotice tone="error">{t(reasonKey(loadFailure))}</InlineNotice>
          ) : ready.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("emailOrg.testSend.noRoutes")}</p>
          ) : (
            <div role="radiogroup" aria-label={t("emailOrg.testSend.routeGroup")} className="flex min-w-0 flex-col gap-2">
              {ready.map((route) => (
                <RouteOption
                  key={route.connectionKey}
                  route={route}
                  selected={route.connectionKey === connectionKey}
                  t={t}
                  onSelect={() => setConnectionKey(route.connectionKey)}
                />
              ))}
            </div>
          )}
        </div>

        <Field className="min-w-0 gap-1.5">
          <FieldLabel htmlFor={toId} className={FIELD_LABEL}>
            {t("emailOrg.testSend.to")}
          </FieldLabel>
          <Input
            id={toId}
            type="email"
            inputMode="email"
            autoComplete="off"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={showError}
            aria-describedby={showError ? errorId : undefined}
            className={FIELD_INPUT}
          />
          {showError ? (
            <p id={errorId} className="text-xs text-destructive">
              {t(recipient === "required" ? "emailOrg.common.required" : "emailOrg.common.invalidEmail")}
            </p>
          ) : null}
        </Field>

        <div aria-live="polite" className="min-w-0">
          {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}
        </div>
      </div>

      <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={onClose}>
          {t("emailOrg.common.cancel")}
        </Button>
        <Button type="button" className={TOUCH_BUTTON} disabled={!canSubmit} onClick={() => void send()}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {busy ? t("emailOrg.testSend.sending") : t("emailOrg.testSend.send")}
        </Button>
      </DialogFooter>
    </>
  );
}

function routeName(t: Tr, connectionKey: string): string {
  const key = routeLabelKey(connectionKey);
  return key ? t(key) : connectionKey;
}

function RouteOption({
  route,
  selected,
  t,
  onSelect,
}: {
  route: SendTestRoute;
  selected: boolean;
  t: Tr;
  onSelect: () => void;
}) {
  const selectable = isSelectableRoute(route);
  // A saved SMTP host that matches a provider preset names the mailbox provider and shows its logo.
  const preset = route.smtpHost ? presetForHost(route.smtpHost) : undefined;
  // Platform routes use their provider's logo, as the platform_ prefix is dropped.
  const providerKey = route.connectionKey.replace(/^platform_/, "") as keyof typeof PROVIDER_BY_SEND_ROUTE;
  const provider = preset?.provider ?? PROVIDER_BY_SEND_ROUTE[providerKey] ?? null;
  const name = preset ? t("emailOrg.testSend.mailboxName", { provider: preset.label }) : routeName(t, route.connectionKey);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={!selectable}
      onClick={onSelect}
      className={cn(
        "flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2 text-left transition-colors",
        selected ? "border-primary ring-1 ring-primary" : "border-border hover:border-muted-foreground",
        !selectable && "cursor-not-allowed opacity-60",
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        {provider ? <EmailProviderTile provider={provider} decorative /> : null}
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {route.from ? t("emailOrg.testSend.fromAddress", { address: route.from }) : t("emailOrg.testSend.fromMissing")}
          </span>
        </span>
      </span>
      <span
        aria-hidden
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full border",
          selected ? "border-primary bg-primary" : "border-border bg-card",
        )}
      >
        {selected ? <Check className="size-3 text-primary-foreground" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}
