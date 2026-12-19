"use client";

import { useState } from "react";
import { ChevronDown, Zap } from "lucide-react";

import { removeSendWebhookSecretAction, saveSendWebhookSecretAction } from "@/actions/email-center/org";
import { EmailStatusBadge } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";

import { CopyField, InlineNotice, SecretField, TOUCH_BUTTON, useEmailAction, useTr, type SecretMode } from "./org-primitives";
import { RulesStep } from "./rules-ui";
import { findRoute, outreachEventsModel, resendSendWebhookUrl, type OrgEmailView } from "./view-model";

/**
 * Outreach delivery events (Resend Sending webhook). Shown when Resend sending is
 * ready or a secret is stored, so the secret can still be removed. Separate from the
 * Receiving webhook used for inbound mail.
 */
export function OutreachEventsCard({ view, readOnly }: { view: OrgEmailView; readOnly: boolean }) {
  const t = useTr();
  const { run, loader } = useEmailAction();
  const configured = view.providers.resend?.hasSendWebhookSecret === true;
  const model = outreachEventsModel({
    resendSendReady: findRoute(view.routes, "resend_send")?.health === "ready",
    hasSecret: configured,
    readOnly,
  });
  const [mode, setMode] = useState<SecretMode>(configured ? "stored" : "replace");
  const [secret, setSecret] = useState("");
  const [removing, setRemoving] = useState(false);
  // Open by default while the secret is missing, since that needs action.
  const [open, setOpen] = useState(!configured);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  if (!model.visible) return null;

  async function save() {
    if (!secret.trim()) {
      setNotice({ tone: "error", text: t("emailOrg.webhook.secretRequired") });
      return;
    }
    const result = await run(() => saveSendWebhookSecretAction({ mode: "replace", secret: secret.trim() }), { silent: true });
    if (result.ok) {
      setSecret("");
      setMode("stored");
      setNotice({ tone: "success", text: t("emailOrg.webhook.saved") });
    } else {
      setNotice({ tone: "error", text: result.message ?? t("emailOrg.common.error") });
    }
  }

  return (
    <section id="email-outreach" className="min-w-0 rounded-[var(--radius-card)] bg-card p-2 md:p-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="email-outreach-body"
        onClick={() => setOpen((current) => !current)}
        className="flex w-full min-w-0 items-center gap-3 rounded-2xl p-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:px-4 md:py-3"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-violet-soft)] text-[var(--color-violet-deep)]">
          <Zap className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-[15px] font-semibold tracking-[-0.01em]">{t("emailOrg.webhook.title")}</span>
            <EmailStatusBadge
              tone={configured ? "ready" : "warning"}
              label={configured ? t("emailOrg.webhook.configured") : t("emailOrg.webhook.missing")}
            />
          </span>
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open ? (
        <div id="email-outreach-body" className="min-w-0 px-3 pt-2 pb-4 md:px-4">
          <RulesStep n={1} title={t("emailOrg.rules2.delivery.step1")}>
            <CopyField label={t("emailOrg.webhook.url")} value={resendSendWebhookUrl(view.origin, view.tenantId)} />
          </RulesStep>
          <RulesStep n={2} title={t("emailOrg.rules2.delivery.step2")}>
            <p className="text-[13px] leading-relaxed text-muted-foreground">{t("emailOrg.rules2.delivery.step2Body")}</p>
            <div className="flex flex-wrap gap-2">
              {["email.delivered", "email.bounced", "email.complained"].map((event) => (
                <code key={event} dir="ltr" className="rounded-lg bg-[var(--color-field)] px-2.5 py-1 text-xs">
                  {event}
                </code>
              ))}
            </div>
          </RulesStep>
          <RulesStep n={3} title={t("emailOrg.rules2.delivery.step3")} last>
            {model.editable ? (
              <div className="min-w-0 space-y-3">
                <SecretField
                  id="email-webhook-secret"
                  label={t("emailOrg.webhook.secret")}
                  mode={mode}
                  onModeChange={setMode}
                  value={secret}
                  onValueChange={setSecret}
                  placeholder={t("emailOrg.webhook.secret")}
                  storedLabel={t("emailOrg.common.usingStoredKey")}
                  onRemove={() => setRemoving(true)}
                  keepAvailable={configured}
                />
                <p className="text-xs break-words text-muted-foreground">{t("emailOrg.rules2.delivery.step3Hint")}</p>
                {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}
                {mode === "replace" ? (
                  <Button type="button" className={cn(TOUCH_BUTTON, "rounded-full")} onClick={save}>
                    {t("emailOrg.webhook.save")}
                  </Button>
                ) : null}
              </div>
            ) : model.reasonKey ? (
              <InlineNotice tone="info">{t(model.reasonKey)}</InlineNotice>
            ) : null}
          </RulesStep>
        </div>
      ) : null}

      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("emailOrg.webhook.removeTitle")}
        description={t("emailOrg.webhook.removeDescription")}
        confirmLabel={t("emailOrg.common.remove")}
        cancelLabel={t("emailOrg.common.cancel")}
        confirmVariant="destructive"
        onConfirm={async () => {
          const result = await run(() => removeSendWebhookSecretAction(), { silent: true });
          if (result.ok) {
            setMode("replace");
            setSecret("");
            setNotice({ tone: "success", text: t("emailOrg.webhook.removed") });
          } else {
            setNotice({ tone: "error", text: result.message ?? t("emailOrg.common.error") });
          }
          setRemoving(false);
        }}
      />
      {loader}
    </section>
  );
}
