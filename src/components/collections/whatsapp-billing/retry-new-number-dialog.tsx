"use client";

import { useState } from "react";
import { CircleAlert, Send } from "lucide-react";
import { toast } from "sonner";
import { retryWhatsAppBillingMessageToNumber } from "@/actions/whatsapp-billing";
import { Input } from "@/components/ui/input";
import { billingPhone, billingRetryPhone, RETRY_PHONE_INVALID_MESSAGE } from "@/lib/collections/whatsapp-billing/phone";
import type { BillingLogRow } from "@/lib/collections/whatsapp-billing/types";
import { cn } from "@/lib/utils";
import { BillingButton, BillingDrawer, BillingField, CONTROL, errorText, phoneLabel } from "./billing-ui";

type SaveChoice = "update" | "once";

const SAVED_TOAST: Record<string, string> = {
  client: "Sent. Client contact details updated.",
  receivable: "Sent. Invoice contact updated.",
  parent: "Sent. Parent WhatsApp number updated.",
};

function Choice({ checked, onSelect, title, detail, disabled }: { checked: boolean; onSelect: () => void; title: string; detail: string; disabled: boolean }) {
  return <label className={cn(
    "flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
    checked ? "border-[var(--color-forest)] bg-[var(--color-field)]" : "border-[var(--color-border-subtle)] hover:bg-[var(--color-field)]/60",
    disabled && "cursor-not-allowed opacity-60",
  )}>
    <input type="radio" name="save-choice" checked={checked} disabled={disabled} onChange={onSelect} className="mt-0.5 size-4 shrink-0 accent-[var(--color-forest)]" />
    <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{detail}</span></span>
  </label>;
}

/**
 * Resend a failed message to a different number, usually because the saved one is not on WhatsApp. After the
 * user types a new number they choose whether it also becomes the client's saved contact or is used once.
 */
export function RetryNewNumberDialog({ row, onClose, onDone }: { row: BillingLogRow; onClose: () => void; onDone: () => void | Promise<void> }) {
  const [phone, setPhone] = useState("");
  const [choice, setChoice] = useState<SaveChoice>("update");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const parsed = billingRetryPhone(phone);
  const previous = billingPhone(row.phone);
  const same = parsed.ok && previous.ok && parsed.e164 === previous.e164;
  const invalid = touched && Boolean(phone.trim()) && !parsed.ok;
  const toParent = Boolean(row.parentId);
  const unreachable = row.status === "unreachable";

  async function send() {
    setTouched(true);
    if (!parsed.ok) { setError(RETRY_PHONE_INVALID_MESSAGE); return; }
    setSending(true); setError("");
    try {
      const result = await retryWhatsAppBillingMessageToNumber({ messageId: row.id, phone, saveToContact: choice === "update" && !same });
      if (result.status !== "sent") { setError(result.error || "The message could not be sent. The saved number was not changed."); return; }
      if (result.saveNote) toast.warning(`Sent to ${phoneLabel(parsed.e164)}. ${result.saveNote}`);
      else toast.success(SAVED_TOAST[result.saved ?? ""] ?? `Sent to ${phoneLabel(parsed.e164)}.`);
      await onDone();
    } catch (err) { setError(errorText(err)); } finally { setSending(false); }
  }

  return <BillingDrawer open center busy={sending} onClose={onClose} title="Send to a different number" description={`${row.partyName} · ${row.invoiceNo}`}
    footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <BillingButton disabled={sending} onClick={onClose}>Cancel</BillingButton>
      <BillingButton primary disabled={sending || !phone.trim()} onClick={() => void send()}><Send className="size-4" aria-hidden />{sending ? "Sending…" : "Send message"}</BillingButton>
    </div>}>
    <form onSubmit={(event) => { event.preventDefault(); void send(); }} className="space-y-5">
      <div className={cn("flex items-start gap-2.5 rounded-2xl px-3.5 py-3", unreachable ? "bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]" : "bg-destructive/10 text-destructive")}>
        <CircleAlert className="mt-px size-[18px] shrink-0" aria-hidden />
        <p className="text-[13px] leading-snug"><span className="font-semibold tabular-nums">{phoneLabel(row.phone)}</span>{unreachable ? " is not on WhatsApp." : " could not be reached."} {toParent ? "This message went to the parent's number." : "Enter the number the customer actually uses."}</p>
      </div>

      <BillingField label="New WhatsApp number" htmlFor="retry-new-phone" hint={invalid ? undefined : "Pakistan numbers as 0300 1234567. For other countries start with + and the country code."}>
        <Input id="retry-new-phone" autoFocus aria-label="New WhatsApp number" aria-invalid={invalid || Boolean(error)} aria-describedby={invalid || error ? "retry-new-phone-error" : undefined}
          inputMode="tel" autoComplete="tel" placeholder="0300 1234567 or +971 50 123 4567" value={phone} disabled={sending}
          onChange={(event) => { setPhone(event.target.value); setError(""); }} onBlur={() => { setTouched(true); if (parsed.ok) setPhone(phoneLabel(parsed.e164)); }} className={CONTROL} />
        {invalid ? <p id="retry-new-phone-error" role="alert" className="text-xs text-destructive">{RETRY_PHONE_INVALID_MESSAGE}</p> : null}
        {parsed.ok && !same ? <p role="status" className="text-xs font-medium text-[var(--color-forest)] dark:text-primary">Will send to {phoneLabel(parsed.e164)}</p> : null}
        {same ? <p role="status" className="text-xs text-muted-foreground">This is the number that failed. The message will just be tried again.</p> : null}
      </BillingField>

      {parsed.ok && !same ? <fieldset className="space-y-2.5" disabled={sending}>
        <legend className="mb-2 text-xs font-medium text-muted-foreground">Update the saved contact?</legend>
        <Choice disabled={sending} checked={choice === "update"} onSelect={() => setChoice("update")}
          title={toParent ? "Update the parent's number" : "Yes, update contact details"}
          detail={toParent ? "Saves it as the parent's official WhatsApp number, used for every linked invoice. Saved once the message is sent." : "Saves it on the client and their open invoices, so future reminders go to it. Saved once the message is sent."} />
        <Choice disabled={sending} checked={choice === "once"} onSelect={() => setChoice("once")}
          title="No, use it for this message only" detail={`Sends once. The saved number stays ${phoneLabel(row.phone)}.`} />
      </fieldset> : null}

      {error ? <p role="alert" id="retry-new-phone-error" className="text-sm text-destructive">{error}</p> : null}
      <button type="submit" hidden disabled={sending}>Send message</button>
    </form>
  </BillingDrawer>;
}
