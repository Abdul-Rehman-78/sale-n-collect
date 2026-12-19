"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { getCompanyDefaultCc } from "@/actions/document-email";
import { DocumentCcField, invalidCcEntries } from "@/components/email/document-cc-field";
import { sendRecurringRunInvoice } from "@/actions/collections-recurring";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { WhatsAppGlyph, type RecurringRunLike, type SendChannel } from "@/components/collections/recurring/recurring-invoice-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { effectiveInvoiceBreakdown } from "@/lib/collections/recurring/schedule";
import type { RecurringPlanRow } from "@/lib/collections/recurring/types";
import { isValidEmail } from "@/lib/document-email/recipients";
import { DocumentToField, isToValueValid, splitToEntries } from "@/components/email/document-to-field";
import { pkr } from "@/lib/format";
import { isValidPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export type RecurringSendAllItem = {
  row: RecurringPlanRow;
  /** The generated run whose invoice goes out. */
  run: RecurringRunLike;
};

/** Channels the customer has a usable contact for on file. A channel with no contact cannot be sent. */
export function recurringSendChannelsOnFile(
  row: Pick<RecurringPlanRow, "customerEmail" | "customerPhone">,
): Record<SendChannel, boolean> {
  return { email: isValidEmail(row.customerEmail), whatsapp: isValidPhone(row.customerPhone) };
}

type ChannelDraft = { include: boolean; recipient: string; /** The client's saved emails when there are several. */ options?: string[] };
type ItemDraft = Record<SendChannel, ChannelDraft>;

const CHANNEL_LABEL: Record<SendChannel, string> = { email: "Email", whatsapp: "WhatsApp" };

function draftFor(item: RecurringSendAllItem): ItemDraft {
  const onFile = recurringSendChannelsOnFile(item.row);
  return {
    email: {
      include: onFile.email,
      recipient: (item.row.customerEmails?.length ?? 0) > 1 ? item.row.customerEmails!.join(", ") : item.row.customerEmail,
      options: (item.row.customerEmails?.length ?? 0) > 1 ? item.row.customerEmails : undefined,
    },
    whatsapp: { include: onFile.whatsapp, recipient: item.row.customerPhone },
  };
}

function isValidRecipient(channel: SendChannel, value: string): boolean {
  const trimmed = value.trim();
  return channel === "email" ? (trimmed.includes(",") || trimmed.includes(";") ? isToValueValid(trimmed) : isValidEmail(trimmed)) : isValidPhone(trimmed);
}

/**
 * Confirms the recipients and the invoice PDF for one or more generated invoices, then sends each invoice
 * on every channel that is ticked. The invoice PDF goes out with both channels.
 */
export function RecurringSendAllDialog({
  items,
  onClose,
  onSent,
}: {
  items: RecurringSendAllItem[] | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, ItemDraft>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  // One CC list for every email in this batch, pre-filled with the company default. If the default
  // cannot be read, CC stays unset and the server adds it.
  const [cc, setCc] = useState<string[]>([]);
  const [defaultCc, setDefaultCc] = useState<string[]>([]);
  const [ccLoaded, setCcLoaded] = useState(false);

  useEffect(() => {
    if (!items) return;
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
  }, [items]);

  useEffect(() => {
    // Clearing the active id on close means a reopen always changes it, so the first invoice shows again.
    if (!items) {
      setActiveId(null);
      return;
    }
    setDrafts(Object.fromEntries(items.map((item) => [item.run.id, draftFor(item)])));
    setActiveId(items[0]?.run.id ?? null);
  }, [items]);

  const active = items?.find((item) => item.run.id === activeId) ?? null;
  const activeDraft = active ? drafts[active.run.id] : undefined;

  /** Every (invoice, channel) send that is ticked and has a valid recipient. */
  const steps = useMemo(() => {
    const out: Array<{ runId: string; channel: SendChannel; recipient: string }> = [];
    for (const item of items ?? []) {
      const draft = drafts[item.run.id];
      if (!draft) continue;
      for (const channel of ["email", "whatsapp"] as const) {
        const entry = draft[channel];
        if (entry.include && isValidRecipient(channel, entry.recipient)) {
          out.push({ runId: item.run.id, channel, recipient: channel === "email" ? splitToEntries(entry.recipient).join(", ") : entry.recipient.trim() });
        }
      }
    }
    return out;
  }, [items, drafts]);

  function updateChannel(runId: string, channel: SendChannel, patch: Partial<ChannelDraft>) {
    setDrafts((prev) => {
      const current = prev[runId];
      if (!current) return prev;
      return { ...prev, [runId]: { ...current, [channel]: { ...current[channel], ...patch } } };
    });
  }

  async function handleSend() {
    if (sending || steps.length === 0) return;
    const badCc = invalidCcEntries(cc);
    if (badCc.length > 0) {
      toast.error(`Fix this CC address: ${badCc.slice(0, 3).join(", ")}`);
      return;
    }
    setSending(true);
    let sent = 0;
    const failures: string[] = [];
    try {
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        setProgress({ done: i, total: steps.length });
        try {
          const res = await sendRecurringRunInvoice({
            runId: step.runId,
            channel: step.channel,
            recipientOverride: step.recipient,
            ...(step.channel === "email" && ccLoaded ? { cc } : {}),
          });
          if (res.ok) {
            sent += 1;
            // A channel that went out is unticked, so a retry only sends what is still left.
            updateChannel(step.runId, step.channel, { include: false });
          } else {
            failures.push(res.message || `${CHANNEL_LABEL[step.channel]} send failed.`);
          }
        } catch (error) {
          failures.push(error instanceof Error ? error.message : `${CHANNEL_LABEL[step.channel]} send failed.`);
        }
      }
    } finally {
      setSending(false);
      setProgress(null);
    }

    if (sent > 0) onSent();
    if (failures.length === 0) {
      toast.success(sent === 1 ? "Invoice sent." : `${sent} messages sent.`);
      onClose();
    } else {
      toast.error(`${failures.length} of ${steps.length} sends failed. ${failures[0]}`);
    }
  }

  const count = steps.length;
  const countLabel = `${count} message${count === 1 ? "" : "s"}`;

  return (
    <Dialog
      open={Boolean(items)}
      onOpenChange={(next) => {
        if (!next && !sending) onClose();
      }}
    >
      <DialogContent
        dir="ltr"
        lang="en"
        className={cn(
          "flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(40rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <DialogHeader className="px-6 pb-2 pt-6 pe-14">
          <DialogTitle className="text-xl font-semibold tracking-tight">
            {items && items.length > 1 ? `Send ${items.length} invoices` : "Send invoice"}
          </DialogTitle>
        </DialogHeader>

        <div className="scrollbar-hide min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
          {items && items.length > 1 ? (
            <div role="tablist" aria-label="Invoices to send" className="scrollbar-hide flex gap-2 overflow-x-auto pb-1">
              {items.map((item) => {
                const selected = item.run.id === activeId;
                return (
                  <button
                    key={item.run.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveId(item.run.id)}
                    className={cn(
                      "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                      selected
                        ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-white"
                        : "border-border bg-card hover:bg-[var(--color-field)]",
                    )}
                  >
                    {item.run.documentNo || item.row.partyName}
                  </button>
                );
              })}
            </div>
          ) : null}

          {active && activeDraft ? (
            <>
              <div className="flex items-center gap-3">
                <PartyAvatar name={active.row.partyName} phone={active.row.customerPhone} className="size-11" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{active.row.partyName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {active.run.documentNo || "Invoice"} · {pkr(effectiveInvoiceBreakdown(active.row, active.run).total)}
                  </p>
                </div>
              </div>

              <section aria-label="Recipients" className="space-y-2.5">
                <ChannelField
                  channel="email"
                  draft={activeDraft.email}
                  disabled={sending}
                  onChange={(patch) => updateChannel(active.run.id, "email", patch)}
                />
                <ChannelField
                  channel="whatsapp"
                  draft={activeDraft.whatsapp}
                  disabled={sending}
                  onChange={(patch) => updateChannel(active.run.id, "whatsapp", patch)}
                />
              </section>
              {ccLoaded && steps.some((step) => step.channel === "email") ? (
                <DocumentCcField id="recurring-send-all-cc" value={cc} defaultValue={defaultCc} onChange={setCc} disabled={sending} />
              ) : null}
            </>
          ) : null}
        </div>

        <DialogFooter className="mx-0 mb-0 flex-row items-center justify-between gap-3 rounded-none border-t border-border bg-card px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 [&_button]:min-h-11 [&_button]:rounded-[14px] [&_button]:px-5 [&_button]:text-sm [&_button]:font-semibold">
          <p className="text-xs text-muted-foreground">{countLabel} ready</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose} disabled={sending}>
              Cancel
            </Button>
            <Button
              onClick={handleSend}
              disabled={sending || count === 0}
              className="bg-[var(--color-forest)] text-white hover:bg-[var(--color-forest)]/90"
            >
              {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
              {sending && progress ? `Sending ${progress.done + 1} of ${progress.total}…` : `Send ${countLabel}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChannelField({
  channel,
  draft,
  disabled,
  onChange,
}: {
  channel: SendChannel;
  draft: ChannelDraft;
  disabled: boolean;
  onChange: (patch: Partial<ChannelDraft>) => void;
}) {
  const isEmail = channel === "email";
  const label = CHANNEL_LABEL[channel];
  const trimmed = draft.recipient.trim();
  const valid = isValidRecipient(channel, trimmed);
  const hasValue = trimmed.length > 0;
  return (
    <div className="rounded-2xl border border-border p-3.5">
      <div className="flex items-center gap-2.5">
        <Checkbox
          checked={draft.include}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ include: Boolean(checked) })}
          aria-label={`Send by ${label}`}
        />
        {isEmail ? (
          <Mail className="size-4 text-muted-foreground" aria-hidden />
        ) : (
          <WhatsAppGlyph className="size-4 text-muted-foreground" />
        )}
        <span className="text-sm font-semibold">{label}</span>
      </div>
      {isEmail && draft.options ? (
        <DocumentToField id="recurring-send-all-email" className="mt-2.5" options={draft.options} value={draft.recipient} onChange={(recipient) => onChange({ recipient })} disabled={disabled} />
      ) : (
        <Input
          type={isEmail ? "email" : "tel"}
          inputMode={isEmail ? "email" : "tel"}
          value={draft.recipient}
          disabled={disabled}
          onChange={(e) => onChange({ recipient: e.target.value })}
          placeholder={isEmail ? "accounts@company.pk" : "03xx xxxxxxx"}
          aria-label={`${label} recipient`}
          aria-invalid={hasValue && !valid}
          className="mt-2.5 h-11 rounded-xl"
        />
      )}
      {hasValue && !valid ? (
        <p role="alert" className="mt-1.5 text-xs text-destructive">
          {isEmail ? "Enter a valid email address." : "Enter a valid mobile number."}
        </p>
      ) : !hasValue ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          No {label.toLowerCase()} on file. Type one to send.
        </p>
      ) : null}
    </div>
  );
}
