"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, User } from "lucide-react";
import { toast } from "sonner";
import { createRecurringPlansFromReceivables } from "@/actions/collections-recurring";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { ERP_FOREST_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { ServiceChipPicker } from "@/components/collections/service-chip-picker";
import { DatePickerField } from "@/components/date-picker-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ErpDropdown, type ErpDropdownOption } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import {
  billingShortLabel,
  clientFromReceivable,
  resolveBillingChoice,
  contactPhoneForSave,
  defaultRecurringStartDate,
  firstBillingDate,
  firstInvoiceOverlapsCurrentMonth,
  formatGroupedAmount,
  missingFieldsFor,
  normalizeTaxId,
  parseAmount,
  RECURRING_MISSING_LABEL,
  sanitizeAmountInput,
  type BulkRecurringClient,
  type BulkRecurringFromReceivablesInput,
  type BulkRecurringPlansResult,
  type PendingCashRecurringSource,
  type RecurringMissingField,
} from "@/lib/collections/recurring/bulk-from-receivables";
import { formatDisplayPhoneInput } from "@/lib/phone";
import { cn } from "@/lib/utils";

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MAX_ASIDE_CLIENTS = 5;

function ordinalSuffix(d: number): string {
  if (d >= 11 && d <= 13) return "th";
  return ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[d % 10] ?? "th";
}

const BILLING_DAY_OPTIONS: ErpDropdownOption[] = [
  ...Array.from({ length: 28 }, (_, index) => {
    const d = index + 1;
    return { value: String(d), label: `${d}${ordinalSuffix(d)} of month` };
  }),
  { value: "last", label: "Last day of month" },
];

/** Per-client billing day: "Same as all clients" (empty value) or any batch option. */
function clientBillingOptions(sharedChoice: string): ErpDropdownOption[] {
  return [{ value: "", label: `Same as all clients (${billingShortLabel(sharedChoice)})` }, ...BILLING_DAY_OPTIONS];
}

const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
const CHOICE_ON =
  "border-[var(--color-forest)] bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] text-[var(--color-forest)] shadow-[inset_0_0_0_1px_var(--color-forest)] dark:text-foreground";
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";
const GROUP_HEADING =
  "flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground after:h-px after:flex-1 after:bg-border";
const OPTIONAL_HINT = "ms-1.5 text-[12.5px] font-medium text-muted-foreground";

function formatLongDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTH_SHORT[m - 1] ?? ""} ${y}`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Recurring plans for the receivables selected on the Pending Cash List, with the details each plan still needs. */
export function AddToRecurringDialog({
  open,
  onOpenChange,
  targets,
  today,
  suggestions,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: PendingCashRecurringSource[];
  today: string;
  suggestions: string[];
  onDone: (result: BulkRecurringPlansResult) => void;
}) {
  const [clients, setClients] = useState<BulkRecurringClient[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [endDateOpen, setEndDateOpen] = useState(false);
  const [billingDayChoice, setBillingDayChoice] = useState("1");
  const [status, setStatus] = useState<"active" | "paused">("active");
  const [sendEmail, setSendEmail] = useState(false);
  const [sendWhatsApp, setSendWhatsApp] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const lastInitKey = useRef<string | null>(null);
  const targetsKey = targets.map((t) => t.id).join("|");

  useEffect(() => {
    if (!open) {
      lastInitKey.current = null;
      return;
    }
    const initKey = `${targetsKey}|${today}`;
    if (lastInitKey.current === initKey) return;
    lastInitKey.current = initKey;
    setClients(targets.map(clientFromReceivable));
    setStartDate(defaultRecurringStartDate(today));
    setEndDate("");
    setEndDateOpen(false);
    setBillingDayChoice("1");
    setStatus("active");
    setSendEmail(false);
    setSendWhatsApp(false);
    setExpanded({});
    setError("");
  }, [open, targets, targetsKey, today]);

  // At most a few hundred clients, so this is cheap to rebuild on each render.
  const channels = { email: sendEmail, whatsapp: sendWhatsApp };
  const missingById = new Map<string, RecurringMissingField[]>(
    clients.map((client) => [client.receivableId, missingFieldsFor(client, channels)]),
  );

  const included = clients.filter((client) => !client.excluded);
  const readyCount = included.filter((client) => (missingById.get(client.receivableId)?.length ?? 0) === 0).length;
  const needsCount = included.length - readyCount;
  const canSave = included.length > 0 && needsCount === 0 && Boolean(startDate) && !saving;
  const monthlyTotal = included.reduce((sum, client) => sum + parseAmount(client.monthlyAmount), 0);

  const isLast = billingDayChoice === "last";
  const billingDay = isLast ? 1 : Number(billingDayChoice) || 1;
  const nextMonthStart = defaultRecurringStartDate(today);
  const firstBill = firstBillingDate(startDate, billingDay, isLast);
  // Each client can override the billing day, so the same-month check runs per client.
  const overlapCount = included.filter((client) => {
    const billing = resolveBillingChoice(client.billingChoice, billingDayChoice);
    return firstInvoiceOverlapsCurrentMonth(startDate, billing.billingDay, billing.isLastDayOfMonth, today);
  }).length;
  const billingLabel = BILLING_DAY_OPTIONS.find((o) => o.value === billingDayChoice)?.label ?? "";

  const statusLine = (() => {
    if (included.length === 0) return { tone: "bad" as const, text: "Keep at least one client selected." };
    if (needsCount > 0) return { tone: "part" as const, text: `${plural(needsCount, "client")} still need${needsCount === 1 ? "s" : ""} details.` };
    return { tone: "ok" as const, text: `Ready. Plans start ${formatLongDate(startDate)}.` };
  })();
  const statusDot = { ok: "bg-[var(--color-lime-strong)]", part: "bg-[#ffd479]", bad: "bg-[#ffb4a8]" }[statusLine.tone];

  const pill = (active: boolean) =>
    cn(
      "min-h-11 rounded-full border px-3.5 text-[13px] font-semibold transition-colors md:min-h-10",
      FOCUS_RING,
      active ? CHOICE_ON : "border-border bg-card hover:bg-[var(--color-field)]",
    );

  function patchClient(id: string, patch: Partial<BulkRecurringClient>) {
    setClients((prev) => prev.map((client) => (client.receivableId === id ? { ...client, ...patch } : client)));
  }

  function toggleExcluded(id: string) {
    setClients((prev) => prev.map((client) => (client.receivableId === id ? { ...client, excluded: !client.excluded } : client)));
  }

  function isExpanded(client: BulkRecurringClient): boolean {
    if (client.excluded) return false;
    return expanded[client.receivableId] ?? (missingById.get(client.receivableId)?.length ?? 0) > 0;
  }

  async function handleSubmit() {
    if (!canSave) return;
    setError("");
    const payload: BulkRecurringFromReceivablesInput = {
      clients: included.map((client) => ({
        receivableId: client.receivableId,
        monthlyAmount: parseAmount(client.monthlyAmount),
        serviceNames: client.serviceNames,
        taxId: normalizeTaxId(client.taxId),
        contactEmail: client.contactEmail.trim(),
        contactPhone: contactPhoneForSave(client.contactPhone),
        ...resolveBillingChoice(client.billingChoice, billingDayChoice),
      })),
      startDate,
      endDate: endDate.trim() || null,
      status,
      sendEmailOnPost: sendEmail,
      sendWhatsAppOnPost: sendWhatsApp,
    };
    setSaving(true);
    try {
      const res = await createRecurringPlansFromReceivables(payload);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      toast.success(res.message);
      onOpenChange(false);
      onDone(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add these clients. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
    >
      <DialogContent
        dir="ltr"
        lang="en"
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(52rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
          <header className="flex min-h-11 flex-col justify-center gap-0.5 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">Add to recurring invoicing</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">
              {plural(included.length, "client")} get a monthly plan in Recurring Invoicing.
            </DialogDescription>
          </header>

          {/* Summary panel */}
          <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-3 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
            <div>
              <p className="mb-2.5 text-[13px] text-white/80">Clients</p>
              {included.length === 0 ? (
                <p className="rounded-xl bg-white/10 px-3.5 py-2.5 text-[13.5px] text-white/80">No clients selected.</p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {included.slice(0, MAX_ASIDE_CLIENTS).map((client) => {
                    const missing = missingById.get(client.receivableId)?.length ?? 0;
                    return (
                      <li key={client.receivableId} className="flex items-center gap-3">
                        {client.partyName ? (
                          <PartyAvatar name={client.partyName} phone={client.contactPhone} className="size-9 shrink-0" />
                        ) : (
                          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]">
                            <User className="size-4" strokeWidth={2} />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold leading-tight">{client.partyName}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-white/80">
                            <span aria-hidden="true" className={cn("size-1.5 rounded-full", missing ? "bg-[#ffd479]" : "bg-[var(--color-lime)]")} />
                            {missing ? "Needs details" : `PKR ${formatGroupedAmount(String(parseAmount(client.monthlyAmount)))}/mo`}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                  {included.length > MAX_ASIDE_CLIENTS ? (
                    <li className="text-[12.5px] text-white/80">+{included.length - MAX_ASIDE_CLIENTS} more</li>
                  ) : null}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-2.5 text-[13px] text-white/80">Monthly total, all clients</p>
              <div className="flex items-baseline gap-2.5 border-b border-white/25 pb-2">
                <span className="text-base font-semibold text-white/80">PKR</span>
                <span className="min-w-0 flex-1 truncate text-[30px] font-semibold leading-tight tracking-tight tabular-nums">
                  {formatGroupedAmount(String(Math.round(monthlyTotal * 100) / 100)) || "0"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 md:mt-auto">
              <div className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-[13.5px]">
                <span className="text-white/85">Default bills on</span>
                <span className="font-semibold">{isLast ? "Last day" : billingLabel.replace(" of month", "")}</span>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-[13.5px]">
                <span className="text-white/85">First invoice</span>
                <span className="font-semibold tabular-nums">{firstBill ? formatLongDate(firstBill) : "Not set"}</span>
              </div>
              <div className="mt-1 flex items-start gap-2.5">
                <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", statusDot)} />
                <p role="status" className="text-[13.5px] leading-snug">{statusLine.text}</p>
              </div>
            </div>
          </aside>

          {/* Form */}
          <div className="scrollbar-hide flex min-h-0 flex-col gap-5 px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8 md:pb-3 md:pt-5">
            {error ? (
              <div role="alert" className="rounded-[14px] border border-destructive/30 bg-destructive/10 px-4 py-3 text-[13px] font-medium text-destructive">
                {error}
              </div>
            ) : null}

            <div className={GROUP_HEADING}>Schedule</div>

            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="add-recurring-start" className={LABEL}>Start date</label>
                <DatePickerField
                  id="add-recurring-start"
                  value={startDate}
                  onChange={setStartDate}
                  futureYears={2}
                  className="h-12 rounded-[14px] bg-[var(--color-field)] px-3.5 text-[15px] font-medium"
                />
                <div className="mt-2.5 flex gap-2">
                  <button type="button" aria-pressed={startDate === nextMonthStart} className={pill(startDate === nextMonthStart)} onClick={() => setStartDate(nextMonthStart)}>
                    {formatLongDate(nextMonthStart).replace(/ \d{4}$/, "")}
                  </button>
                </div>
              </div>
              <div>
                <span className={LABEL}>Bill on</span>
                <ErpDropdown
                  value={billingDayChoice}
                  options={BILLING_DAY_OPTIONS}
                  onChange={setBillingDayChoice}
                  matchTriggerWidth
                  className="h-12 min-h-12 w-full rounded-[14px] px-3.5 text-[15px] font-medium"
                />
              </div>
            </div>

            {overlapCount > 0 ? (
              <p role="note" className="rounded-[14px] bg-[#fff6e0] px-4 py-3 text-[13px] leading-snug text-[#7a4a00]">
                {plural(overlapCount, "client")} would get a first invoice this month, next to the pending invoice.
                Start next month to avoid billing this period twice.
              </p>
            ) : null}

            {endDateOpen || endDate ? (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="add-recurring-end" className={cn(LABEL, "mb-0")}>
                    End date
                    <span className={OPTIONAL_HINT}>Optional</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setEndDate("");
                      setEndDateOpen(false);
                    }}
                    className="min-h-9 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
                  >
                    Remove
                  </button>
                </div>
                <DatePickerField
                  id="add-recurring-end"
                  value={endDate}
                  onChange={setEndDate}
                  futureYears={10}
                  className="h-12 rounded-[14px] bg-[var(--color-field)] px-3.5 text-[15px] font-medium"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setEndDateOpen(true)}
                className="-mt-2 self-start text-[13px] font-semibold text-[var(--color-forest)] hover:underline"
              >
                Add an end date
              </button>
            )}

            <div role="group" aria-labelledby="add-recurring-status">
              <span id="add-recurring-status" className={LABEL}>Status</span>
              <div className="flex flex-wrap gap-2">
                {(["active", "paused"] as const).map((value) => (
                  <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)} className={pill(status === value)}>
                    {value === "active" ? "Active" : "Paused"}
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(GROUP_HEADING, "mt-1")}>Automatic sending</div>
            <div className="shrink-0 overflow-hidden rounded-[18px] border border-border bg-card">
              <label htmlFor="add-recurring-send-email" className="flex cursor-pointer items-center gap-3.5 px-4 py-3.5">
                <Checkbox
                  id="add-recurring-send-email"
                  checked={sendEmail}
                  onCheckedChange={(value) => setSendEmail(value === true)}
                  className="size-5"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-tight">Email each invoice</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">Sent to the client&apos;s email address.</span>
                </span>
              </label>
              {WHATSAPP_CHANNEL_ENABLED && (
              <label htmlFor="add-recurring-send-whatsapp" className="flex cursor-pointer items-center gap-3.5 border-t border-border px-4 py-3.5">
                <Checkbox
                  id="add-recurring-send-whatsapp"
                  checked={sendWhatsApp}
                  onCheckedChange={(value) => setSendWhatsApp(value === true)}
                  className="size-5"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-tight">Send each invoice on WhatsApp</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">Sends the invoice PDF to the client&apos;s WhatsApp number.</span>
                </span>
              </label>
              )}
            </div>

            <div className={cn(GROUP_HEADING, "mt-1")}>
              Clients
              <span className="font-semibold normal-case tracking-normal text-muted-foreground">{clients.length}</span>
            </div>

            <div className="flex flex-col gap-3">
              {clients.map((client) => {
                const missing = missingById.get(client.receivableId) ?? [];
                const open = isExpanded(client);
                const detailId = `add-recurring-details-${client.receivableId}`;
                return (
                  <article
                    key={client.receivableId}
                    aria-label={client.partyName}
                    className={cn(
                      "rounded-[18px] border bg-card p-4",
                      client.excluded ? "border-dashed border-border opacity-60" : "border-border",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <PartyAvatar name={client.partyName} phone={client.contactPhone} className="size-10 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold leading-tight">{client.partyName}</p>
                        <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {client.referenceNo}
                          {client.excluded ? " · Left out" : ""}
                        </p>
                      </div>
                      {!client.excluded ? (
                        <button
                          type="button"
                          aria-expanded={open}
                          aria-controls={detailId}
                          aria-label={open ? `Hide details for ${client.partyName}` : `Show details for ${client.partyName}`}
                          onClick={() => setExpanded((prev) => ({ ...prev, [client.receivableId]: !open }))}
                          className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted md:size-9", FOCUS_RING)}
                        >
                          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
                        </button>
                      ) : null}
                    </div>

                    {/* Summary sits full width under the header, so its left edge lines up with the footer's Bills on chip. */}
                    {!client.excluded ? (
                      missing.length ? (
                        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Missing details">
                          {missing.map((field) => (
                            <li key={field} className="rounded-full bg-[#fff1d6] px-2.5 py-1 text-[12px] font-semibold text-[#7a4a00]">
                              {RECURRING_MISSING_LABEL[field]}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex min-h-9 items-center rounded-full bg-[var(--color-field)] px-3 text-[12.5px] font-semibold tabular-nums text-foreground">
                            PKR {formatGroupedAmount(String(parseAmount(client.monthlyAmount)))} / month
                          </span>
                          {client.serviceNames.slice(0, 2).map((name) => (
                            <span
                              key={name}
                              title={name}
                              className="inline-flex min-h-9 max-w-full items-center truncate rounded-full border border-border bg-card px-3 text-[12.5px] font-medium text-muted-foreground"
                            >
                              {name}
                            </span>
                          ))}
                          {client.serviceNames.length > 2 ? (
                            <span className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3 text-[12.5px] font-medium text-muted-foreground">
                              +{client.serviceNames.length - 2} more
                            </span>
                          ) : null}
                          {client.serviceNames.length === 0 ? (
                            <span className="inline-flex min-h-9 items-center text-[12.5px] text-muted-foreground">No services</span>
                          ) : null}
                        </div>
                      )
                    ) : null}

                    {open ? (
                      <div id={detailId} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="block">
                          <span className={LABEL}>Bills on</span>
                          <ErpDropdown
                            value={client.billingChoice}
                            options={clientBillingOptions(billingDayChoice)}
                            onChange={(value) => patchClient(client.receivableId, { billingChoice: value })}
                            matchTriggerWidth
                            aria-label={`Bills on for ${client.partyName}`}
                            className="h-12 min-h-12 w-full rounded-[14px] px-3.5 text-[15px] font-medium"
                          />
                        </div>
                        <label className="block">
                          <span className={LABEL}>Monthly amount (PKR)</span>
                          <Input
                            inputMode="decimal"
                            autoComplete="off"
                            placeholder="0"
                            value={formatGroupedAmount(client.monthlyAmount)}
                            onChange={(event) => patchClient(client.receivableId, { monthlyAmount: sanitizeAmountInput(event.target.value) })}
                            aria-invalid={missing.includes("amount")}
                            className={FIELD}
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className={LABEL}>
                            CNIC or NTN
                            <span className={OPTIONAL_HINT}>Optional</span>
                          </span>
                          <Input
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="13-digit CNIC or 7-digit NTN"
                            value={client.taxId}
                            onChange={(event) => patchClient(client.receivableId, { taxId: event.target.value })}
                            aria-invalid={missing.includes("taxId")}
                            className={FIELD}
                          />
                        </label>
                        <div className="sm:col-span-2">
                          <span className={LABEL}>Services</span>
                          <ServiceChipPicker
                            inputId={`add-recurring-services-${client.receivableId}`}
                            selected={client.serviceNames}
                            onChange={(next) => patchClient(client.receivableId, { serviceNames: next })}
                            suggestions={suggestions}
                            allowCommas={false}
                            invalid={missing.includes("services")}
                          />
                        </div>
                        <label className="block">
                          <span className={LABEL}>
                            Email
                            <span className={OPTIONAL_HINT}>{sendEmail ? "Needed for email" : "Optional"}</span>
                          </span>
                          <Input
                            type="email"
                            inputMode="email"
                            autoComplete="off"
                            placeholder="client@example.com"
                            value={client.contactEmail}
                            onChange={(event) => patchClient(client.receivableId, { contactEmail: event.target.value })}
                            aria-invalid={missing.includes("email")}
                            className={FIELD}
                          />
                        </label>
                        <label className="block">
                          <span className={LABEL}>
                            WhatsApp number
                            <span className={OPTIONAL_HINT}>{sendWhatsApp ? "Needed for WhatsApp" : "Optional"}</span>
                          </span>
                          <Input
                            inputMode="tel"
                            autoComplete="off"
                            placeholder="0300 1234567"
                            value={client.contactPhone}
                            onChange={(event) => patchClient(client.receivableId, { contactPhone: formatDisplayPhoneInput(event.target.value) })}
                            aria-invalid={missing.includes("phone")}
                            className={FIELD}
                          />
                        </label>
                      </div>
                    ) : null}

                    <div className="mt-3 flex items-center justify-between gap-3">
                      {client.billingChoice && !client.excluded ? (
                        <span className="inline-flex min-h-9 items-center rounded-full bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] px-3 text-[12.5px] font-semibold text-[var(--color-forest)]">
                          Bills on {billingShortLabel(client.billingChoice)}
                        </span>
                      ) : (
                        <span />
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => toggleExcluded(client.receivableId)}
                        className="h-10 rounded-[14px] px-4 text-[13px] font-semibold"
                      >
                        {client.excluded ? "Add back" : "Leave out of this batch"}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 py-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:py-3.5">
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-[14px] px-5 text-[15px] font-semibold"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!canSave}
              onClick={handleSubmit}
              className={cn(ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
            >
              <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
              {saving ? "Adding…" : `Add ${included.length} to recurring`}
            </Button>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
