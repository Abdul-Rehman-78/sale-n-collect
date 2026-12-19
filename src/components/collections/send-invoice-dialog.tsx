"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Layers, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import {
  ensureReceivableInvoices,
  getInvoiceEmailOptions,
  getSendChannelAvailability,
  listPartyPendingInvoices,
  sendCollectionInvoice,
  type PartyPendingInvoice,
} from "@/actions/collections-invoices";
import { getCompanyDefaultCc } from "@/actions/document-email";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { WhatsAppGlyph } from "@/components/collections/recurring/recurring-invoice-actions";
import { SendChannelSwitch } from "@/components/document-send/channel-switch";
import { InvoiceStructureSection, DEFAULT_STRUCTURE, useInvoiceStructures } from "@/components/document-send/invoice-structure-picker";
import { EmailRecipientFields, WhatsAppRecipientField } from "@/components/document-send/recipient-fields";
import {
  channelsOf,
  initialChannelMode,
  sendActionLabel,
  type ChannelAvailability,
  type SendChannelMode,
} from "@/components/document-send/send-channel";
import { invalidCcEntries } from "@/components/email/document-cc-field";
import { isToValueValid, splitToEntries } from "@/components/email/document-to-field";
import { AttachmentFileIcon } from "@/components/whatsapp/inbox/attachment-preview-utils";
import { useNotOnWhatsApp } from "@/components/whatsapp/use-not-on-whatsapp";
import { Button } from "@/components/ui/button";
import {
  ERP_FORM_OUTLINE_BTN,
  ERP_FORM_PRIMARY_BTN,
  ErpFormDialog,
  ErpFormField,
} from "@/components/ui/erp-form-dialog";
import { ErpAsideIdentity, ErpAsideStat, ErpAsideStatus } from "@/components/ui/erp-dialog-aside";
import { Textarea } from "@/components/ui/textarea";
import { groupItemsByBillType } from "@/lib/collections/receivable-party-groups";
import { pkr } from "@/lib/format";
import { isValidPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export type SendInvoiceTarget = {
  /** An existing invoice for this client. Absent when none of the bills has an invoice yet. */
  invoiceId?: string;
  /** Shown under the client name. For a bill with no invoice yet, its reference. */
  invoiceNo: string;
  partyName: string;
  contactEmail: string;
  contactPhone: string;
  /** Invoices to tick when the picker opens (every bill of a client line). Defaults to `invoiceId` alone. */
  preselectInvoiceIds?: string[];
  /** Bills with no invoice yet. Sending generates them first, so there is no separate Generate step. */
  generateReceivableIds?: string[];
  /** Outstanding total of the bills in `generateReceivableIds`. */
  generateTotal?: number;
  /** Channel to start in. Falls back to the first channel the company can use. */
  channel?: SendChannelMode;
};

/** Whether an invoice already went out by email or WhatsApp. */
function hasBeenSent(invoice: PartyPendingInvoice) {
  return invoice.sends.email + invoice.sends.whatsapp > 0;
}

/** Small round badge on a sent invoice: the channel icon and how many times it went out by that channel. */
function SentBadge({ kind, count }: { kind: "email" | "whatsapp"; count: number }) {
  const label = kind === "email" ? "Email" : "WhatsApp";
  return (
    <span
      title={`Sent by ${label} ${count} ${count === 1 ? "time" : "times"}`}
      aria-label={`Sent by ${label} ${count} ${count === 1 ? "time" : "times"}`}
      className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--color-field)] px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground"
    >
      {kind === "email" ? <Mail className="size-3.5" strokeWidth={1.8} aria-hidden="true" /> : <WhatsAppGlyph className="size-3.5" />}
      {count}
    </span>
  );
}

const NO_ACCESS: ChannelAvailability = {
  email: { available: false, reason: "Checking what you can use…" },
  whatsapp: { available: false, reason: "Checking what you can use…" },
};

/**
 * The one "Send invoice" dialog for Collections (Pending Cash List, Board, Invoices, receivable detail).
 * Email and/or WhatsApp, one client's bills at a time: pick which invoices go out (several are merged into a
 * statement), and any bill without an invoice is generated automatically when you press Send.
 */
export function SendInvoiceDialog({
  open,
  onOpenChange,
  target,
  onDone,
}: {
  /** Accepted for older callers. Every call site now gets the same layout and the same validation. */
  variant?: "default" | "workspace";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: SendInvoiceTarget | null;
  onDone?: () => void;
}) {
  const [recipientEmail, setRecipientEmail] = useState("");
  /** The party's saved emails; with two or more, the To row becomes a tick list. */
  const [emailOptions, setEmailOptions] = useState<string[]>([]);
  const [recipientPhone, setRecipientPhone] = useState("");
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<SendChannelMode>("email");
  const [availability, setAvailability] = useState<ChannelAvailability>(NO_ACCESS);
  const [canGenerate, setCanGenerate] = useState(false);
  const [availabilityReady, setAvailabilityReady] = useState(false);
  // CC is pre-filled with the company default. `ccLoaded` false means the default could not be read,
  // so the send leaves CC unset and the server still adds the company default.
  const [cc, setCc] = useState<string[]>([]);
  const [defaultCc, setDefaultCc] = useState<string[]>([]);
  const [ccLoaded, setCcLoaded] = useState(false);
  const [structureId, setStructureId] = useState(DEFAULT_STRUCTURE);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [candidates, setCandidates] = useState<PartyPendingInvoice[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const requestLock = useRef(false);
  const [retry, setRetry] = useState(0);
  /** Open invoice-type groups. null = the default (first group open). */
  const [expandedTypes, setExpandedTypes] = useState<string[] | null>(null);

  const willGenerate = target?.generateReceivableIds?.length ?? 0;
  const { templates, loading: templatesLoading } = useInvoiceStructures(open && willGenerate > 0);
  const targetInvoiceId = target?.invoiceId;

  // Per-open reset and the data that does not depend on the invoice list.
  useEffect(() => {
    if (!open || !target) return;
    setRecipientEmail(target.contactEmail);
    setEmailOptions([]);
    setRecipientPhone(target.contactPhone);
    setMessage("");
    setStructureId(DEFAULT_STRUCTURE);
    setSelectedIds(target.invoiceId ? [target.invoiceId] : []);
    setAvailabilityReady(false);
    let cancelled = false;

    getSendChannelAvailability()
      .then((res) => {
        if (cancelled) return;
        const next: ChannelAvailability = {
          email: { available: res.email, reason: res.email ? undefined : "You don't have permission to send invoices." },
          whatsapp: {
            available: res.whatsAppAvailable,
            reason: res.whatsAppAvailable ? undefined : "WhatsApp isn't available for this company or your role.",
          },
        };
        setAvailability(next);
        setCanGenerate(res.canGenerate);
        setMode(initialChannelMode(target.channel ?? (isValidPhone(target.contactPhone.trim()) && res.whatsAppAvailable ? "both" : "email"), next));
        setAvailabilityReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setAvailability({
          email: { available: true },
          whatsapp: { available: false, reason: "Could not check WhatsApp." },
        });
        setMode("email");
        setAvailabilityReady(true);
      });

    if (target.invoiceId) {
      getInvoiceEmailOptions(target.invoiceId)
        .then((options) => {
          if (cancelled || options.length < 2) return;
          setEmailOptions(options);
          setRecipientEmail(options.join(", "));
        })
        .catch(() => undefined);
    }
    setCcLoaded(false);
    setCc([]);
    setDefaultCc([]);
    getCompanyDefaultCc()
      .then((defaults) => {
        if (cancelled) return;
        setDefaultCc(defaults);
        setCc(defaults);
        setCcLoaded(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, target]);

  // The client's other pending invoices (only when this client already has one).
  useEffect(() => {
    if (!open || !target) return;
    setCandidates([]);
    setExpandedTypes(null);
    setCheckFailed(false);
    if (!target.invoiceId) {
      setChecking(false);
      return;
    }
    setChecking(true);
    let cancelled = false;
    listPartyPendingInvoices(target.invoiceId)
      .then((res) => {
        if (cancelled) return;
        const invoices = res.invoices;
        setCandidates(invoices);
        if (invoices.some((invoice) => invoice.id === target.invoiceId)) {
          // Still-due invoices are selected by default. Sent ones stay unticked, unless nothing is due: then the
          // clicked invoice is selected so it can be re-sent on its own.
          const pendingIds = new Set(invoices.filter((invoice) => invoice.pending).map((invoice) => invoice.id));
          const due = (target.preselectInvoiceIds ?? []).filter((id, index, all) => pendingIds.has(id) && all.indexOf(id) === index);
          if (pendingIds.has(target.invoiceId!) && !due.includes(target.invoiceId!)) due.unshift(target.invoiceId!);
          setSelectedIds(due.length ? due : [target.invoiceId!]);
        } else {
          setSelectedIds([]);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCandidates([]);
        setCheckFailed(true);
        toast.error("Could not check other pending invoices.");
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, target, retry]);

  const targetCandidate = candidates.find((invoice) => invoice.id === targetInvoiceId);
  // The invoice list shows when several invoices are pending, or when this invoice was already sent (a resend).
  const showPicker = Boolean(targetCandidate) && (candidates.length > 1 || hasBeenSent(targetCandidate!) || willGenerate > 0);
  // Select all ticks the still-due invoices only; sent ones are re-sent one at a time.
  const dueCandidates = candidates.filter((invoice) => invoice.pending);
  const allSelected = showPicker && dueCandidates.length > 0 && dueCandidates.every((invoice) => selectedIds.includes(invoice.id));
  const selectedTotal = useMemo(
    () => candidates.filter((invoice) => selectedIds.includes(invoice.id)).reduce((sum, invoice) => sum + invoice.total, 0),
    [candidates, selectedIds],
  );

  const channels = channelsOf(mode);
  const emailOn = channels.includes("email");
  const whatsappOn = channels.includes("whatsapp");
  const notOnWhatsApp = useNotOnWhatsApp(whatsappOn)(recipientPhone.trim());
  if (!target) return null;

  const covered = showPicker ? selectedIds.length : target.invoiceId ? 1 : 0;
  const invoiceCount = covered + willGenerate;
  const selectedHasSent = showPicker && selectedIds.some((id) => candidates.find((invoice) => invoice.id === id)?.pending === false);
  // Email-only: several selected invoices (including sent ones) go out as separate emails, never as a statement.
  const emailResendEach = selectedHasSent && invoiceCount > 1 && emailOn && !whatsappOn;
  const merging = invoiceCount >= 2 && (showPicker || willGenerate > 0) && !emailResendEach;
  const validEmail =
    emailOptions.length > 1 ? isToValueValid(recipientEmail) : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim());
  const validPhone = isValidPhone(recipientPhone.trim());
  // On WhatsApp a sent invoice is re-sent alone; by email several can be re-sent, each as its own email.
  const mixedSelection = selectedHasSent && invoiceCount > 1 && !emailResendEach;
  const generateBlocked = willGenerate > 0 && !canGenerate;
  const valid =
    availabilityReady &&
    !checking &&
    !checkFailed &&
    (emailOn || whatsappOn) &&
    (!emailOn || (availability.email.available && validEmail && invalidCcEntries(cc).length === 0)) &&
    (!whatsappOn || (availability.whatsapp.available && validPhone)) &&
    invoiceCount > 0 &&
    invoiceCount <= 50 &&
    !mixedSelection &&
    !generateBlocked;

  /** The first requirement that is still missing, shown beside the send button. Empty when sending is allowed. */
  const blockReason = (() => {
    if (valid || checking || checkFailed || !availabilityReady) return "";
    if (generateBlocked) return "You can't generate invoices. Ask an admin to generate them, then send.";
    if (invoiceCount === 0) return "Select at least one invoice.";
    if (invoiceCount > 50) return "Choose up to 50 invoices for one statement.";
    if (mixedSelection) return "On WhatsApp, sent invoices are re-sent one at a time. Select one, or only unsent invoices.";
    if (emailOn && !validEmail) return "Enter a valid email address to send.";
    if (emailOn && invalidCcEntries(cc).length) return "Fix the CC addresses to send.";
    if (whatsappOn && !validPhone) return "Enter a valid WhatsApp mobile number to send.";
    return "";
  })();

  function toggleInvoice(id: string) {
    setSelectedIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  }

  async function handleSend() {
    if (!target || !valid || requestLock.current) return;
    requestLock.current = true;
    setPending(true);
    try {
      // Generate-inside-send: create any missing invoices first (reuses ones that already exist).
      let generatedIds: string[] = [];
      if (target.generateReceivableIds?.length) {
        const ensured = await ensureReceivableInvoices({ receivableIds: target.generateReceivableIds, templateId: structureId || undefined });
        if (!ensured.ok && !ensured.invoices.length) {
          toast.error(ensured.message);
          return;
        }
        if (!ensured.ok) toast.message(ensured.message);
        generatedIds = ensured.invoices.map((row) => row.invoiceId);
      }
      if (emailResendEach) {
        // Each invoice goes out as its own email. An explicit single-invoice send also re-sends a merged original.
        const ids = [...new Set([...selectedIds, ...generatedIds])];
        let sent = 0;
        const failures: string[] = [];
        for (const id of ids) {
          const one = await sendCollectionInvoice({
            invoiceId: id,
            mergeInvoiceIds: [id],
            channels,
            recipientEmail: splitToEntries(recipientEmail).join(", "),
            cc: ccLoaded ? cc : undefined,
            message: message.trim() || undefined,
          });
          if (one.ok) sent += 1;
          else failures.push(one.message);
        }
        if (sent > 0) {
          toast.success(sent === ids.length ? `Sent ${sent} invoice${sent === 1 ? "" : "s"} by email.` : `Sent ${sent} of ${ids.length} invoices by email.`);
          if (failures.length) toast.error(failures[0]!);
          onOpenChange(false);
          onDone?.();
        } else {
          toast.error(failures[0] ?? "Nothing was sent.");
          if (generatedIds.length) onDone?.();
        }
        return;
      }
      const existingIds = showPicker ? selectedIds : target.invoiceId ? [target.invoiceId] : [];
      const all = [...new Set([...existingIds, ...generatedIds])];
      const anchor = target.invoiceId && all.includes(target.invoiceId) ? target.invoiceId : all[0];
      if (!anchor) {
        toast.error("There is no invoice to send.");
        return;
      }
      const res = await sendCollectionInvoice({
        invoiceId: anchor,
        // Two or more are merged into one statement; one picked from the list is an explicit (re)send.
        mergeInvoiceIds: all.length >= 2 || showPicker ? all : undefined,
        channels,
        recipientEmail: emailOn ? splitToEntries(recipientEmail).join(", ") : undefined,
        cc: emailOn && ccLoaded ? cc : undefined,
        recipientPhone: whatsappOn ? recipientPhone.trim() : undefined,
        message: message.trim() || undefined,
      });
      if (res.ok) {
        toast.success(res.message);
        onOpenChange(false);
        onDone?.();
      } else {
        toast.error(res.message);
        // The invoices were generated even though sending failed: refresh so the list reflects that.
        if (generatedIds.length) onDone?.();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Send failed.");
    } finally {
      requestLock.current = false;
      setPending(false);
    }
  }

  const headlineTotal = (showPicker ? selectedTotal : (candidates.find((invoice) => invoice.id === targetInvoiceId)?.total ?? 0)) + (target.generateTotal ?? 0);
  const billGroups = showPicker ? groupItemsByBillType(candidates, (invoice) => invoice.billTypeId) : [];
  const openTypes = expandedTypes ?? billGroups.slice(0, 1).map((group) => group.id);
  function toggleType(id: string) {
    setExpandedTypes(openTypes.includes(id) ? openTypes.filter((value) => value !== id) : [...openTypes, id]);
  }
  const sendLabel = sendActionLabel(mode, 1, { merging });

  const aside = (
    <>
      <ErpAsideIdentity
        name={target.partyName}
        phone={target.contactPhone}
        sub={invoiceCount > 1 ? `${invoiceCount.toLocaleString("en-PK")} invoices` : target.invoiceNo}
      />
      <ErpAsideStat
        label={invoiceCount > 1 ? "Total to collect" : "Invoice total"}
        value={checking ? <CollectionsBone light className="h-5 w-24" /> : headlineTotal > 0 ? pkr(headlineTotal) : "—"}
      />
      <SendChannelSwitch value={mode} onChange={setMode} availability={availabilityReady ? availability : NO_ACCESS} />
      <div className="flex flex-col gap-3 md:mt-auto">
        {willGenerate > 0 ? (
          <ErpAsideStatus tone="part">{willGenerate === 1 ? "1 invoice will be generated when you send." : `${willGenerate} invoices will be generated when you send.`}</ErpAsideStatus>
        ) : null}
        {merging ? (
          <div className="flex items-start gap-2.5" role="status">
            <Layers className="mt-0.5 size-[18px] shrink-0 text-[var(--color-lime)]" strokeWidth={1.8} aria-hidden="true" />
            <p className="text-[13.5px] leading-snug">{invoiceCount} invoices are combined into one PDF and sent once.</p>
          </div>
        ) : null}
        <div className="flex items-center gap-3 border-t border-white/20 pt-3">
          <AttachmentFileIcon kind="pdf" pdfClassName="h-10 w-auto shrink-0 object-contain" />
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight">{merging ? "Combined statement PDF" : "Invoice PDF"}</p>
            <p className="mt-0.5 text-[12.5px] text-white/75">Attached automatically</p>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <ErpFormDialog
      open={open}
      onOpenChange={(next) => { if (!requestLock.current) onOpenChange(next); }}
      title="Send invoice"
      description="Send the invoice PDF by email or WhatsApp. Invoices that do not exist yet are generated first."
      dir="ltr"
      size="md"
      tall
      aside={aside}
      busy={pending}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          {blockReason ? (
            <p id="send-invoice-block-reason" role="status" className="order-first basis-full text-right text-[13px] leading-snug text-destructive">{blockReason}</p>
          ) : null}
          <Button variant="outline" className={ERP_FORM_OUTLINE_BTN} onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button
            className={ERP_FORM_PRIMARY_BTN}
            onClick={handleSend}
            disabled={!valid || pending}
            aria-describedby={blockReason ? "send-invoice-block-reason" : undefined}
          >
            <Send className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
            {pending ? (willGenerate > 0 ? "Generating and sending…" : merging ? "Merging…" : "Sending…") : checking ? "Checking invoices…" : sendLabel}
          </Button>
        </div>
      }
    >
      {emailOn ? (
        <EmailRecipientFields
          idPrefix="send-invoice"
          to={recipientEmail}
          onToChange={setRecipientEmail}
          toOptions={emailOptions}
          cc={cc}
          defaultCc={defaultCc}
          ccReady={ccLoaded}
          onCcChange={setCc}
          disabled={pending}
          toInvalid={Boolean(recipientEmail) && !validEmail}
        />
      ) : null}

      {whatsappOn ? (
        <WhatsAppRecipientField
          id="send-invoice-phone"
          phone={recipientPhone}
          onPhoneChange={setRecipientPhone}
          valid={validPhone}
          notOnWhatsApp={notOnWhatsApp}
          disabled={pending}
        />
      ) : null}

      <InvoiceStructureSection
        templates={templates}
        loading={templatesLoading}
        value={structureId}
        onChange={setStructureId}
        willGenerate={willGenerate}
        disabled={pending}
      />

      {checking ? (
        <div role="status" aria-label="Checking pending invoices" className="space-y-2">
          <CollectionsBone className="h-3.5 w-36" />
          {[0, 1].map((i) => <CollectionsBone key={i} className="h-16 w-full rounded-2xl" />)}
        </div>
      ) : null}
      {checkFailed ? (
        <div role="alert" className="space-y-2 rounded-2xl bg-[var(--color-field)] p-4 text-sm">
          <p>Could not check pending invoices. Your invoice has not been sent.</p>
          <Button variant="outline" className="min-h-11 rounded-xl" onClick={() => setRetry((value) => value + 1)}>Try again</Button>
        </div>
      ) : null}

      {showPicker ? (
        <fieldset className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-3">
            <legend className="float-left text-[13px] font-semibold text-foreground">Invoices to include</legend>
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-lg px-1 text-[13px] font-semibold text-[var(--color-forest)] hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] dark:text-[var(--color-lime)]"
              onClick={() => setSelectedIds(allSelected ? [] : dueCandidates.map((invoice) => invoice.id))}
            >
              {allSelected ? "Clear all" : "Select all"}
            </button>
          </div>
          <div className="flex flex-col gap-3">
            {billGroups.map((group) => {
              const groupOpen = openTypes.includes(group.id);
              return (
                <div key={group.id}>
                  <button
                    type="button"
                    aria-expanded={groupOpen}
                    onClick={() => toggleType(group.id)}
                    className="mb-1.5 flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)]"
                  >
                    <span className="min-w-0 truncate">{group.label}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums">{group.items.length}</span>
                      <ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform duration-200", groupOpen && "rotate-180")} />
                    </span>
                  </button>
                  {groupOpen ? (
                    <ul className="flex flex-col gap-2">
                      {group.items.map((invoice) => {
                        const checked = selectedIds.includes(invoice.id);
                        return (
                          <li key={invoice.id}>
                            <label
                              className={cn(
                                "flex min-h-[64px] cursor-pointer items-center gap-3.5 rounded-2xl border px-4 py-3 transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-[var(--color-forest)]",
                                checked
                                  ? "border-[var(--color-forest)] bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] shadow-[inset_0_0_0_1px_var(--color-forest)]"
                                  : "border-border bg-card hover:bg-[var(--color-field)]",
                              )}
                            >
                              <input type="checkbox" className="peer sr-only" checked={checked} onChange={() => toggleInvoice(invoice.id)} />
                              <span aria-hidden="true" className={cn("grid size-[22px] shrink-0 place-items-center rounded-[7px] border-2", checked ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "border-[#8c938c] bg-card")}>
                                {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[14.5px] font-semibold tabular-nums">{invoice.invoiceNo}</span>
                                <span className="mt-0.5 block text-[13px] text-muted-foreground">{invoice.issueDate}</span>
                              </span>
                              <span className="flex shrink-0 flex-col items-end gap-1">
                                {hasBeenSent(invoice) ? (
                                  <span className="flex items-center gap-1">
                                    {invoice.sends.email > 0 ? <SentBadge kind="email" count={invoice.sends.email} /> : null}
                                    {invoice.sends.whatsapp > 0 ? <SentBadge kind="whatsapp" count={invoice.sends.whatsapp} /> : null}
                                  </span>
                                ) : null}
                                <span className="text-[15px] font-semibold tabular-nums">{pkr(invoice.total)}</span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <ErpFormField label="Message" htmlFor="send-invoice-message" optional>
        <Textarea
          id="send-invoice-message"
          disabled={pending}
          rows={3}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Leave blank to use the default message."
          className="min-h-[88px] rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] shadow-none"
        />
      </ErpFormField>
    </ErpFormDialog>
  );
}
