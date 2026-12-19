"use client";

import { useEffect, useState } from "react";
import { Loader2, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { getCompanyDefaultCc } from "@/actions/document-email";
import { DocumentCcField, invalidCcEntries } from "@/components/email/document-cc-field";
import { loadRecurringWhatsAppTemplateSummary, sendRecurringRunInvoice } from "@/actions/collections-recurring";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { WhatsAppGlyph, type RecurringRunLike, type SendChannel } from "@/components/collections/recurring/recurring-invoice-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isValidEmail } from "@/lib/document-email/recipients";
import { DocumentToField, isToValueValid, splitToEntries } from "@/components/email/document-to-field";
import { isValidPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { NotOnWhatsAppNotice } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { useNotOnWhatsApp } from "@/components/whatsapp/use-not-on-whatsapp";

export type RecurringSendTarget = {
  run: RecurringRunLike;
  channel: SendChannel;
  partyName: string;
  email: string;
  /** The client's saved emails; with two or more the To row becomes a tick list. */
  emails?: string[];
  phone: string;
};

const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card";

/** Confirms the recipient, then sends one generated recurring invoice by email or WhatsApp. */
export function RecurringSendDialog({
  target,
  onClose,
  onSent,
}: {
  target: RecurringSendTarget | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const [recipient, setRecipient] = useState("");
  const [pending, setPending] = useState(false);
  const [templateLabel, setTemplateLabel] = useState("");
  // Pre-filled with the company default CC. If it cannot be read, CC stays unset and the server adds the default.
  const [cc, setCc] = useState<string[]>([]);
  const [defaultCc, setDefaultCc] = useState<string[]>([]);
  const [ccLoaded, setCcLoaded] = useState(false);

  useEffect(() => {
    if (target?.channel !== "email") return;
    let alive = true;
    setCcLoaded(false);
    setCc([]);
    setDefaultCc([]);
    getCompanyDefaultCc()
      .then((defaults) => {
        if (!alive) return;
        setDefaultCc(defaults);
        setCc(defaults);
        setCcLoaded(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [target]);

  useEffect(() => {
    if (target?.channel !== "whatsapp") {
      setTemplateLabel("");
      return;
    }
    let alive = true;
    loadRecurringWhatsAppTemplateSummary()
      .then((res) => {
        if (alive) setTemplateLabel(`${res.label} (${res.metaTemplateName})`);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const emails = target.emails ?? [];
    setRecipient(target.channel === "email" ? (emails.length > 1 ? emails.join(", ") : target.email) : target.phone);
  }, [target]);

  const isEmail = target?.channel === "email";
  const emailOptions = target?.emails && target.emails.length > 1 ? target.emails : [];
  const multiEmail = isEmail && emailOptions.length > 0;
  const trimmed = multiEmail ? splitToEntries(recipient).join(", ") : recipient.trim();
  const emailValid = multiEmail ? isToValueValid(recipient) : isValidEmail(trimmed);
  const valid = isEmail ? emailValid && invalidCcEntries(cc).length === 0 : isValidPhone(trimmed);
  const validRecipient = isEmail ? emailValid : isValidPhone(trimmed);
  const notOnWhatsApp = useNotOnWhatsApp(!isEmail)(trimmed);

  async function handleSend() {
    if (!target || !valid || pending) return;
    setPending(true);
    try {
      const res = await sendRecurringRunInvoice({
        runId: target.run.id,
        channel: target.channel,
        recipientOverride: trimmed,
        ...(isEmail && ccLoaded ? { cc } : {}),
      });
      if (res.ok) {
        toast.success(res.message || (isEmail ? "Email sent." : "WhatsApp message sent."));
        onSent();
        onClose();
      } else {
        toast.error(res.message || "Could not send the invoice.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the invoice.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={Boolean(target)} onOpenChange={(next) => { if (!next && !pending) onClose(); }}>
      <DialogContent
        dir="ltr"
        lang="en"
        className={cn(
          "flex flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(30rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <DialogHeader className="flex flex-row items-center gap-3.5 px-6 pb-1 pt-6 pe-14">
          {target ? <PartyAvatar name={target.partyName} phone={target.phone} className="size-12" /> : null}
          <div className="min-w-0 space-y-1">
            <DialogTitle className="text-xl font-semibold tracking-tight">
              {isEmail ? "Send invoice by email" : "Send invoice on WhatsApp"}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {target ? `${target.run.documentNo || "Invoice"} · ${target.partyName}` : ""}
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="px-6 pb-2 pt-4">
          <label htmlFor="recurring-send-recipient" className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold">
            {isEmail ? <Mail className="size-4 text-muted-foreground" aria-hidden /> : <WhatsAppGlyph className="size-4 text-muted-foreground" />}
            {isEmail ? "Send to email" : "WhatsApp number"}
          </label>
          {multiEmail ? (
            <DocumentToField id="recurring-send-recipient" options={emailOptions} value={recipient} onChange={setRecipient} disabled={pending} />
          ) : (
            <Input
              id="recurring-send-recipient"
              type={isEmail ? "email" : "tel"}
              inputMode={isEmail ? "email" : "tel"}
              disabled={pending}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={isEmail ? "accounts@company.pk" : "03xx xxxxxxx"}
              aria-invalid={Boolean(trimmed) && !validRecipient}
              onKeyDown={(e) => {
                if (e.key === "Enter" && valid && !pending) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              className={FIELD}
            />
          )}
          {!isEmail && notOnWhatsApp ? <NotOnWhatsAppNotice className="mt-2" /> : null}
          {trimmed && !validRecipient ? (
            <span role="alert" className="mt-1.5 block text-xs text-destructive">
              {isEmail ? "Enter a valid email address." : "Enter a valid mobile number."}
            </span>
          ) : (
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">
              The invoice PDF is attached automatically.
              {templateLabel ? ` Template: ${templateLabel}.` : ""}
            </p>
          )}
          {isEmail && ccLoaded ? <DocumentCcField id="recurring-send-cc" className="mt-3" value={cc} defaultValue={defaultCc} onChange={setCc} disabled={pending} /> : null}
        </div>

        <DialogFooter className="mx-0 mb-0 flex-row items-center justify-end gap-3 rounded-none border-t border-border bg-card px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 [&_button]:min-h-11 [&_button]:rounded-[14px] [&_button]:px-5 [&_button]:text-sm [&_button]:font-semibold">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            onClick={handleSend}
            disabled={!valid || pending}
            className="bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest)]/90"
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
            {pending ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
