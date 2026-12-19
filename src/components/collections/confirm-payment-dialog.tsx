"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Banknote, Check, FileText, Landmark, Plus, Smartphone, Wallet, type LucideIcon } from "lucide-react";
import { bankAccountsWarm } from "@/components/collections/board-dialog-prefetch";
import { ERP_FOREST_ACTION_BTN, RECEIVABLE_WORKSPACE_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { DatePickerField } from "@/components/date-picker-field";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { businessDateIso } from "@/lib/collections/status";
import { bankAccountPaymentMethod, MAX_COMPANY_BANK_ACCOUNTS, type CompanyBankAccount } from "@/lib/company-bank-accounts";
import { SETTLEMENT_KINDS, SETTLEMENT_LABELS, type SettlementKind } from "@/lib/collections/settlement";
import { cn } from "@/lib/utils";

export type ConfirmPaymentTarget = {
  id: string;
  referenceNo: string;
  partyName: string;
  outstanding: number;
  phone?: string | null;
};

const METHOD_OPTIONS: { value: string; label: string; icon: LucideIcon }[] = [
  { value: "bank_transfer", label: "Bank transfer", icon: Landmark },
  { value: "cash", label: "Cash", icon: Banknote },
  { value: "cheque", label: "Cheque", icon: FileText },
  { value: "other", label: "Other", icon: Wallet },
];

const SETTLEMENT_OPTIONS: { value: SettlementKind; label: string; description: string }[] = [
  { value: "payment", label: SETTLEMENT_LABELS.payment, description: "Cash received against the balance" },
  { value: "discount", label: SETTLEMENT_LABELS.discount, description: "Cash received plus a discount given" },
  { value: "waiver", label: SETTLEMENT_LABELS.waiver, description: "Forgive the balance, no payment received" },
];

const REFERENCE_COPY: Record<string, { label: string; placeholder: string }> = {
  bank_transfer: { label: "Transaction ID", placeholder: "e.g. FT26324XXXXX" },
  cash: { label: "Receipt number", placeholder: "e.g. R-1042" },
  cheque: { label: "Cheque number", placeholder: "e.g. 00481923" },
  other: { label: "Reference", placeholder: "Txn or receipt no" },
};

const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
const CHOICE_ON = "border-[var(--color-forest)] bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] shadow-[inset_0_0_0_1px_var(--color-forest)]";
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";

function fmt(n: number) {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(n);
}

function yesterdayIso(today: string) {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function displayName(name: string) {
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** Plain decimal field that keeps thousands separators while typing. */
function AmountField({ id, label, value, onChange, invalid, className }: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  invalid?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const display = draft ?? (value === 0 ? "" : value.toLocaleString("en-US", { maximumFractionDigits: 2 }));
  return (
    <input
      id={id}
      dir="ltr"
      aria-label={label}
      aria-invalid={invalid || undefined}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0"
      value={display}
      className={className}
      onChange={(event) => {
        const raw = event.target.value.replace(/,/g, "");
        if (!/^\d{0,12}(\.\d{0,2})?$/.test(raw)) return;
        const [whole = "", fraction] = raw.split(".");
        setDraft(`${whole ? Number(whole).toLocaleString("en-US") : ""}${fraction !== undefined ? `.${fraction}` : ""}`);
        onChange(Number(raw) || 0);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/**
 * The single Confirm Payment modal — used by board drag-to-Paid, the row
 * action, and the checkbox bulk flow (same backend endpoint + validation).
 */
export function ConfirmPaymentDialog({
  open,
  onOpenChange,
  targets,
  pending,
  onConfirm,
  variant = "default",
  allowSettlement = false,
}: {
  variant?: "default" | "workspace";
  /** Shows the Payment / Discount / Waiver dropdown. Off unless the company is enabled for it. */
  allowSettlement?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: ConfirmPaymentTarget[];
  pending: boolean;
  onConfirm: (input: {
    items: { id: string; amount: number; adjustment?: number }[];
    paidOn: string;
    method: string;
    reference: string;
    notes: string;
    kind?: SettlementKind;
  }) => Promise<void>;
}) {
  const workspace = variant === "workspace";
  const requestLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const targetsKey = JSON.stringify(targets);
  const [paidOn, setPaidOn] = useState("");
  const [method, setMethod] = useState("bank_transfer");
  const [bankTransferSource, setBankTransferSource] = useState("");
  const [accounts, setAccounts] = useState<CompanyBankAccount[] | null>(() => bankAccountsWarm.peek() ?? null);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  /** Cash received per receivable. */
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  /** Discount given (discount) or amount waived (waiver) per receivable. */
  const [adjustments, setAdjustments] = useState<Record<string, number>>({});
  const [settlement, setSettlement] = useState<SettlementKind>("payment");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // Paint from a warmed copy when there is one, then confirm it. Accounts can change in My Company.
    const warmed = bankAccountsWarm.peek();
    if (warmed) setAccounts(warmed);
    bankAccountsWarm.get()
      .then((rows) => { if (!cancelled) setAccounts(rows); })
      .catch(() => { if (!cancelled) setAccounts((prev) => prev ?? []); });
    return () => { cancelled = true; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setPaidOn(businessDateIso());
    setMethod("bank_transfer");
    setBankTransferSource("");
    setReference("");
    setNotes("");
    setNoteOpen(false);
    setSettlement("payment");
    setAdjustments({});
    setAmounts(Object.fromEntries((JSON.parse(targetsKey) as ConfirmPaymentTarget[]).map((t) => [t.id, t.outstanding])));
  }, [open, targetsKey]);

  const single = targets.length === 1 ? targets[0]! : null;
  const selectedAccount = accounts?.find((a) => a.id === bankTransferSource) ?? accounts?.[0] ?? null;
  const isWaiver = settlement === "waiver";
  const isPlainPayment = settlement === "payment";
  /** Cash received for a receivable. A waiver takes no cash. */
  const cashOf = (id: string) => (isWaiver ? 0 : (amounts[id] ?? 0));
  /** Discount or waived amount for a receivable. A plain payment has none. */
  const adjustmentOf = (id: string) => (isPlainPayment ? 0 : (adjustments[id] ?? 0));
  const settledOf = (id: string) => cashOf(id) + adjustmentOf(id);
  /** The field that Full balance and Half fill: cash, or the waived amount for a waiver. */
  const primaryOf = (id: string) => (isWaiver ? (adjustments[id] ?? 0) : (amounts[id] ?? 0));
  /** Discount mode: the cash received is what is left after the discount, so it drops as the discount grows. */
  function applyDiscount(id: string, discount: number) {
    setAdjustments((prev) => ({ ...prev, [id]: discount }));
    const target = targets.find((t) => t.id === id);
    if (settlement === "discount" && target) {
      setAmounts((prev) => ({ ...prev, [id]: Math.max(0, Math.round((target.outstanding - discount) * 100) / 100) }));
    }
  }
  const totalEntered = targets.reduce((s, t) => s + settledOf(t.id), 0);
  const totalOutstanding = targets.reduce((s, t) => s + t.outstanding, 0);

  const amountErrors: Record<string, string> = {};
  for (const t of targets) {
    const cash = cashOf(t.id);
    const adj = adjustmentOf(t.id);
    if (isPlainPayment) {
      if (cash <= 0) amountErrors[t.id] = "Enter an amount greater than zero.";
    } else if (adj <= 0) {
      amountErrors[t.id] = isWaiver ? "Enter the amount to waive." : "Enter the discount amount.";
    }
    if (!amountErrors[t.id] && cash + adj > t.outstanding + 0.005) {
      amountErrors[t.id] = `Cannot exceed PKR ${fmt(t.outstanding)} outstanding.`;
    }
  }

  const errorCount = Object.keys(amountErrors).length;
  const valid = targets.length > 0 && Boolean(paidOn) && errorCount === 0;
  const remaining = Math.max(0, totalOutstanding - totalEntered);
  const isFull = valid && remaining < 0.005;
  const isPartial = valid && !isFull;
  const hasOver = targets.some((t) => settledOf(t.id) > t.outstanding + 0.005);
  const pct = totalOutstanding > 0 ? Math.min(100, Math.max(0, (totalEntered / totalOutstanding) * 100)) : 0;

  let statusText = "Enter the amount you received.";
  let statusTone: "idle" | "ok" | "part" | "bad" = "idle";
  if (hasOver) {
    statusTone = "bad";
    statusText = single ? `More than the outstanding PKR ${fmt(single.outstanding)}. Lower the amount.` : "One or more amounts are higher than what is outstanding.";
  } else if (isFull) {
    statusTone = "ok";
    statusText = single ? "Settles this invoice in full." : "Settles every selected invoice in full.";
  } else if (isPartial) {
    statusTone = "part";
    statusText = `Partial payment. PKR ${fmt(remaining)} stays outstanding.`;
  } else if (errorCount > 0 && totalEntered > 0) {
    statusText = "Fill in an amount for every receivable.";
  }

  const today = businessDateIso();
  const yesterday = yesterdayIso(today);
  const referenceCopy = REFERENCE_COPY[method] ?? REFERENCE_COPY.other!;

  async function handleConfirm() {
    if (requestLock.current || pending || !valid) return;
    requestLock.current = true;
    setSaving(true);
    try {
      await onConfirm({
        items: targets.map((t) => ({ id: t.id, amount: cashOf(t.id), adjustment: adjustmentOf(t.id) })),
        paidOn,
        method: method === "bank_transfer" && selectedAccount ? bankAccountPaymentMethod(selectedAccount) : method,
        reference: reference.trim(),
        notes: notes.trim(),
        kind: settlement,
      });
    } finally { requestLock.current = false; setSaving(false); }
  }

  function setAll(factor: number) {
    if (settlement === "discount") {
      // Full balance / Half describe the whole settlement, so cash is the share left after the discount.
      setAmounts(Object.fromEntries(targets.map((t) => [t.id, Math.max(0, Math.round((t.outstanding * factor - adjustmentOf(t.id)) * 100) / 100)])));
      return;
    }
    const next = Object.fromEntries(targets.map((t) => [t.id, Math.round(t.outstanding * factor * 100) / 100]));
    if (isWaiver) setAdjustments(next);
    else setAmounts(next);
  }
  const fullActive = targets.length > 0 && targets.every((t) => Math.abs(settledOf(t.id) - t.outstanding) < 0.005);
  const halfActive = targets.length > 0 && targets.every((t) => Math.abs(settledOf(t.id) - Math.round(t.outstanding * 50) / 100) < 0.005);

  const busy = pending || saving;
  const chip = (active: boolean) =>
    cn(
      "min-h-11 rounded-full border px-4 text-[13px] font-semibold transition-colors md:min-h-10",
      FOCUS_RING,
      "focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-[var(--color-forest)]",
      active
        ? "border-[var(--color-lime)] bg-[var(--color-lime)] text-[#1d2b24]"
        : "border-white/40 bg-transparent text-[var(--color-on-forest)] hover:bg-white/10",
    );
  const pill = (active: boolean) =>
    cn(
      "min-h-11 rounded-full border px-3.5 text-[13px] font-semibold transition-colors md:min-h-10",
      FOCUS_RING,
      active ? cn("text-[var(--color-forest)] dark:text-foreground", CHOICE_ON) : "border-border bg-card hover:bg-[var(--color-field)]",
    );
  const dotClass = { idle: "bg-white/60", ok: "bg-[var(--color-lime-strong)]", part: "bg-[#ffd479]", bad: "bg-[#ffb4a8]" }[statusTone];

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy && !requestLock.current) onOpenChange(next); }}>
      <DialogContent
        dir="ltr"
        lang="en"
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(47.5rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
          <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">
              {workspace ? "Record payment" : "Mark as paid"}
            </DialogTitle>
            <DialogDescription className="sr-only">Record how and when the money arrived.</DialogDescription>
          </header>

          <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
            {single ? (
              <div className="flex items-center gap-3">
                <PartyAvatar name={single.partyName} phone={single.phone} className="size-11" />
                <div className="min-w-0">
                  <p className="break-words text-base font-semibold leading-tight">{displayName(single.partyName)}</p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-white/80">{single.referenceNo}</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <div aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[15px] font-bold text-[#1d2b24]">{targets.length}</div>
                <div className="min-w-0">
                  <p className="text-base font-semibold leading-tight">{targets.length} receivables</p>
                  <p className="mt-0.5 text-[13px] text-white/80">Paid in one go</p>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1 rounded-2xl bg-white/10 px-4 py-3.5">
              <span className="text-[13.5px] text-white/85">Outstanding</span>
              <span className="whitespace-nowrap text-lg font-semibold tabular-nums">PKR {fmt(totalOutstanding)}</span>
            </div>

            <div>
              {single ? (
                <>
                  <label htmlFor="confirm-payment-amount" className="mb-2.5 block text-[13px] font-semibold">{isWaiver ? "Amount waived" : "Amount received"}</label>
                  <div className="flex items-baseline gap-2.5 border-b-2 border-white/35 pb-2 focus-within:border-[var(--color-lime)]">
                    <span className="text-base font-semibold text-white/80">PKR</span>
                    <AmountField
                      id="confirm-payment-amount"
                      label={isWaiver ? "Amount waived" : "Amount received"}
                      value={primaryOf(single.id)}
                      invalid={Boolean(amountErrors[single.id])}
                      onChange={(amount) => (isWaiver ? setAdjustments : setAmounts)((prev) => ({ ...prev, [single.id]: amount }))}
                      className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[34px] font-semibold tracking-tight tabular-nums text-white outline-none placeholder:text-white/45"
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="mb-2.5 text-[13px] font-semibold">{isWaiver ? "Amount waived" : "Amount received"}</p>
                  <ul className="scrollbar-hide -mx-1 flex max-h-52 flex-col gap-2 overflow-y-auto px-1">
                    {targets.map((t) => (
                      <li key={t.id} className="rounded-xl bg-white/10 p-3">
                        <label htmlFor={isWaiver ? `confirm-payment-adjust-${t.id}` : `confirm-payment-amount-${t.id}`} className="block">
                          <span className="block break-words text-[13px] font-semibold leading-snug">{displayName(t.partyName)}</span>
                          <span className="block text-xs tabular-nums text-white/75">{t.referenceNo} · PKR {fmt(t.outstanding)}</span>
                        </label>
                        {isWaiver ? null : (
                          <div className="mt-2 flex items-baseline gap-2 border-b border-white/35 pb-1 focus-within:border-[var(--color-lime)]">
                            <span className="text-xs font-semibold text-white/75">{settlement === "discount" ? "Received" : "PKR"}</span>
                            {settlement === "discount" ? <span className="text-xs font-semibold text-white/75">PKR</span> : null}
                            <AmountField
                              id={`confirm-payment-amount-${t.id}`}
                              label={`Amount received for ${t.referenceNo}`}
                              value={amounts[t.id] ?? 0}
                              invalid={Boolean(amountErrors[t.id])}
                              onChange={(amount) => setAmounts((prev) => ({ ...prev, [t.id]: amount }))}
                              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-lg font-semibold tabular-nums text-white outline-none placeholder:text-white/45"
                            />
                          </div>
                        )}
                        {isPlainPayment ? null : (
                          <div className="mt-2 flex items-baseline gap-2 border-b border-white/35 pb-1 focus-within:border-[var(--color-lime)]">
                            <span className="text-xs font-semibold text-white/75">{isWaiver ? "Waive" : "Discount"}</span>
                            <span className="text-xs font-semibold text-white/75">PKR</span>
                            <AmountField
                              id={`confirm-payment-adjust-${t.id}`}
                              label={`${isWaiver ? "Amount waived" : "Discount given"} for ${t.referenceNo}`}
                              value={adjustments[t.id] ?? 0}
                              invalid={Boolean(amountErrors[t.id])}
                              onChange={(amount) => applyDiscount(t.id, amount)}
                              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-lg font-semibold tabular-nums text-white outline-none placeholder:text-white/45"
                            />
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            {allowSettlement ? (
              <div className="flex flex-col gap-3">
                <div>
                  <label htmlFor="confirm-payment-settlement" className="mb-2 block text-[13px] font-semibold">Settlement</label>
                  <ErpDropdown
                    id="confirm-payment-settlement"
                    aria-label="Settlement"
                    value={settlement}
                    options={SETTLEMENT_OPTIONS.map((option) => ({ value: option.value, label: option.label, description: option.description }))}
                    onChange={(value) => {
                      const next = SETTLEMENT_KINDS.find((kind) => kind === value);
                      if (next) setSettlement(next);
                    }}
                    matchTriggerWidth
                    className="h-12 w-full rounded-[14px] border-white/40 bg-white/10 px-3.5 text-[15px] font-semibold text-white shadow-none hover:bg-white/15 data-popup-open:bg-white/15 focus-visible:border-[var(--color-lime)] focus-visible:ring-[var(--color-lime)]/40 [&_svg]:text-white"
                  />
                </div>
                {single && settlement === "discount" ? (
                  <div>
                    <label htmlFor="confirm-payment-discount" className="mb-2 block text-[13px] font-semibold">Discount given</label>
                    <div className="flex items-baseline gap-2.5 border-b-2 border-white/35 pb-2 focus-within:border-[var(--color-lime)]">
                      <span className="text-base font-semibold text-white/80">PKR</span>
                      <AmountField
                        id="confirm-payment-discount"
                        label="Discount given"
                        value={adjustments[single.id] ?? 0}
                        invalid={Boolean(amountErrors[single.id])}
                        onChange={(amount) => applyDiscount(single.id, amount)}
                        className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[26px] font-semibold tracking-tight tabular-nums text-white outline-none placeholder:text-white/45"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-col gap-3 md:mt-auto">
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={fullActive} className={chip(fullActive)} onClick={() => setAll(1)}>Full balance</button>
                <button type="button" aria-pressed={halfActive} className={chip(halfActive)} onClick={() => setAll(0.5)}>Half</button>
              </div>
              <div
                role="progressbar"
                aria-label="Share of outstanding balance received"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pct)}
                className="h-2.5 overflow-hidden rounded-full bg-white/15"
              >
                <div className="h-full rounded-full bg-[var(--color-lime-strong)] transition-[width] duration-200" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex items-start gap-2.5">
                <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", dotClass)} />
                <p role="status" className="text-[13.5px] leading-snug">{statusText}</p>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-white/20 pt-3">
                <span className="min-w-0 text-[13px] text-white/80">Balance after payment</span>
                <span className="shrink-0 whitespace-nowrap text-[15px] font-semibold tabular-nums">PKR {fmt(hasOver ? totalOutstanding : remaining)}</span>
              </div>
            </div>
          </aside>

          <div className="scrollbar-hide flex min-h-0 flex-col gap-5 px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8 md:pb-2 md:pt-6">
            <div role="group" aria-labelledby="confirm-payment-method" hidden={isWaiver}>
              <span id="confirm-payment-method" className={LABEL}>Payment method</span>
              <div className="grid grid-cols-2 gap-2.5">
                {METHOD_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const active = method === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => { setMethod(option.value); if (option.value !== "bank_transfer") setBankTransferSource(""); }}
                      className={cn(
                        "flex h-[52px] items-center gap-3 rounded-[14px] border px-4 text-sm font-semibold transition-colors",
                        FOCUS_RING,
                        active ? cn("text-[var(--color-forest)] dark:text-foreground", CHOICE_ON) : "border-border bg-card hover:bg-[var(--color-field)]",
                      )}
                    >
                      <Icon className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                      <span className="whitespace-nowrap">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {method === "bank_transfer" && !isWaiver ? (
              <div role="group" aria-labelledby="confirm-payment-account">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span id="confirm-payment-account" className={cn(LABEL, "mb-0")}>Deposited to</span>
                  <Link
                    href="/settings/company#bank-details"
                    className="text-xs font-semibold text-[var(--color-forest)] underline-offset-2 hover:underline dark:text-[var(--color-lime)]"
                  >
                    Manage in My Company
                  </Link>
                </div>
                {accounts === null ? (
                  <div role="status" aria-label="Loading bank accounts" className="overflow-hidden rounded-[14px] border border-border">
                    {[0, 1].map((index) => <div key={index} className={cn("flex items-center gap-3 bg-card px-4 py-3.5", index > 0 && "border-t border-border")}>
                      <CollectionsBone className="size-9 shrink-0 rounded-full" />
                      <div className="flex-1 space-y-1.5"><CollectionsBone className="h-3 w-2/5" /><CollectionsBone className="h-2.5 w-3/5" /></div>
                    </div>)}
                  </div>
                ) : accounts.length === 0 ? (
                  <div className="flex flex-col gap-1.5 rounded-[14px] border border-dashed border-border bg-card px-4 py-4 text-sm">
                    <span className="font-medium text-foreground">No bank accounts saved</span>
                    <span className="text-muted-foreground">
                      Add up to {MAX_COMPANY_BANK_ACCOUNTS} in{" "}
                      <Link href="/settings/company#bank-details" className="font-semibold text-[var(--color-forest)] underline-offset-2 hover:underline dark:text-[var(--color-lime)]">My Company</Link>{" "}
                      to pick where the money was deposited.
                    </span>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-[14px] border border-border">
                    {accounts.map((account, index) => {
                      const wallet = /easypaisa|jazzcash|sadapay|nayapay/i.test(account.bankName);
                      const Icon = wallet ? Smartphone : Landmark;
                      const active = selectedAccount?.id === account.id;
                      const detail = [account.accountTitle, account.accountNumber || account.iban].filter(Boolean).join(" · ");
                      return (
                        <button
                          key={account.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setBankTransferSource(account.id)}
                          className={cn(
                            "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-[var(--color-forest)]",
                            index > 0 && "border-t border-border",
                            active ? "bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))]" : "bg-card hover:bg-[var(--color-field)]",
                          )}
                        >
                          <Icon className={cn("size-5 shrink-0", active ? "text-[var(--color-forest)] dark:text-foreground" : "text-muted-foreground")} strokeWidth={1.8} aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold leading-tight">{account.bankName}</span>
                              {accounts.length > 1 && index === 0 ? (
                                <span className="shrink-0 rounded-full bg-[color-mix(in_oklab,var(--color-forest)_12%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-forest)] dark:bg-white/15 dark:text-[var(--color-lime)]">
                                  Primary
                                </span>
                              ) : null}
                            </span>
                            <span dir="ltr" className="mt-0.5 block truncate text-left text-[12.5px] leading-snug text-muted-foreground">{detail}</span>
                          </span>
                          <span aria-hidden="true" className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", active ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "border-[#8c938c]")}>
                            {active ? <Check className="size-3" strokeWidth={3} /> : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="confirm-payment-date" className={LABEL}>Payment date</label>
                <DatePickerField
                  id="confirm-payment-date"
                  value={paidOn}
                  onChange={setPaidOn}
                  futureYears={1}
                  className="h-12 rounded-[14px] bg-[var(--color-field)] px-3.5 text-[15px] font-medium"
                />
                <div className="mt-2.5 flex gap-2">
                  <button type="button" aria-pressed={paidOn === today} className={pill(paidOn === today)} onClick={() => setPaidOn(today)}>Today</button>
                  <button type="button" aria-pressed={paidOn === yesterday} className={pill(paidOn === yesterday)} onClick={() => setPaidOn(yesterday)}>Yesterday</button>
                </div>
              </div>
              <div hidden={isWaiver}>
                <label htmlFor="confirm-payment-reference" className={LABEL}>
                  {referenceCopy.label}
                  <span className="ms-1.5 text-[12.5px] font-medium text-muted-foreground">Optional</span>
                </label>
                <Input
                  id="confirm-payment-reference"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder={referenceCopy.placeholder}
                  autoComplete="off"
                  className={FIELD}
                />
              </div>
            </div>

            <div>
              {noteOpen ? (
                <>
                  <label htmlFor="confirm-payment-notes" className={LABEL}>
                    Audit note
                    <span className="ms-1.5 text-[12.5px] font-medium text-muted-foreground">Optional</span>
                  </label>
                  <Textarea
                    id="confirm-payment-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Received via company account, or a partial instalment"
                    className="min-h-[88px] rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] shadow-none"
                  />
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setNoteOpen(true)}
                  className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-[var(--color-forest)] hover:underline dark:text-[var(--color-lime)]", FOCUS_RING)}
                >
                  <Plus className="size-[18px]" strokeWidth={2} aria-hidden="true" />
                  Add an audit note
                </button>
              )}
            </div>
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
            <Button variant="outline" className="h-12 rounded-[14px] px-5 text-[15px] font-semibold" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              className={cn(workspace ? RECEIVABLE_WORKSPACE_ACTION_BTN : ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
              disabled={!valid || busy}
              onClick={() => void handleConfirm()}
            >
              <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
              {busy
                ? "Saving…"
                : isPartial
                  ? (isPlainPayment ? "Record partial payment" : "Record partial settlement")
                  : (isWaiver ? "Confirm waiver" : isPlainPayment ? "Confirm payment" : "Confirm discount")}
            </Button>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
