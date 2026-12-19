"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  FileText,
  RotateCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import { cn } from "@/lib/utils";
import type {
  TestChatCustomerContext,
  TestChatCustomerOption,
  TestChatSimulatedPayment,
} from "@/lib/whatsapp/ai/test-chat-suggestions";

export function customerAvatarSeed(customer: TestChatCustomerContext): {
  seed: string;
  label: string;
} {
  if (customer.mode === "real") {
    const digits = customer.phone.replace(/\D/g, "");
    return {
      seed: digits || customer.partyId || customer.name || "real-customer",
      label: customer.name,
    };
  }
  if (customer.mode === "sample") {
    return {
      seed: "sandbox-sample-receivable-50000",
      label: "Demo Receivable",
    };
  }
  return {
    seed: "generic-sandbox-visitor",
    label: "Generic visitor",
  };
}

function optionAvatarSeed(opt: TestChatCustomerOption): string {
  const digits = opt.contactPhone.replace(/\D/g, "");
  return digits || opt.partyId || opt.partyName || opt.key;
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-PK")}`;
}

export function WhatsAppCustomerSimulatorCard({
  apiBase,
  value,
  simulatedPayments,
  onChange,
}: {
  apiBase: string;
  value: TestChatCustomerContext;
  simulatedPayments?: readonly TestChatSimulatedPayment[];
  onChange: (next: TestChatCustomerContext) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<TestChatCustomerOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadCustomers = useCallback(
    async (force = false) => {
      if (!force && (loading || options !== null)) return;
      setLoading(true);
      setLoadFailed(false);
      try {
        const res = await fetch(`${apiBase}/knowledge/test-customers`, {
          cache: "no-store",
        });
        if (!res.ok) {
          setLoadFailed(true);
          return;
        }
        const rows = (await res.json()) as TestChatCustomerOption[];
        setOptions(Array.isArray(rows) ? rows : []);
      } catch {
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    },
    [apiBase, loading, options],
  );

  useEffect(() => {
    if (!open) return;
    void loadCustomers(false);
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [loadCustomers, open]);

  // Backfill open invoice summary when an active real customer was restored without it
  useEffect(() => {
    if (value.mode !== "real" || value.totalOutstanding !== undefined || !options) return;
    const match = options.find(
      (opt) => opt.partyId === value.partyId && opt.contactPhone === value.phone,
    );
    if (!match) return;
    onChange({
      mode: "real",
      partyId: match.partyId,
      phone: match.contactPhone,
      name: match.partyName,
      openCount: match.openCount,
      totalOutstanding: match.totalOutstanding,
      invoices: match.invoices,
    });
  }, [onChange, options, value]);

  const avatar = useMemo(() => {
    const base = customerAvatarSeed(value);
    if (value.mode === "sample") {
      return { seed: base.seed, label: t("ai.testChat.sampleCustomerName") };
    }
    if (value.mode === "none") {
      return { seed: base.seed, label: t("ai.testChat.genericShort") };
    }
    return base;
  }, [t, value]);

  const normalizedQuery = query.trim().toLowerCase();

  const showGenericOption =
    !normalizedQuery ||
    t("ai.testChat.genericShort").toLowerCase().includes(normalizedQuery) ||
    t("ai.testChat.simulateGeneric").toLowerCase().includes(normalizedQuery) ||
    t("ai.testChat.genericDesc").toLowerCase().includes(normalizedQuery);

  const showSampleOption =
    !normalizedQuery ||
    t("ai.testChat.sampleCustomerName").toLowerCase().includes(normalizedQuery) ||
    t("ai.testChat.simulateSample").toLowerCase().includes(normalizedQuery) ||
    "inv-test-001".includes(normalizedQuery) ||
    "50000".includes(normalizedQuery.replace(/,/g, ""));

  const filteredRealCustomers = useMemo(() => {
    if (!options) return [];
    if (!normalizedQuery) return options;
    return options.filter((opt) => {
      if (opt.partyName.toLowerCase().includes(normalizedQuery)) return true;
      if (opt.contactPhone.toLowerCase().includes(normalizedQuery)) return true;
      return opt.invoices.some((inv) =>
        inv.invoiceNo.toLowerCase().includes(normalizedQuery),
      );
    });
  }, [normalizedQuery, options]);

  const primaryName =
    value.mode === "real"
      ? value.name
      : value.mode === "sample"
        ? t("ai.testChat.sampleCustomerName")
        : t("ai.testChat.genericShort");

  const balanceBadge = useMemo(() => {
    if (value.mode === "none") return null;
    const payments = simulatedPayments ?? [];
    if (value.mode === "sample") {
      const base = value.amount ?? 50_000;
      const sampleInv = (value.invoiceNo ?? "INV-TEST-001").trim().toLowerCase();
      const paid = payments
        .filter(
          (p) =>
            p.receivableId === "sample-receivable" ||
            p.invoiceNo.trim().toLowerCase() === sampleInv,
        )
        .reduce((sum, p) => sum + p.amount, 0);
      return formatPkr(Math.max(0, base - paid));
    }
    if (typeof value.totalOutstanding === "number") {
      const knownIds = new Set((value.invoices ?? []).map((inv) => inv.id));
      const knownInvoices = new Set(
        (value.invoices ?? []).map((inv) => inv.invoiceNo.trim().toLowerCase()),
      );
      const paid = payments
        .filter((p) => {
          if (knownIds.size === 0 && knownInvoices.size === 0) {
            return p.receivableId !== "sample-receivable";
          }
          return (
            knownIds.has(p.receivableId) ||
            knownInvoices.has(p.invoiceNo.trim().toLowerCase())
          );
        })
        .reduce((sum, p) => sum + p.amount, 0);
      return formatPkr(Math.max(0, value.totalOutstanding - paid));
    }
    return null;
  }, [simulatedPayments, value]);

  const secondaryLine = useMemo(() => {
    if (value.mode === "none") {
      return t("ai.testChat.genericDesc");
    }
    if (value.mode === "sample") {
      return `${value.invoiceNo ?? "INV-TEST-001"} · +92 300 0000000`;
    }
    const parts: string[] = [];
    if (value.phone) parts.push(value.phone);
    if (value.invoices && value.invoices.length > 0) {
      const invLabel = value.invoices
        .slice(0, 2)
        .map((inv) => inv.invoiceNo)
        .join(", ");
      const extra = value.invoices.length > 2 ? ` +${value.invoices.length - 2}` : "";
      parts.push(`${invLabel}${extra}`);
    } else if (typeof value.openCount === "number" && value.openCount > 0) {
      parts.push(
        `${value.openCount} ${
          value.openCount === 1
            ? t("ai.testChat.openInvoiceSingular")
            : t("ai.testChat.openInvoicePlural")
        }`,
      );
    }
    return parts.join(" · ");
  }, [t, value]);

  const isActivePersona = value.mode !== "none";

  return (
    <div ref={rootRef} className="relative">
      {/* Pinned Top Customer Simulator Card */}
      <div
        className={cn(
          "flex items-center gap-2 rounded-2xl border px-2.5 py-2 backdrop-blur-md transition-[border-color,box-shadow,background-color] duration-150",
          isActivePersona
            ? "border-[#00A884]/35 bg-white/95 shadow-[0_2px_10px_rgba(0,168,132,0.10)] dark:border-[#00A884]/40 dark:bg-[#1F2C34]/95"
            : "border-black/[0.08] bg-white/92 shadow-[0_2px_8px_rgba(11,20,26,0.08)] dark:border-white/10 dark:bg-[#1F2C34]/92",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="listbox"
          className="flex min-w-0 flex-1 items-center gap-2.5 text-start focus-visible:outline-none"
        >
          <WhatsAppContactAvatar
            seed={avatar.seed}
            label={avatar.label}
            size={36}
            className="size-9 ring-1 ring-black/10 dark:ring-white/15"
          />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#667781] dark:text-[#8696A0]">
                {t("ai.testChat.simulatingAs")}
              </span>
              {balanceBadge && (
                <span className="inline-flex items-center rounded-full bg-[#E7FCE3] px-1.5 py-[1px] text-[10px] font-semibold tabular-nums text-[#005C4B] dark:bg-[#005C4B]/55 dark:text-emerald-200">
                  {balanceBadge}
                </span>
              )}
            </div>
            <p className="truncate text-[13px] font-semibold leading-snug text-[#111B21] dark:text-[#E9EDEF]">
              {primaryName}
            </p>
            {secondaryLine && (
              <p className="truncate text-[11px] leading-tight text-[#667781] dark:text-[#8696A0]">
                {secondaryLine}
              </p>
            )}
          </div>
        </button>

        {/* Quick Reset + Switch Trigger */}
        <div data-chat-capture-hide className="flex shrink-0 items-center gap-1">
          {isActivePersona && (
            <button
              type="button"
              onClick={() => {
                onChange({ mode: "none" });
                setOpen(false);
              }}
              aria-label={t("ai.testChat.simulateGeneric")}
              title={t("ai.testChat.simulateGeneric")}
              className="inline-flex size-6 items-center justify-center rounded-full text-[#667781] transition hover:bg-black/[0.06] hover:text-[#111B21] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884] dark:text-[#8696A0] dark:hover:bg-white/10 dark:hover:text-[#E9EDEF]"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-haspopup="listbox"
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884]",
              open
                ? "border-[#00A884]/45 bg-[#E7FCE3] text-[#005C4B] dark:border-[#00A884]/50 dark:bg-[#005C4B]/50 dark:text-emerald-200"
                : "border-black/10 bg-[#F0F2F5] text-[#111B21] hover:bg-[#E7E9ED] dark:border-white/10 dark:bg-white/10 dark:text-[#E9EDEF] dark:hover:bg-white/15",
            )}
          >
            <span>{t("ai.testChat.switchCustomer")}</span>
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 transition-transform duration-150",
                open && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Expandable Customer Picker Overlay */}
      {open && (
        <div
          data-chat-capture-hide
          role="listbox"
          aria-label={t("ai.testChat.simulateCustomer")}
          className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_12px_32px_rgba(11,20,26,0.16)] dark:border-white/10 dark:bg-[#233138]"
        >
          {/* Search + Refresh Bar */}
          <div className="flex items-center gap-1.5 border-b border-black/[0.06] bg-[#F7F8FA] px-2.5 py-2 dark:border-white/[0.06] dark:bg-[#1B272E]">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#202C33]">
              <Search
                className="size-3.5 shrink-0 text-[#667781] dark:text-[#8696A0]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                dir="auto"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("ai.testChat.searchCustomerPlaceholder")}
                className="w-full min-w-0 bg-transparent text-[12px] text-[#111B21] placeholder:text-[#667781] focus:outline-none dark:text-[#E9EDEF] dark:placeholder:text-[#8696A0]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[#667781] hover:bg-black/8 dark:text-[#8696A0] dark:hover:bg-white/10"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadCustomers(true)}
              disabled={loading}
              aria-label="Refresh customers"
              title="Refresh"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#54656F] transition hover:bg-black/[0.04] disabled:opacity-50 dark:border-white/10 dark:bg-[#202C33] dark:text-[#D1D7DB] dark:hover:bg-white/10"
            >
              <RotateCw
                className={cn("size-3.5", loading && "animate-spin")}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Scrollable List */}
          <div className="wa-scrollbar-thin max-h-[min(260px,46dvh)] overflow-y-auto py-1">
            {(showGenericOption || showSampleOption) && (
              <div className="px-1.5 py-1">
                {showGenericOption && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={value.mode === "none"}
                    onClick={() => {
                      onChange({ mode: "none" });
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-start transition",
                      value.mode === "none"
                        ? "bg-[#E7FCE3]/85 dark:bg-[#005C4B]/35"
                        : "hover:bg-[#F0F2F5] dark:hover:bg-white/[0.06]",
                    )}
                  >
                    <WhatsAppContactAvatar
                      seed="generic-sandbox-visitor"
                      label={t("ai.testChat.genericShort")}
                      size={36}
                      className="size-9 ring-1 ring-black/8 dark:ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                        {t("ai.testChat.genericShort")}
                      </p>
                      <p className="truncate text-[11px] text-[#667781] dark:text-[#8696A0]">
                        {t("ai.testChat.genericDesc")}
                      </p>
                    </div>
                    {value.mode === "none" && (
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#00A884] text-white">
                        <Check className="size-3 stroke-[2.75]" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                )}

                {showSampleOption && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={value.mode === "sample"}
                    onClick={() => {
                      onChange({
                        mode: "sample",
                        amount: 50_000,
                        invoiceNo: "INV-TEST-001",
                      });
                      setOpen(false);
                    }}
                    className={cn(
                      "mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-start transition",
                      value.mode === "sample"
                        ? "bg-[#E7FCE3]/85 dark:bg-[#005C4B]/35"
                        : "hover:bg-[#F0F2F5] dark:hover:bg-white/[0.06]",
                    )}
                  >
                    <WhatsAppContactAvatar
                      seed="sandbox-sample-receivable-50000"
                      label={t("ai.testChat.sampleCustomerName")}
                      size={36}
                      className="size-9 ring-1 ring-black/8 dark:ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[12.5px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                          {t("ai.testChat.sampleCustomerName")}
                        </p>
                        <span className="shrink-0 rounded-full bg-[#E7FCE3] px-1.5 py-[1px] text-[10px] font-semibold tabular-nums text-[#005C4B] dark:bg-[#005C4B]/55 dark:text-emerald-200">
                          PKR 50,000
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-[#667781] dark:text-[#8696A0]">
                        INV-TEST-001 · {t("ai.testChat.simulateSampleDesc")}
                      </p>
                    </div>
                    {value.mode === "sample" && (
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#00A884] text-white">
                        <Check className="size-3 stroke-[2.75]" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Divider + Real Customers Heading */}
            <div className="mt-0.5 border-t border-black/[0.06] px-3 pt-2 pb-1 dark:border-white/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#667781] dark:text-[#8696A0]">
                  {t("ai.testChat.simulateRealHeading")}
                </span>
                {options && options.length > 0 && (
                  <span className="text-[10.5px] font-medium tabular-nums text-[#667781] dark:text-[#8696A0]">
                    {filteredRealCustomers.length}
                  </span>
                )}
              </div>
            </div>

            <div className="px-1.5 pb-1">
              {loading && options === null ? (
                <div className="space-y-1.5 px-2 py-1.5">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-2.5 py-1">
                      <div className="size-9 shrink-0 animate-pulse rounded-full bg-[#E9EDEF] dark:bg-white/10" />
                      <div className="flex-1 space-y-1.5">
                        <div className="h-3 w-36 animate-pulse rounded bg-[#E9EDEF] dark:bg-white/10" />
                        <div className="h-2.5 w-48 animate-pulse rounded bg-[#F0F2F5] dark:bg-white/[0.06]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : loadFailed && options === null ? (
                <div className="px-2 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => void loadCustomers(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F2F5] px-3 py-1 text-[11.5px] font-medium text-[#111B21] hover:bg-[#E7E9ED] dark:bg-white/10 dark:text-[#E9EDEF]"
                  >
                    <RotateCw className="size-3" aria-hidden="true" />
                    <span>{t("ai.testChat.retry")}</span>
                  </button>
                </div>
              ) : options && options.length === 0 ? (
                <p className="px-3 py-3 text-center text-[11.5px] text-[#667781] dark:text-[#8696A0]">
                  {t("ai.testChat.simulateNoOpen")}
                </p>
              ) : filteredRealCustomers.length === 0 ? (
                <p className="px-3 py-3 text-center text-[11.5px] text-[#667781] dark:text-[#8696A0]">
                  {t("ai.testChat.noMatchingCustomers")}
                </p>
              ) : (
                filteredRealCustomers.map((opt) => {
                  const selected =
                    value.mode === "real" &&
                    value.partyId === opt.partyId &&
                    value.phone === opt.contactPhone;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChange({
                          mode: "real",
                          partyId: opt.partyId,
                          phone: opt.contactPhone,
                          name: opt.partyName,
                          openCount: opt.openCount,
                          totalOutstanding: opt.totalOutstanding,
                          invoices: opt.invoices,
                        });
                        setOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-xl px-2 py-2 text-start transition",
                        selected
                          ? "bg-[#E7FCE3]/85 dark:bg-[#005C4B]/35"
                          : "hover:bg-[#F0F2F5] dark:hover:bg-white/[0.06]",
                      )}
                    >
                      <WhatsAppContactAvatar
                        seed={optionAvatarSeed(opt)}
                        label={opt.partyName}
                        size={36}
                        className="mt-0.5 size-9 ring-1 ring-black/8 dark:ring-white/10"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[12.5px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                            {opt.partyName}
                          </p>
                          <span className="shrink-0 rounded-full bg-[#E7FCE3] px-1.5 py-[1px] text-[10px] font-semibold tabular-nums text-[#005C4B] dark:bg-[#005C4B]/55 dark:text-emerald-200">
                            {formatPkr(opt.totalOutstanding)}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[#667781] dark:text-[#8696A0]">
                          {opt.contactPhone} · {opt.openCount}{" "}
                          {opt.openCount === 1
                            ? t("ai.testChat.openInvoiceSingular")
                            : t("ai.testChat.openInvoicePlural")}
                        </p>
                        {opt.invoices.length > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {opt.invoices.slice(0, 3).map((inv) => (
                              <span
                                key={inv.id}
                                className="inline-flex items-center gap-1 rounded-md bg-[#F0F2F5] px-1.5 py-[1px] text-[10px] font-medium tabular-nums text-[#54656F] dark:bg-white/10 dark:text-[#D1D7DB]"
                              >
                                <FileText className="size-2.5 shrink-0 opacity-75" aria-hidden="true" />
                                <span>{inv.invoiceNo}</span>
                              </span>
                            ))}
                            {opt.invoices.length > 3 && (
                              <span className="text-[10px] font-medium text-[#667781] dark:text-[#8696A0]">
                                +{opt.invoices.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      {selected && (
                        <span className="mt-2 grid size-5 shrink-0 place-items-center rounded-full bg-[#00A884] text-white">
                          <Check className="size-3 stroke-[2.75]" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Sandbox Read-Only Footer */}
          <div className="flex items-center gap-1.5 border-t border-black/[0.06] bg-[#F7F8FA] px-3 py-1.5 text-[10.5px] text-[#667781] dark:border-white/[0.06] dark:bg-[#1B272E] dark:text-[#8696A0]">
            <ShieldCheck className="size-3.5 shrink-0 text-[#00A884]" aria-hidden="true" />
            <span className="truncate">{t("ai.testChat.paymentSandboxNote")}</span>
          </div>
        </div>
      )}
    </div>
  );
}
