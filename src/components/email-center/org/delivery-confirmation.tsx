"use client";

import { useRef } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { codeAutoSubmitDecision, type DeliveryBlockMode } from "./delivery-flow";
import { LINK_BUTTON, WrongInboxPanel } from "./wrong-inbox-panel";
import { InlineNotice, TOUCH_BUTTON, useTr } from "./org-primitives";

export type DeliveryFeedback = { tone: "error" | "success" | "info"; text: string };

type Props = {
  readOnly: boolean;
  mode: DeliveryBlockMode;
  /** Resend send only: the code submits itself at six digits. Other routes show Confirm code. */
  autoSubmit: boolean;
  /** False for custom mailbox sends, which hide "Wrong inbox?". */
  changeAllowed: boolean;
  savedInbox: string;
  inbox: string;
  inboxError: string | null;
  onInboxChange: (value: string) => void;
  onRequestInboxChange: () => void;
  onKeepCurrentInbox: () => void;
  code: string;
  onCodeChange: (value: string) => void;
  /** Confirms a code. Resolves when the request ends, so the auto-submit can wait for it. */
  onConfirmCode: (value: string) => Promise<void>;
  /** Sends a code to the inbox in the field (change and enter modes) or to the saved inbox (check mode). */
  onSendCode: () => Promise<void>;
  /** Seconds left before a new code may be sent (0 when sendable). */
  cooldown: number;
  feedback: DeliveryFeedback | null;
  /** Platform routes: the code field only, with no instruction copy and no inbox panel in check mode. */
  compact?: boolean;
  /** True while a code is being sent: the send button shows a spinner and stays disabled. */
  sending?: boolean;
  /** Enter mode: the inbox is the From email, so the code goes there and the field is not shown. */
  inboxFromSender?: boolean;
  /** Enter mode: shows a Back action that lets the user edit the From email. */
  onBack?: () => void;
};

/**
 * Six-digit delivery confirmation card, shared by Resend, SMTP, Outlook and Gmail send.
 * One card holds the inbox, the code boxes and the send or resend actions, so the
 * proof-of-inbox step reads as one flow. The copy and controls follow the delivery
 * mode (see deliveryBlockMode).
 */
export function DeliveryConfirmation(props: Props) {
  const { readOnly, mode, autoSubmit, code, cooldown, feedback, compact = false, sending = false } = props;
  const t = useTr();
  // Last code sent through auto-submit. A wrong code is not resent until its digits change.
  const lastSubmittedRef = useRef("");
  const inFlightRef = useRef(false);

  const codeEntry = mode === "check";
  const sendButton = mode === "enterInbox" || mode === "change";

  async function handleCodeChange(raw: string) {
    const next = raw.replace(/\D/g, "").slice(0, 6);
    props.onCodeChange(next);
    if (next.length < 6) {
      lastSubmittedRef.current = "";
      return;
    }
    const submit = codeAutoSubmitDecision({
      autoSubmit,
      mode,
      busy: inFlightRef.current || readOnly,
      code: next,
      lastSubmitted: lastSubmittedRef.current,
    });
    if (!submit) return;
    lastSubmittedRef.current = next;
    inFlightRef.current = true;
    try {
      await props.onConfirmCode(next);
    } finally {
      inFlightRef.current = false;
    }
  }

  return (
    <section
      className="min-w-0 space-y-3 rounded-2xl border border-border p-3 md:p-4"
      aria-label={t("emailOrg.delivery.title")}
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h3 className="min-w-0 text-sm font-semibold break-words">{t("emailOrg.diagnostics.stage.deliveryConfirmation")}</h3>
        {mode === "check" && props.changeAllowed && !readOnly ? (
          <Button type="button" variant="ghost" className={cn(LINK_BUTTON, "shrink-0")} onClick={props.onRequestInboxChange}>
            {t("emailOrg.delivery.change")}
          </Button>
        ) : null}
      </div>

      {compact && mode === "check" ? null : (
        <WrongInboxPanel
          inboxFromSender={props.inboxFromSender}
          readOnly={readOnly}
          mode={mode}
          inbox={props.inbox}
          inboxError={props.inboxError}
          onInboxChange={props.onInboxChange}
          onKeepCurrent={props.onKeepCurrentInbox}
        />
      )}

      {feedback ? <InlineNotice tone={feedback.tone}>{feedback.text}</InlineNotice> : null}

      {codeEntry ? (
        <div className="flex flex-col gap-3">
          {/* Six boxes show the digits. The input above them takes the typing and the paste. */}
          <div className="relative">
            <Input
              aria-label={t("emailOrg.delivery.code")}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              disabled={readOnly}
              onChange={(e) => void handleCodeChange(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-text opacity-0"
            />
            <div aria-hidden="true" className="grid grid-cols-6 gap-2">
              {Array.from({ length: 6 }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    "flex h-12 items-center justify-center rounded-xl bg-[var(--color-field)] text-lg font-medium md:h-11",
                    !readOnly && index === code.length && "ring-2 ring-[var(--color-ink-solid)]/25",
                  )}
                >
                  {code.charAt(index)}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {autoSubmit ? null : (
              <Button type="button" className={TOUCH_BUTTON} disabled={readOnly || !code} onClick={() => void props.onConfirmCode(code)}>
                {t("emailOrg.delivery.confirm")}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className={cn(TOUCH_BUTTON, "text-muted-foreground")}
              disabled={readOnly || cooldown > 0 || sending}
              aria-busy={sending || undefined}
              onClick={() => void props.onSendCode()}
            >
              {sending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
              {cooldown > 0 ? t("emailOrg.delivery.resendIn", { seconds: cooldown }) : t("emailOrg.delivery.resend")}
            </Button>
          </div>
        </div>
      ) : null}

      {sendButton && !readOnly ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            className={TOUCH_BUTTON}
            disabled={cooldown > 0 || sending}
            aria-busy={sending || undefined}
            onClick={() => void props.onSendCode()}
          >
            {sending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {cooldown > 0 ? t("emailOrg.delivery.resendIn", { seconds: cooldown }) : t("emailOrg.delivery.sendCode")}
          </Button>
          {props.onBack && mode === "enterInbox" ? (
            <Button type="button" variant="ghost" className={cn(TOUCH_BUTTON, "text-muted-foreground")} onClick={props.onBack}>
              {t("emailOrg.delivery.back")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
