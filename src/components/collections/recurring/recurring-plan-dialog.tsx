"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  Check,
  FileText,
  Mail,
  Minus,
  PenLine,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  User,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { saveRecurringPlan } from "@/actions/collections-recurring";
import type { PartyRecord } from "@/actions/parties";
import { PartyAvatar } from "@/components/collections/party-avatar";
import {
  PreviousBalanceEditor,
  draftsFromPreviousBalance,
  previousBalanceItemsFromDrafts,
  sumPreviousBalanceDrafts,
  type PreviousBalanceRowDraft,
} from "@/components/collections/previous-balance-editor";
import { validatePreviousBalanceItems } from "@/lib/collections/previous-balance";
import { cleanRecurringPlanTemplateId } from "@/lib/collections/templates";
import { PartySelectField } from "@/components/party-select-field";
import { ERP_FOREST_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { ServiceChipPicker } from "@/components/collections/service-chip-picker";
import { DatePickerField } from "@/components/date-picker-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ErpDropdown, type ErpDropdownOption } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  matchRecurringCustomer,
  newPartyFromDraft,
  planDefaultsFromDraft,
  type RecurringPlanDraft,
} from "@/lib/collections/recurring/plan-draft";
import type {
  RecurringCatalogServiceOption,
  RecurringCustomerOption,
  RecurringNewPartyInput,
  RecurringPlanInput,
  RecurringPlanRow,
} from "@/lib/collections/recurring/types";
import { WHATSAPP_ICON_PATH } from "@/lib/collections/branding-contact";
import { addMonths, effectiveBillingDateForMonth } from "@/lib/collections/recurring/schedule";
import { computeSalePlanTotals } from "@/lib/collections/recurring/validation";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RecurringInvoiceMode, RecurringPlanStatus, RecurringPostingBehavior } from "@/types/database";

/** Invoice templates offered on a recurring collections plan. Not saved on the plan yet. */
const PLAN_TEMPLATE_OPTIONS = [
  { id: "description", label: "Description" },
  { id: "minimal", label: "Minimal" },
] as const;

type SaleLineState = {
  key: string;
  itemId: string;
  itemName: string;
  description: string;
  hsCode: string;
  uomCode: string;
  qty: string;
  rate: string;
  taxRate: string;
  saleType: string;
};

const BILLING_DAY_OPTIONS: ErpDropdownOption[] = [
  ...Array.from({ length: 28 }, (_, i) => {
    const d = i + 1;
    const mod100 = d % 100;
    const suffix =
      mod100 >= 11 && mod100 <= 13
        ? "th"
        : d % 10 === 1
          ? "st"
          : d % 10 === 2
            ? "nd"
            : d % 10 === 3
              ? "rd"
              : "th";
    return { value: String(d), label: `${d}${suffix} of month` };
  }),
  { value: "last", label: "Last day of month" },
];

const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
const CHOICE_ON =
  "border-[var(--color-forest)] bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] text-[var(--color-forest)] shadow-[inset_0_0_0_1px_var(--color-forest)] dark:text-foreground";
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function formatLongDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTH_SHORT[m - 1] ?? ""} ${y}`;
}

/** First day of the month after `today`, as YYYY-MM-DD. */
function firstOfNextMonth(today: string): string {
  return `${addMonths(today.slice(0, 7), 1)}-01`;
}

/** Next billing dates for the plan as it is being edited (does not know which months already ran). */
function upcomingBillingDates(
  startDate: string,
  endDate: string,
  billingDayChoice: string,
  today: string,
  count: number,
): string[] {
  if (!startDate) return [];
  const isLast = billingDayChoice === "last";
  const plan = {
    startDate,
    endDate: endDate || null,
    billingDay: isLast ? 1 : Number(billingDayChoice) || 1,
    isLastDayOfMonth: isLast,
    status: "active" as const,
  };
  const out: string[] = [];
  let ym = (startDate > today ? startDate : today).slice(0, 7);
  for (let i = 0; i < 36 && out.length < count; i += 1) {
    const date = effectiveBillingDateForMonth(plan, ym);
    if (date && date >= today) out.push(date);
    ym = addMonths(ym, 1);
  }
  return out;
}

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  // A leading zero before another digit is dropped, so typing "0" then "5000" stores 5000, not 05000.
  const normalize = (intDigits: string) => intDigits.replace(/^0+(?=\d)/, "");
  if (dotIdx === -1) return normalize(cleaned);
  return `${normalize(cleaned.slice(0, dotIdx))}.${cleaned.slice(dotIdx + 1).replace(/\./g, "")}`;
}

function formatGroupedAmount(raw: string): string {
  if (!raw) return "";
  const [intPart = "", decPart] = raw.split(".");
  const cleanInt = intPart.replace(/^0+(?=\d)/, "");
  const formattedInt = cleanInt ? Number(cleanInt).toLocaleString("en-PK") : intPart === "0" ? "0" : "";
  return decPart !== undefined ? `${formattedInt || "0"}.${decPart}` : formattedInt;
}

function emptySaleLine(svc?: RecurringCatalogServiceOption): SaleLineState {
  return {
    key: crypto.randomUUID(),
    itemId: svc?.id ?? "",
    itemName: svc?.name ?? "",
    description: svc?.name ?? "",
    hsCode: svc?.hsCode ?? "",
    uomCode: svc?.uomCode ?? "pcs",
    qty: "1",
    rate: svc && svc.saleRate > 0 ? String(svc.saleRate) : "",
    taxRate: svc ? String(svc.taxRate ?? 18) : "18",
    saleType: "Services",
  };
}

/** Dropdown value for the customer typed on the receivable form, before it exists as a customer. */
const NEW_PARTY_VALUE = "__new_party__";

export function RecurringPlanDialog({
  open,
  onOpenChange,
  editing,
  draft = null,
  today,
  customers,
  catalogServices,
  collectionServiceSuggestions,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: RecurringPlanRow | null;
  /** Pre-fill for a new plan, from the receivable form's "Bill every month?" hand-off. */
  draft?: RecurringPlanDraft | null;
  today: string;
  customers: RecurringCustomerOption[];
  catalogServices: RecurringCatalogServiceOption[];
  collectionServiceSuggestions: string[];
  onSaved: () => void;
}) {
  const [invoiceMode, setInvoiceMode] = useState<RecurringInvoiceMode>("collection_receivable");
  const [partyId, setPartyId] = useState("");
  const [newParty, setNewParty] = useState<RecurringNewPartyInput | null>(null);
  const [createdCustomers, setCreatedCustomers] = useState<RecurringCustomerOption[]>([]);
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState("");
  const [billingDayChoice, setBillingDayChoice] = useState("1");
  const [status, setStatus] = useState<RecurringPlanStatus>("active");
  const [postingBehavior, setPostingBehavior] = useState<RecurringPostingBehavior>("draft");
  const [submitToFbr, setSubmitToFbr] = useState(false);
  const [sendEmailOnPost, setSendEmailOnPost] = useState(false);
  const [sendWhatsAppOnPost, setSendWhatsAppOnPost] = useState(false);
  const [saleLines, setSaleLines] = useState<SaleLineState[]>([emptySaleLine()]);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [planTemplateId, setPlanTemplateId] = useState<string>(PLAN_TEMPLATE_OPTIONS[0].id);
  const [monthlyAmountInput, setMonthlyAmountInput] = useState("");
  const [hasPrevious, setHasPrevious] = useState(false);
  const [previousBalanceRows, setPreviousBalanceRows] = useState<PreviousBalanceRowDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [endDateOpen, setEndDateOpen] = useState(false);
  const [upcomingLimit, setUpcomingLimit] = useState<1 | 2 | 3>(3);
  const asideRef = useRef<HTMLElement | null>(null);
  const asideTopRef = useRef<HTMLDivElement | null>(null);
  const asideMetaRef = useRef<HTMLDivElement | null>(null);
  const lastInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = editing ? `edit:${editing.id}` : draft ? `draft:${draft.key}` : "new";
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    setError("");
    setPlanTemplateId(PLAN_TEMPLATE_OPTIONS[0].id);
    setEndDateOpen(Boolean(editing?.endDate));
    if (editing) {
      setNewParty(null);
      setInvoiceMode(editing.invoiceMode);
      setPartyId(editing.partyId);
      setDescription(editing.description);
      setStartDate(editing.startDate || today);
      setEndDate(editing.endDate ?? "");
      setBillingDayChoice(editing.isLastDayOfMonth ? "last" : String(editing.billingDay || 1));
      setStatus(editing.status);
      setPostingBehavior(editing.postingBehavior);
      setSubmitToFbr(editing.submitToFbr);
      setSendEmailOnPost(editing.sendEmailOnPost);
      setSendWhatsAppOnPost(editing.sendWhatsAppOnPost);
      setSaleLines(
        editing.services.length
          ? editing.services.map((s) => ({
              key: s.id || crypto.randomUUID(),
              itemId: s.itemId,
              itemName: s.itemName,
              description: s.description,
              hsCode: s.hsCode,
              uomCode: s.uomCode || "pcs",
              qty: String(s.qty || 1),
              rate: String(s.rate || 0),
              taxRate: String(s.taxRate || 0),
              saleType: s.saleType || "Services",
            }))
          : [emptySaleLine(catalogServices[0])],
      );
      setSelectedServices(editing.serviceNames ?? []);
      // Legacy plans with no saved template use the company default, so nothing is highlighted.
      setPlanTemplateId(cleanRecurringPlanTemplateId(editing.templateId));
      setMonthlyAmountInput(editing.monthlyAmount > 0 ? String(editing.monthlyAmount) : "");
      const editingRefMonth =
        editing.dueMonth || editing.nextBillingDate?.slice(0, 7) || (editing.startDate || today).slice(0, 7);
      const initialPrevRows = draftsFromPreviousBalance(
        editing.previousBalanceItems,
        editing.previousBalance,
        editingRefMonth,
      );
      setHasPrevious(initialPrevRows.length > 0);
      setPreviousBalanceRows(initialPrevRows);
    } else if (draft) {
      // Receivable hand-off: same defaults as a new plan, with the receivable's customer, amount, services and start date.
      const matchedId = matchRecurringCustomer(customers, draft);
      const defaults = planDefaultsFromDraft(draft, today);
      setInvoiceMode("collection_receivable");
      setPartyId(matchedId ?? "");
      setNewParty(matchedId ? null : newPartyFromDraft(draft));
      setDescription("");
      setStartDate(defaults.startDate);
      setEndDate("");
      setBillingDayChoice(defaults.billingDayChoice);
      setStatus("active");
      setPostingBehavior("draft");
      setSubmitToFbr(false);
      setSendEmailOnPost(false);
      setSendWhatsAppOnPost(false);
      setSaleLines([emptySaleLine(catalogServices[0])]);
      setSelectedServices(draft.serviceNames);
      setMonthlyAmountInput(draft.monthlyAmount > 0 ? String(draft.monthlyAmount) : "");
      setHasPrevious(false);
      setPreviousBalanceRows([]);
    } else {
      setNewParty(null);
      setInvoiceMode("collection_receivable");
      setPartyId("");
      setDescription("");
      setStartDate(today);
      setEndDate("");
      setBillingDayChoice(String(Math.min(28, Math.max(1, Number(today.slice(8, 10)) || 1))));
      setStatus("active");
      setPostingBehavior("draft");
      setSubmitToFbr(false);
      setSendEmailOnPost(false);
      setSendWhatsAppOnPost(false);
      setSaleLines([emptySaleLine(catalogServices[0])]);
      setSelectedServices([]);
      setMonthlyAmountInput("");
      setHasPrevious(false);
      setPreviousBalanceRows([]);
    }
  }, [open, editing, draft, today, catalogServices, customers]);

  /** Customers added from this dialog, kept until the parent list reloads after save. */
  const allCustomers = useMemo<RecurringCustomerOption[]>(() => {
    const known = new Set(customers.map((c) => c.id));
    return [...customers, ...createdCustomers.filter((c) => !known.has(c.id))];
  }, [customers, createdCustomers]);

  /**
   * Parties for the shared customer picker (the same one sale invoices use, with its add-customer dialog).
   * A customer typed on the receivable form and not saved yet stays selectable as a synthetic entry.
   */
  const customerPickerParties = useMemo(() => {
    const list = allCustomers.map((c) => ({ id: c.id, kind: "customer", name: c.name, ntn: c.ntn, cnic: c.cnic, registrationType: c.registrationType }));
    return newParty && !partyId ? [{ id: NEW_PARTY_VALUE, kind: "customer", name: newParty.name }, ...list] : list;
  }, [allCustomers, newParty, partyId]);

  function handleCustomerCreated(party: PartyRecord) {
    setCreatedCustomers((previous) => (previous.some((c) => c.id === party.id) ? previous : [...previous, {
      id: party.id,
      name: party.name,
      email: party.email ?? "",
      phone: party.phone ?? "",
      ntn: party.ntn ?? "",
      cnic: party.cnic ?? "",
      registrationType: party.registrationType ?? "Registered",
    }]));
    setNewParty(null);
  }

  const serviceOptions = useMemo<ErpDropdownOption[]>(
    () =>
      catalogServices.map((s) => ({
        value: s.id,
        label: s.name,
        description: `${s.sku} · ${pkr(s.saleRate)} · Tax ${s.taxRate}%`,
      })),
    [catalogServices],
  );

  const selectedCustomer = useMemo(
    () => allCustomers.find((c) => c.id === partyId) ?? null,
    [allCustomers, partyId],
  );
  /** Customer shown in the summary and used for send-channel hints: an existing customer, or the new one about to be saved. */
  const activeParty = useMemo(() => {
    if (selectedCustomer) {
      return {
        name: selectedCustomer.name,
        phone: selectedCustomer.phone,
        email: selectedCustomer.email,
        ntn: selectedCustomer.ntn,
        isNew: false,
      };
    }
    if (!partyId && newParty) {
      return { name: newParty.name, phone: newParty.phone, email: newParty.email, ntn: "", isNew: true };
    }
    return null;
  }, [selectedCustomer, partyId, newParty]);

  const saleTotals = useMemo(
    () =>
      computeSalePlanTotals(
        saleLines.map((l) => ({
          qty: Number(l.qty) || 0,
          rate: Number(l.rate) || 0,
          taxRate: Number(l.taxRate) || 0,
        })),
      ),
    [saleLines],
  );

  const isSale = invoiceMode === "sale_invoice";
  const canDeliverOnGenerate = !isSale || postingBehavior === "post";
  const monthlyTotal = isSale ? saleTotals.monthlyAmount : Number(monthlyAmountInput.replace(/,/g, "")) || 0;
  const upcomingPrevious = !isSale && hasPrevious ? sumPreviousBalanceDrafts(previousBalanceRows) : 0;
  const upcoming = useMemo(
    () => upcomingBillingDates(startDate, endDate, billingDayChoice, today, 3),
    [startDate, endDate, billingDayChoice, today],
  );
  const previousBalanceRefMonth = upcoming[0]?.slice(0, 7) || startDate.slice(0, 7) || today.slice(0, 7);
  const visibleUpcoming = upcoming.slice(0, upcomingLimit);

  useEffect(() => {
    if (!open) return;
    const aside = asideRef.current;
    const top = asideTopRef.current;
    const meta = asideMetaRef.current;
    if (!aside || !top || !meta) return;

    const recompute = () => {
      // Only constrain on desktop two-column layout where the aside shares the modal's fixed height.
      if (window.innerWidth < 768) {
        setUpcomingLimit(3);
        return;
      }
      const styles = window.getComputedStyle(aside);
      const padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
      // Reserve space for the "Recurring invoices" label (~20px) + gaps between sections (~36px).
      const availableForRows = aside.clientHeight - padY - top.offsetHeight - meta.offsetHeight - 56;
      const rowHeight = 40;
      const next: 1 | 2 | 3 =
        availableForRows >= rowHeight * 3 ? 3 : availableForRows >= rowHeight * 2 ? 2 : 1;
      setUpcomingLimit((prev) => (prev === next ? prev : next));
    };

    recompute();
    const ro = new ResizeObserver(recompute);
    ro.observe(aside);
    ro.observe(top);
    ro.observe(meta);
    return () => ro.disconnect();
  }, [open, hasPrevious, previousBalanceRows.length, isSale, status]);
  const nextMonthStart = firstOfNextMonth(today);
  const emailOn = canDeliverOnGenerate && sendEmailOnPost;
  const whatsAppOn = canDeliverOnGenerate && sendWhatsAppOnPost;
  const fbrOn = isSale && postingBehavior === "post" && submitToFbr;
  const planStatusLine = (() => {
    if (status === "paused") return { tone: "part" as const, text: "Paused. No invoices until resumed." };
    if (status === "cancelled") return { tone: "bad" as const, text: "Cancelled. No further invoices." };
    if (isSale && postingBehavior === "draft") {
      return { tone: "ok" as const, text: "Saved as draft for review." };
    }
    const steps = [isSale ? "Post" : "Create", fbrOn ? "FBR" : "", emailOn ? "Email" : "", whatsAppOn ? "WhatsApp" : ""].filter(Boolean);
    return { tone: "ok" as const, text: steps.join(" · ") };
  })();
  const statusDot = { ok: "bg-[var(--color-lime-strong)]", part: "bg-[#ffd479]", bad: "bg-[#ffb4a8]" }[planStatusLine.tone];

  function updateSaleLine(key: string, patch: Partial<SaleLineState>) {
    setSaleLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function selectCatalogService(key: string, itemId: string) {
    const svc = catalogServices.find((s) => s.id === itemId);
    if (!svc) return;
    updateSaleLine(key, {
      itemId: svc.id,
      itemName: svc.name,
      description: svc.name,
      hsCode: svc.hsCode,
      uomCode: svc.uomCode || "pcs",
      rate: svc.saleRate > 0 ? String(svc.saleRate) : "",
      taxRate: String(svc.taxRate ?? 18),
    });
  }

  async function handleSubmit() {
    setError("");
    const isLast = billingDayChoice === "last";
    let previousBalance = 0;
    let previousBalanceItems: Array<{ month: string; amount: number }> = [];
    if (invoiceMode === "collection_receivable" && hasPrevious && previousBalanceRows.length > 0) {
      const checkedPrev = validatePreviousBalanceItems(
        previousBalanceItemsFromDrafts(previousBalanceRows),
        previousBalanceRefMonth,
      );
      if (!checkedPrev.ok) {
        setError(checkedPrev.message);
        return;
      }
      previousBalance = checkedPrev.total;
      previousBalanceItems = checkedPrev.items;
    }
    const payload: RecurringPlanInput = {
      ...(editing ? { id: editing.id } : {}),
      partyId,
      newParty: partyId ? null : newParty,
      invoiceMode,
      description: description.trim(),
      startDate,
      endDate: endDate.trim() || null,
      billingDay: isLast ? 1 : Number(billingDayChoice) || 1,
      isLastDayOfMonth: isLast,
      status,
      postingBehavior: invoiceMode === "collection_receivable" ? "post" : postingBehavior,
      submitToFbr: invoiceMode === "sale_invoice" && postingBehavior === "post" && submitToFbr,
      sendEmailOnPost: canDeliverOnGenerate && sendEmailOnPost,
      sendWhatsAppOnPost: canDeliverOnGenerate && sendWhatsAppOnPost,
      services:
        invoiceMode === "sale_invoice"
          ? saleLines.map((l) => ({
              itemId: l.itemId,
              itemName: l.itemName,
              description: l.description.trim() || l.itemName,
              hsCode: l.hsCode.trim(),
              uomCode: l.uomCode.trim() || "pcs",
              qty: Number(l.qty) || 1,
              rate: Number(l.rate.replace(/,/g, "")) || 0,
              taxRate: Number(l.taxRate) || 0,
              saleType: l.saleType || "Services",
            }))
          : [],
      serviceNames: invoiceMode === "collection_receivable" ? selectedServices : [],
      templateId: invoiceMode === "collection_receivable" ? planTemplateId : "",
      monthlyAmount:
        invoiceMode === "collection_receivable"
          ? Number(monthlyAmountInput.replace(/,/g, "")) || 0
          : saleTotals.monthlyAmount,
      previousBalance,
      previousBalanceItems,
    };

    setSaving(true);
    try {
      const res = await saveRecurringPlan(payload);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      toast.success(res.message);
      onOpenChange(false);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save recurring plan.");
    } finally {
      setSaving(false);
    }
  }

  const tile = (active: boolean) =>
    cn(
      "flex min-h-[52px] items-center gap-3 rounded-[14px] border px-4 text-left text-sm font-semibold transition-colors",
      FOCUS_RING,
      active ? CHOICE_ON : "border-border bg-card hover:bg-[var(--color-field)]",
    );
  const pill = (active: boolean) =>
    cn(
      "min-h-11 rounded-full border px-3.5 text-[13px] font-semibold transition-colors md:min-h-10",
      FOCUS_RING,
      active ? CHOICE_ON : "border-border bg-card hover:bg-[var(--color-field)]",
    );
  const groupHeading = "flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground after:h-px after:flex-1 after:bg-border";
  const yearlyTotal = monthlyTotal * 12;

  const statusOptions: { value: RecurringPlanStatus; label: string; dot: string }[] = [
    { value: "active", label: "Active", dot: "bg-[#2e9a57]" },
    { value: "paused", label: "Paused", dot: "bg-[#d98a1f]" },
    { value: "cancelled", label: "Cancelled", dot: "bg-[#b3261e]" },
  ];
  const typeOptions: { value: RecurringInvoiceMode; label: string; icon: LucideIcon }[] = [
    { value: "collection_receivable", label: "Collections", icon: Wallet },
    { value: "sale_invoice", label: "Sale invoice", icon: FileText },
  ];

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
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">
              {editing ? "Edit recurring plan" : "New recurring plan"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {editing ? "Edit the recurring plan." : "Create a recurring plan."}
            </DialogDescription>
          </header>

          {/* Summary panel */}
          <aside ref={asideRef} className="scrollbar-hide flex flex-col gap-4 bg-[var(--color-forest)] md:min-h-0 md:overflow-y-auto p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-3 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-4 md:p-6">
            <div ref={asideTopRef} className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                {activeParty ? (
                  <PartyAvatar name={activeParty.name} phone={activeParty.phone} className="size-10" />
                ) : (
                  <div aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]">
                    <User className="size-4.5" strokeWidth={2} />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="break-words text-[15px] font-semibold leading-tight">
                    {activeParty ? activeParty.name : "Choose a customer"}
                  </p>
                  {activeParty ? (
                    <p className="mt-0.5 break-words text-[12.5px] tabular-nums text-white/80">
                      {activeParty.phone ||
                        (activeParty.ntn ? `NTN ${activeParty.ntn}` : activeParty.isNew ? "New customer" : "No phone on file")}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-white/10 px-3.5 py-2.5">
                <span className="text-[13px] text-white/85">Bills on</span>
                <span className="text-[15px] font-semibold">
                  {billingDayChoice === "last" ? "Last day" : `${BILLING_DAY_OPTIONS.find((o) => o.value === billingDayChoice)?.label.replace(" of month", "") ?? ""}`}
                  <span className="font-normal text-white/80">, monthly</span>
                </span>
              </div>

              {isSale ? (
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold">Total per invoice</p>
                  <div className="flex items-baseline gap-2 border-b-2 border-white/35 pb-1.5">
                    <span className="text-[15px] font-semibold text-white/80">PKR</span>
                    <span className="min-w-0 flex-1 truncate text-[30px] font-semibold leading-tight tracking-tight tabular-nums">
                      {formatGroupedAmount(String(saleTotals.monthlyAmount)) || "0"}
                    </span>
                  </div>
                  <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                    <div className="flex items-center justify-between">
                      <dt className="text-white/80">Subtotal</dt>
                      <dd className="font-semibold tabular-nums">PKR {formatGroupedAmount(String(saleTotals.subtotal)) || "0"}</dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-white/80">Tax</dt>
                      <dd className="font-semibold tabular-nums">PKR {formatGroupedAmount(String(saleTotals.taxAmount)) || "0"}</dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <div>
                  <label htmlFor="recurring-plan-amount" className="mb-1.5 block text-[13px] font-semibold">
                    Monthly amount
                  </label>
                  <div className="flex items-baseline gap-2 border-b-2 border-white/35 pb-1.5 focus-within:border-[var(--color-lime)]">
                    <span className="text-[15px] font-semibold text-white/80">PKR</span>
                    <input
                      id="recurring-plan-amount"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      value={formatGroupedAmount(monthlyAmountInput)}
                      onChange={(e) => setMonthlyAmountInput(sanitizeDecimalInput(e.target.value))}
                      className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[30px] font-semibold leading-tight tracking-tight tabular-nums text-white outline-none placeholder:text-white/45"
                    />
                  </div>
                  <PreviousBalanceEditor
                    hasPrevious={hasPrevious}
                    onHasPreviousChange={setHasPrevious}
                    rows={previousBalanceRows}
                    onRowsChange={setPreviousBalanceRows}
                    referenceMonth={previousBalanceRefMonth}
                    labelId="recurring-plan-previous-label"
                    serviceSuggestions={collectionServiceSuggestions}
                    className="mt-4"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 md:mt-auto">
              <p className="text-[13px] font-semibold">Recurring invoices</p>
              {visibleUpcoming.length ? (
                <ul className="flex flex-col gap-1.5">
                  {visibleUpcoming.map((date, index) => (
                    <li key={date} className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-[13px]">
                      <span>{formatLongDate(date)}</span>
                      <span className="font-semibold tabular-nums">PKR {formatGroupedAmount(String(index === 0 ? monthlyTotal + upcomingPrevious : monthlyTotal)) || "0"}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl bg-white/10 px-3 py-2 text-[13px] text-white/80">No billing dates left before the end date.</p>
              )}
              <div ref={asideMetaRef} className="flex flex-col gap-2">
                <div className="mt-0.5 flex items-start gap-2">
                  <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", statusDot)} />
                  <p role="status" className="text-[13px] leading-snug">{planStatusLine.text}</p>
                </div>
                <div className="flex items-center justify-between border-t border-white/20 pt-2.5">
                  <span className="text-[13px] text-white/80">Billed per year</span>
                  <span className="text-[15px] font-semibold tabular-nums">PKR {formatGroupedAmount(String(yearlyTotal)) || "0"}</span>
                </div>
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

            <div className={groupHeading}>Plan</div>

            <div role="group" aria-labelledby="recurring-plan-status">
              <span id="recurring-plan-status" className={LABEL}>Status</span>
              <div className="flex flex-wrap gap-2">
                {statusOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={status === opt.value}
                    onClick={() => setStatus(opt.value)}
                    className={cn(pill(status === opt.value), "inline-flex items-center gap-2")}
                  >
                    <span aria-hidden="true" className={cn("size-2 rounded-full", opt.dot)} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <PartySelectField
              kind="customer"
              label="Customer"
              value={partyId || (newParty ? NEW_PARTY_VALUE : "")}
              parties={customerPickerParties}
              onChange={(value) => setPartyId(value === NEW_PARTY_VALUE ? "" : value)}
              onPartyCreated={handleCustomerCreated}
              labelClassName={LABEL}
              dropdownClassName="h-12 min-h-12 w-full rounded-[14px] px-3.5 text-[15px] font-medium"
            />

            <div role="group" aria-labelledby="recurring-plan-type">
              <span id="recurring-plan-type" className={LABEL}>Invoice type</span>
              <div className="grid grid-cols-2 gap-2.5">
                {typeOptions.map((opt) => {
                  const Icon = opt.icon;
                  const modeLocked = Boolean(editing && editing.generatedCount > 0);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={modeLocked}
                      aria-pressed={invoiceMode === opt.value}
                      onClick={() => setInvoiceMode(opt.value)}
                      className={cn(tile(invoiceMode === opt.value), modeLocked && "cursor-not-allowed opacity-60")}
                    >
                      <Icon className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                      <span className="whitespace-nowrap">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              {editing && editing.generatedCount > 0 ? (
                <p className="mt-1.5 text-[12px] text-muted-foreground">
                  Invoice type cannot be changed after invoices have been generated.
                </p>
              ) : null}
            </div>

            <div className={cn(groupHeading, "mt-1")}>Billing</div>

            {isSale ? (
              <div className="flex flex-col gap-3">
                <span className={cn(LABEL, "mb-0")}>Services &amp; monthly rates</span>

                {catalogServices.length === 0 ? (
                  <p className="rounded-[14px] border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-800 dark:text-amber-200">
                    No service items found yet. Create a Service under Maintain → Items/Products, or switch to Collections.
                  </p>
                ) : null}

                {saleLines.map((line, idx) => {
                  const qtyNum = Number(line.qty) || 0;
                  const lineTotal = computeSalePlanTotals([
                    {
                      qty: qtyNum,
                      rate: Number(line.rate) || 0,
                      taxRate: Number(line.taxRate) || 0,
                    },
                  ]).monthlyAmount;
                  return (
                    <div key={line.key} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[12.5px] font-semibold text-muted-foreground">Line {idx + 1}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={saleLines.length === 1}
                          onClick={() => setSaleLines((prev) => prev.filter((item) => item.key !== line.key))}
                          aria-label={`Remove line ${idx + 1}`}
                          className="-me-1.5 size-9 rounded-xl text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-[18px]" />
                        </Button>
                      </div>
                      <ErpDropdown
                        value={line.itemId}
                        options={serviceOptions}
                        onChange={(val) => selectCatalogService(line.key, val)}
                        placeholder="Select service"
                        aria-label={`Service for line ${idx + 1}`}
                        searchable
                        matchTriggerWidth
                        className="w-full"
                      />
                      <div className="grid grid-cols-[116px_minmax(0,1fr)_84px] items-end gap-2.5 max-sm:grid-cols-[116px_minmax(0,1fr)]">
                        <div>
                          <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Qty</span>
                          <div className="flex h-12 items-center overflow-hidden rounded-[14px] bg-[var(--color-field)]">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() => updateSaleLine(line.key, { qty: String(Math.max(1, qtyNum - 1)) })}
                              className="grid h-full w-9 place-items-center text-muted-foreground hover:bg-muted"
                            >
                              <Minus className="size-4" />
                            </button>
                            <input
                              inputMode="decimal"
                              aria-label={`Quantity for line ${idx + 1}`}
                              value={line.qty}
                              onChange={(e) => updateSaleLine(line.key, { qty: sanitizeDecimalInput(e.target.value) })}
                              className="h-full min-w-0 flex-1 bg-transparent text-center text-[15px] font-semibold tabular-nums outline-none"
                            />
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() => updateSaleLine(line.key, { qty: String(qtyNum + 1) })}
                              className="grid h-full w-9 place-items-center text-muted-foreground hover:bg-muted"
                            >
                              <Plus className="size-4" />
                            </button>
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`recurring-rate-${line.key}`} className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                            Monthly rate (PKR)
                          </label>
                          <Input
                            id={`recurring-rate-${line.key}`}
                            inputMode="decimal"
                            placeholder="0"
                            value={formatGroupedAmount(line.rate)}
                            onChange={(e) => updateSaleLine(line.key, { rate: sanitizeDecimalInput(e.target.value) })}
                            className={cn(FIELD, "text-right tabular-nums")}
                          />
                        </div>
                        <div className="max-sm:col-span-2">
                          <label htmlFor={`recurring-tax-${line.key}`} className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                            Tax %
                          </label>
                          <Input
                            id={`recurring-tax-${line.key}`}
                            inputMode="decimal"
                            value={line.taxRate}
                            onChange={(e) => updateSaleLine(line.key, { taxRate: sanitizeDecimalInput(e.target.value) })}
                            className={cn(FIELD, "text-right tabular-nums")}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between border-t border-dashed border-border pt-2.5 text-[13px] text-muted-foreground">
                        <span>Line total incl. tax</span>
                        <span className="text-sm font-semibold tabular-nums text-foreground">PKR {formatGroupedAmount(String(lineTotal)) || "0"}</span>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setSaleLines((prev) => [...prev, emptySaleLine(catalogServices[0])])}
                  className={cn("inline-flex min-h-11 w-fit items-center gap-2 rounded-lg text-sm font-semibold text-[var(--color-forest)] hover:underline dark:text-[var(--color-lime)]", FOCUS_RING)}
                >
                  <Plus className="size-[18px]" strokeWidth={2} aria-hidden="true" />
                  Add another service
                </button>
              </div>
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="recurring-service-search" className={cn(LABEL, "mb-0")}>Services</label>
                  <span className="text-[12.5px] text-muted-foreground">{selectedServices.length} selected</span>
                </div>
                <ServiceChipPicker
                  inputId="recurring-service-search"
                  selected={selectedServices}
                  onChange={setSelectedServices}
                  suggestions={collectionServiceSuggestions}
                />
                <div role="group" aria-label="Invoice template" className="mt-3 flex items-center gap-2">
                  <span className={cn(LABEL, "mb-0 me-1 shrink-0")}>Template</span>
                  {PLAN_TEMPLATE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={planTemplateId === opt.id}
                      onClick={() => setPlanTemplateId(opt.id)}
                      className={cn(
                        "h-10 min-w-0 flex-1 cursor-pointer rounded-[14px] border px-3 text-sm font-semibold transition-colors",
                        planTemplateId === opt.id
                          ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-white dark:border-[var(--color-lime)] dark:bg-[var(--color-lime)] dark:text-[var(--color-ink-solid)]"
                          : "border-border bg-card text-foreground hover:bg-muted",
                        FOCUS_RING,
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="recurring-plan-note" className={LABEL}>
                Invoice note
                <span className="ms-1.5 text-[12.5px] font-medium text-muted-foreground">Optional, printed on the invoice</span>
              </label>
              <Textarea
                id="recurring-plan-note"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contract scope or a note shown alongside the billing period"
                className="min-h-[88px] rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] shadow-none"
              />
            </div>

            <div className={cn(groupHeading, "mt-1")}>Schedule</div>

            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="recurring-plan-start" className={LABEL}>Start date</label>
                <DatePickerField
                  id="recurring-plan-start"
                  value={startDate}
                  onChange={setStartDate}
                  futureYears={2}
                  className="h-12 rounded-[14px] bg-[var(--color-field)] px-3.5 text-[15px] font-medium"
                />
                <div className="mt-2.5 flex gap-2">
                  <button type="button" aria-pressed={startDate === today} className={pill(startDate === today)} onClick={() => setStartDate(today)}>
                    Today
                  </button>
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

            {endDateOpen || endDate ? (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="recurring-plan-end" className={cn(LABEL, "mb-0")}>
                    End date
                    <span className="ms-1.5 text-[12.5px] font-medium text-muted-foreground">Optional</span>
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
                  id="recurring-plan-end"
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
                className={cn("-mt-1 inline-flex min-h-11 w-fit items-center gap-2 rounded-lg text-sm font-semibold text-[var(--color-forest)] hover:underline dark:text-[var(--color-lime)]", FOCUS_RING)}
              >
                <Plus className="size-[18px]" strokeWidth={2} aria-hidden="true" />
                Add an end date
              </button>
            )}

            <div className={cn(groupHeading, "mt-1")}>When an invoice is generated</div>

            {isSale ? (
              <div role="group" aria-label="Posting behaviour" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={postingBehavior === "draft"}
                  onClick={() => {
                    setPostingBehavior("draft");
                    setSubmitToFbr(false);
                  }}
                  className={tile(postingBehavior === "draft")}
                >
                  <PenLine className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>
                    Save as draft
                    <span className="block text-xs font-medium text-muted-foreground">Review first · recommended</span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={postingBehavior === "post"}
                  onClick={() => setPostingBehavior("post")}
                  className={tile(postingBehavior === "post")}
                >
                  <Send className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>
                    Post automatically
                    <span className="block text-xs font-medium text-muted-foreground">Sent without review</span>
                  </span>
                </button>
              </div>
            ) : null}

            <div>
              {canDeliverOnGenerate ? null : (
                <span className={LABEL}>Available when posting automatically</span>
              )}
              <div className="overflow-hidden rounded-[14px] border border-border">
                {isSale ? (
                  <DeliveryRow
                    icon={ShieldCheck}
                    title="Submit to FBR"
                    hint="If rejected, it stays posted as Pending submission and can be retried."
                    checked={fbrOn}
                    disabled={postingBehavior !== "post"}
                    onChange={setSubmitToFbr}
                  />
                ) : null}
                <DeliveryRow
                  icon={Mail}
                  title="Email the invoice"
                  hint={
                    !canDeliverOnGenerate
                      ? "Choose Post automatically to email it."
                      : activeParty
                        ? activeParty.email || "No email on file for this customer."
                        : "Attaches the invoice PDF."
                  }
                  checked={emailOn}
                  disabled={!canDeliverOnGenerate}
                  onChange={setSendEmailOnPost}
                  bordered={isSale}
                />
                {WHATSAPP_CHANNEL_ENABLED && (
                <DeliveryRow
                  icon={WhatsAppGlyph}
                  title="Send on WhatsApp"
                  hint={
                    !canDeliverOnGenerate
                      ? "Choose Post automatically to send it."
                      : activeParty
                        ? activeParty.phone || "No WhatsApp number on file for this customer."
                        : "Sends the invoice PDF."
                  }
                  checked={whatsAppOn}
                  disabled={!canDeliverOnGenerate}
                  onChange={setSendWhatsAppOnPost}
                  bordered
                />
                )}
              </div>
            </div>
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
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
              disabled={saving}
              onClick={handleSubmit}
              className={cn(ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
            >
              <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
              {saving ? "Saving…" : editing ? "Save changes" : "Create plan"}
            </Button>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d={WHATSAPP_ICON_PATH} />
    </svg>
  );
}

export function DeliveryRow({
  icon: Icon,
  title,
  hint,
  checked,
  disabled,
  onChange,
  bordered = false,
}: {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
  bordered?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-3 px-4 py-3", bordered && "border-t border-border", disabled && "opacity-60")}>
      <span aria-hidden="true" className="shrink-0 text-muted-foreground">
        <Icon className="size-5" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-tight">{title}</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors disabled:cursor-not-allowed",
          FOCUS_RING,
          checked ? "bg-[var(--color-forest)]" : "bg-[#8c938c]",
        )}
      >
        <span
          aria-hidden="true"
          className={cn("absolute top-[3px] size-5 rounded-full bg-white shadow transition-[left]", checked ? "left-[21px]" : "left-[3px]")}
        />
      </button>
    </div>
  );
}
