"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { saveUtilityBillCompanyDefaults } from "@/actions/utility-bill-settings";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Button } from "@/components/ui/button";
import { addInvoiceCategoryOption, listInvoiceCategoryOptions } from "@/actions/invoice-template-options";
import {
  CATEGORY_LABEL_MAX,
  DEFAULT_INVOICE_CATEGORY_OPTIONS,
  normalizeCategoryLabel,
} from "@/lib/invoice-templates/category-options";
import { DatePickerField, MonthPickerField } from "@/components/date-picker-field";
import { useI18n } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { InvoiceInputState, InvoiceInputValue } from "@/lib/invoice-templates/fields";
import type { UtilityBillResolution } from "@/lib/invoice-templates/utility-bill/resolve";
import type { UtilityBillConfig } from "@/lib/invoice-templates/utility-bill/config";
import { formatMoney } from "@/lib/invoice-templates/utility-bill/format";
import { COMMERCIAL_FURTHER_TAX_PERCENT, extraTaxPercentFor } from "@/lib/invoice-templates/utility-bill/commercial-tax";
import { UTILITY_BILL_TEMPLATE_ID, isBackupBillTemplateId, isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { RentalBillBreakdownPanel, TaxRegulationPanel, type TaxRegistration } from "./tax-regulation-panel";
import { StepHeading } from "./invoice-editor-parts";
import { BillHistoryCard, isBillHistoryKey } from "./bill-history-card";

/** Card rows that are company-level numbers, mapped to the manifest key that shows them. */
const COMPANY_CARD_KEYS = {
  description: "lines.description",
  hsCode: "lines.hsCode",
  uom: "lines.uom",
  rate: "lines.rate",
  taxRate: "lines.taxRate",
  dueDays: "doc.dueDays",
  lateSurchargePercent: "totals.lateSurchargePercent",
  adminFee: "totals.adminFee",
} as const;

function sameNumber(a: string, b: number): boolean {
  const n = Number(String(a).replace(/,/g, "").trim());
  return Number.isFinite(n) && Math.abs(n - b) < 1e-9;
}

/** True when the card's company-level numbers differ from the company's saved bill settings. */
function cardDiffersFromCompany(
  resolution: UtilityBillResolution,
  company: UtilityBillConfig,
  templateId: string,
): boolean {
  const e = resolution.effective;
  if (isRentalBillTemplateId(templateId)) {
    return (
      e(COMPANY_CARD_KEYS.description).trim() !== company.electricity.description ||
      !sameNumber(e(COMPANY_CARD_KEYS.dueDays), company.dueDays) ||
      !sameNumber(e(COMPANY_CARD_KEYS.adminFee), company.adminFee)
    );
  }
  return (
    e(COMPANY_CARD_KEYS.description).trim() !== company.electricity.description ||
    e(COMPANY_CARD_KEYS.hsCode).trim() !== company.electricity.hsCode ||
    e(COMPANY_CARD_KEYS.uom).trim() !== company.electricity.uom ||
    (!isBackupBillTemplateId(templateId) && !sameNumber(e(COMPANY_CARD_KEYS.rate), company.electricity.rate)) ||
    !sameNumber(e(COMPANY_CARD_KEYS.taxRate), company.electricity.taxRate) ||
    !sameNumber(e(COMPANY_CARD_KEYS.dueDays), company.dueDays) ||
    (isBackupBillTemplateId(templateId)
      ? !sameNumber(e(COMPANY_CARD_KEYS.adminFee), company.adminFee)
      : !sameNumber(e(COMPANY_CARD_KEYS.lateSurchargePercent), company.lateSurchargePercent))
  );
}

/** Adds thousands separators to a plain decimal string ("5400.54" -> "5,400.54"); other text is returned as is. */
function groupAmount(raw: string): string {
  const plain = raw.replace(/,/g, "");
  const match = /^(-?)(\d*)(\.\d*)?$/.exec(plain);
  if (!match || plain === "") return raw;
  return `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${match[3] ?? ""}`;
}

function sanitizeDecimalInput(raw: string, allowNegative: boolean): string {
  const trimmed = raw.trimStart();
  const negative = allowNegative && trimmed.startsWith("-");
  const unsigned = (negative ? trimmed.slice(1) : trimmed).replace(/[^0-9.]/g, "");
  const dotIdx = unsigned.indexOf(".");
  const normalized =
    dotIdx === -1
      ? unsigned
      : `${unsigned.slice(0, dotIdx)}.${unsigned.slice(dotIdx + 1).replace(/\./g, "")}`;
  return negative ? `-${normalized}` : normalized;
}

/**
 * Decimal amount or rate. Keeps the decimal point (and optional leading minus sign) while typing,
 * and reports a number. Shows the stored value when not focused.
 */
function DecimalField({
  id,
  value,
  onChange,
  disabled,
  allowNegative = false,
}: {
  id: string;
  value: string;
  onChange: (value: number | null) => void;
  disabled: boolean;
  allowNegative?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(value);
  // Only a value the user typed is saved. Focusing and leaving the field must not freeze the calculated value.
  const [dirty, setDirty] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // Digits before the caret after the last edit, so adding a comma does not push the caret to the end.
  const caretDigits = useRef<number | null>(null);
  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);
  const shown = groupAmount(focused ? text : value);
  useLayoutEffect(() => {
    const el = inputRef.current;
    const target = caretDigits.current;
    caretDigits.current = null;
    if (!el || target === null || document.activeElement !== el) return;
    let seen = 0;
    let pos = 0;
    while (pos < shown.length && seen < target) {
      if (/[0-9.]/.test(shown[pos])) seen += 1;
      pos += 1;
    }
    el.setSelectionRange(pos, pos);
  }, [shown]);
  return (
    <Input
      ref={inputRef}
      id={id}
      type="text"
      inputMode={allowNegative ? "text" : "decimal"}
      value={shown}
      disabled={disabled}
      data-ltr
      className="invoice-control text-start tabular-nums"
      onFocus={() => {
        setFocused(true);
        setText(value.trim() === "0" ? "" : value);
        setDirty(false);
      }}
      onChange={(event) => {
        const raw = event.target.value;
        const caret = event.target.selectionStart ?? raw.length;
        caretDigits.current = raw.slice(0, caret).replace(/[^0-9.]/g, "").length;
        // Leading zeros are dropped as you type, and a lone 0 clears, so typing replaces it.
        const typed = sanitizeDecimalInput(raw, allowNegative).replace(/^(-?)0+(?=\d)/, "$1");
        const clean = typed === "0" ? "" : typed;
        setText(clean);
        setDirty(true);
        if (clean === "" || clean === "-" || clean === "." || clean === "-.") return;
        const parsed = Number(clean);
        if (Number.isFinite(parsed)) onChange(parsed);
      }}
      onBlur={() => {
        setFocused(false);
        if (!dirty) return;
        setDirty(false);
        const parsed = Number(text);
        // An emptied field goes back to its calculated value (null), not to 0.
        onChange(text === "" || text === "-" || text === "." || text === "-." || !Number.isFinite(parsed) ? null : parsed);
      }}
    />
  );
}

const SECTION_LABEL_KEYS: Record<string, MessageKey> = {
  bill: "invoice.templateSection.bill",
  meter: "invoice.templateSection.meter",
  charges: "invoice.templateSection.charges",
  amounts: "invoice.templateSection.amounts",
  buyer: "invoice.templateSection.buyer",
};

/** Manifest choices, plus the current value when it is not in the list (e.g. filled from the party record). */
function selectOptions(choices: string[] | undefined, current: string) {
  const values = [...(choices ?? [])];
  if (current && !values.includes(current)) values.unshift(current);
  return values.map((value) => ({ value, label: value }));
}

/**
 * Text or number input that can be cleared. While focused it shows exactly what the user typed, so
 * an emptied field stays empty; leaving it empty returns the field to its calculated/default value.
 */
function DraftInput({
  id,
  value,
  onChange,
  disabled,
  inputMode,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string | null) => void;
  disabled: boolean;
  inputMode?: "decimal";
  className: string;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(value);
  return (
    <Input
      id={id}
      type="text"
      inputMode={inputMode}
      value={focused ? text : value}
      disabled={disabled}
      data-ltr
      className={className}
      onFocus={() => {
        setFocused(true);
        setText(value);
      }}
      onChange={(event) => {
        setText(event.target.value);
        onChange(event.target.value);
      }}
      onBlur={() => {
        setFocused(false);
        if (text.trim() === "") onChange(null);
      }}
    />
  );
}

/**
 * Dropdown over the platform-wide category list, with an "add new" row. A category added here is
 * saved for every company, then selected in this field.
 */
function CategorySelect({
  id,
  value,
  options,
  loading,
  disabled,
  onChange,
  onAddOption,
}: {
  id: string;
  value: string;
  options: string[] | null;
  loading: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onAddOption: (label: string) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const label = normalizeCategoryLabel(draft);
    if (!label) {
      setError(`Enter a category name (up to ${CATEGORY_LABEL_MAX} characters).`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onAddOption(label);
      onChange(label);
      setDraft("");
      setAdding(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the category.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-2">
      <ErpDropdown
        id={id}
        value={value}
        options={selectOptions(options ?? [], value)}
        loading={loading}
        onChange={onChange}
        disabled={disabled}
        placeholder="Select"
        className="invoice-control w-full"
        minMenuWidth={200}
        addAction={{ label: "Add new category", onClick: () => setAdding(true) }}
      />
      {adding ? (
        <div className="flex min-w-0 items-center gap-2">
          <input
            aria-label="New category name"
            value={draft}
            maxLength={CATEGORY_LABEL_MAX}
            autoFocus
            disabled={saving}
            placeholder="Category name"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
            className="invoice-control h-11 min-w-0 flex-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-4 text-sm"
          />
          <Button type="button" size="sm" onClick={() => void submit()} disabled={saving || !draft.trim()}>
            Add
          </Button>
        </div>
      ) : null}
      {error ? <p className="invoice-field-error">{error}</p> : null}
    </div>
  );
}

/**
 * The category as a chip like the other defaults. The dropdown only appears after the pencil/chip
 * is clicked, and closes once a category is picked (or on Escape).
 */
function CategoryChip({
  label,
  value,
  options,
  disabled,
  editLabel,
  onChange,
  onAddOption,
}: {
  label: string;
  value: string;
  options: string[] | null;
  disabled: boolean;
  editLabel: string;
  onChange: (value: string) => void;
  onAddOption: (label: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  // Close the dropdown when the user clicks anywhere else (its menu is portaled, so it is excluded).
  useEffect(() => {
    if (!editing) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      if (!target || wrapper.current?.contains(target)) return;
      if (target.closest('[role="listbox"], [role="option"]')) return;
      setEditing(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [editing]);
  if (!editing) {
    return (
      <button
        type="button"
        className="invoice-defaults-chip invoice-defaults-chip--select"
        onClick={() => setEditing(true)}
        disabled={disabled}
        aria-label={editLabel}
      >
        {label}: <strong>{value || "—"}</strong>
        <Pencil className="size-3" aria-hidden />
      </button>
    );
  }
  return (
    <div
      ref={wrapper}
      className="invoice-defaults-chip invoice-defaults-chip--select"
      onKeyDown={(event) => {
        if (event.key === "Escape") setEditing(false);
      }}
    >
      <span className="shrink-0">{label}:</span>
      <CategorySelect
        id="tpl-meter-type"
        value={value}
        options={options}
        loading={options === null}
        disabled={disabled}
        onChange={(next) => {
          onChange(next);
          setEditing(false);
        }}
        onAddOption={onAddOption}
      />
    </div>
  );
}

/** Input the invoice date control already covers. Not repeated in the bill's fields. */
const DATE_CONTROLLED_BY_INVOICE = "doc.date";

/** Meter fields filled from the customer's last bill. They belong in the meter row, not the card. */
const FORM_AUTOFILLED_KEYS = ["meter.previousReading", "meter.number"] as const;

/** Rental bill card: the description and the surcharge percentage only (monthly rent is per bill). */
const RENTAL_CARD_KEYS = ["lines.description", "totals.adminFee", "doc.dueDays"] as const;

/**
 * Card rows for a bill. The backup bill has no surcharge percentage; its administrative fee (PKR) is
 * a field in the meter row instead.
 */
function cardKeysFor(templateId: string): readonly string[] {
  if (isRentalBillTemplateId(templateId)) return RENTAL_CARD_KEYS;
  // The backup bill's administrative fee also shows here, while its field stays in the meter row.
  if (isBackupBillTemplateId(templateId)) {
    return [...CARD_KEYS.filter((key) => key !== "totals.lateSurchargePercent" && key !== "lines.rate"), "totals.adminFee"];
  }
  return CARD_KEYS;
}

/** Card rows that are edited right in the card (everything but the meter category, which opens its form field). */
function inlineCardKeys(templateId: string): readonly string[] {
  // The administrative fee stays a form field too, so it is not folded into the form as an inline row.
  return cardKeysFor(templateId).filter((key) => key !== "meter.type" && key !== "totals.adminFee");
}

/** A card row stays in the card, even after the user changed its value there. */
function isInlineCardState(state: InvoiceInputState, templateId: string): boolean {
  return Boolean(state.input.auto) && state.autoValue !== "" && inlineCardKeys(templateId).includes(state.input.key);
}

/** Form sections of a bill, in order. The same grouping drives the cards and the readiness checklist. */
function groupBillSections(resolution: UtilityBillResolution, templateId: string) {
  const order: string[] = [];
  const bySection = new Map<string, InvoiceInputState[]>();
  // Shown in the form: everything not hidden in the card, plus meter fields filled from the customer.
  const formStates = resolution.states.filter(
    (state) =>
      !isInlineCardState(state, templateId) &&
      // The category (electricity and rental bills) is picked in the defaults card, not in the form.
      state.input.key !== "meter.type" &&
      // The history rows are shown together in their own table card, not as separate inputs.
      !isBillHistoryKey(state.input.key) &&
      // The administrative fee is edited from the company defaults card, not as a meter-row field.
      state.input.key !== "totals.adminFee" &&
      (!state.hidden || FORM_AUTOFILLED_KEYS.includes(state.input.key as (typeof FORM_AUTOFILLED_KEYS)[number])),
  );
  for (const state of formStates) {
    // The electricity bill takes its date from the invoice date at the top; the rental bill shows it here.
    if (state.input.key === DATE_CONTROLLED_BY_INVOICE && !isRentalBillTemplateId(templateId)) continue;
    const key = state.input.section;
    if (!bySection.has(key)) {
      bySection.set(key, []);
      order.push(key);
    }
    bySection.get(key)!.push(state);
  }
  return order.map((section) => ({ section, items: bySection.get(section)! }));
}

/** Backup bill: the advance figures and the administrative fee share one row, in this order. */
const ADVANCE_ROW_KEYS: readonly string[] = ["advance.bf", "advance.cf", "advance.unitsBf"];

/** Splits a section into its grid rows: the advance row (when present) gets a row of its own. */
function groupBillItems(section: string, items: InvoiceInputState[]): { states: InvoiceInputState[]; advance: boolean }[] {
  if (section !== "meter") return [{ states: items, advance: false }];
  const rest = items.filter((state) => !ADVANCE_ROW_KEYS.includes(state.input.key));
  const advanceRow = ADVANCE_ROW_KEYS.flatMap((key) => items.filter((state) => state.input.key === key));
  const groups = [{ states: rest, advance: false }];
  if (advanceRow.length) groups.push({ states: advanceRow, advance: true });
  return groups;
}

function sectionComplete(items: InvoiceInputState[]): boolean {
  return items
    .filter((state) => state.input.required && !state.input.computed)
    .every((state) => String(state.effectiveValue ?? "").trim() !== "");
}

/** One checklist row per bill section that has required fields, for the "Ready to review" card. */
export function billSectionChecks(
  resolution: UtilityBillResolution,
  templateId: string,
  t: (key: MessageKey, vars?: Record<string, string>) => string,
): { label: string; done: boolean }[] {
  return groupBillSections(resolution, templateId)
    .filter(({ items }) => items.some((state) => state.input.required && !state.input.computed))
    .map(({ section, items }) => {
      const titleKey = SECTION_LABEL_KEYS[section];
      return {
        label: t("invoice.readiness.billSection", { section: titleKey ? t(titleKey) : section }),
        done: sectionComplete(items),
      };
    });
}

/**
 * Keeps only digits and one decimal point, and drops leading zeros while typing ("0", "05" -> "", "5").
 */
function cleanNumericDraft(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const [whole = "", ...fraction] = cleaned.split(".");
  const digits = whole.replace(/^0+/, "");
  if (fraction.length === 0) return digits;
  return `${digits || "0"}.${fraction.join("")}`;
}

/**
 * One company/party default in the "Filled from company and party details" card. The pencil turns
 * the value into an input right there; Enter or leaving the input applies it to this bill, Escape cancels.
 */
function InlineDefaultChip({
  label,
  value,
  numeric,
  disabled,
  editLabel,
  onCommit,
  prominent = false,
  narrow = false,
  wide = false,
}: {
  prominent?: boolean;
  /** Narrow chip (due days): takes a third of the card row. */
  narrow?: boolean;
  /** Wide chip (administrative fee): takes two thirds of the row, so its label stays on one line. */
  wide?: boolean;
  label: string;
  value: string;
  numeric: boolean;
  disabled: boolean;
  editLabel: string;
  onCommit: (next: InvoiceInputValue) => void;
}) {
  const [editing, setEditing] = useState(false);
  // A zero value starts empty, so typing replaces it instead of adding after it.
  const [draft, setDraft] = useState(numeric && value.trim() === "0" ? "" : value);

  function commit() {
    setEditing(false);
    const text = draft.trim();
    if (text === value.trim()) return;
    if (!numeric) return onCommit(text);
    const n = Number(text.replace(/,/g, ""));
    onCommit(text === "" || !Number.isFinite(n) ? null : n);
  }

  if (!editing) {
    return (
      <button
        type="button"
        className={
          prominent
            ? "invoice-defaults-chip invoice-defaults-chip--prominent"
            : ["invoice-defaults-chip", narrow ? "invoice-defaults-chip--narrow" : "", wide ? "invoice-defaults-chip--wide" : ""]
                .filter(Boolean)
                .join(" ")
        }
        onClick={() => {
          setDraft(numeric && value.trim() === "0" ? "" : value);
          setEditing(true);
        }}
        disabled={disabled}
        aria-label={editLabel}
      >
        {prominent ? (
          <>
            <span className="invoice-defaults-chip__label">
              {label}
              <Pencil className="size-3" aria-hidden />
            </span>
            <strong>{value ? (numeric ? groupAmount(value) : value) : "—"}</strong>
          </>
        ) : (
          <>
            {label}: <strong>{value ? (numeric ? groupAmount(value) : value) : "—"}</strong>
            <Pencil className="size-3" aria-hidden />
          </>
        )}
      </button>
    );
  }
  return (
    <span className={prominent ? "invoice-defaults-chip invoice-defaults-chip--prominent invoice-defaults-chip--editing" : "invoice-defaults-chip invoice-defaults-chip--editing"}>
      {prominent ? <span className="invoice-defaults-chip__label">{label}</span> : <>{label}:</>}
      <input
        autoFocus
        className="invoice-defaults-chip__input"
        value={draft}
        inputMode={numeric ? "decimal" : undefined}
        aria-label={label}
        size={Math.max(6, Math.min(draft.length + 1, 24))}
        onChange={(event) => setDraft(numeric ? cleanNumericDraft(event.target.value) : event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            setEditing(false);
          }
        }}
      />
    </span>
  );
}

/** Rows of the auto-filled card, in display order. Late payment surcharge is not shown here. */
const CARD_KEYS = [
  "meter.type",
  "lines.description",
  "lines.hsCode",
  "lines.uom",
  "lines.rate",
  "lines.taxRate",
  "totals.lateSurchargePercent",
  "doc.dueDays",
] as const;

// Platform-wide categories cached across tab switches so remounting the bill form doesn't flash "Loading…".
let cachedCategoryOptions: string[] | null = null;

/**
 * Inputs for an electricity bill. Inputs filled from company or party data stay collapsed in a
 * summary until the user opens them. Validation issues are listed above the fields.
 */
export function InvoiceTemplateFields({
  resolution,
  onChange,
  disabled = false,
  companyConfig = null,
  templateId = UTILITY_BILL_TEMPLATE_ID,
  takenMonths = [],
}: {
  /** Billing months (YYYY-MM) this customer already has a bill for; they are frozen in the picker. */
  takenMonths?: string[];
  resolution: UtilityBillResolution;
  onChange: (key: string, value: InvoiceInputValue) => void;
  onOpen: (key: string) => void;
  disabled?: boolean;
  /** The company's saved bill settings. Enables the card's Save button. */
  companyConfig?: UtilityBillConfig | null;
  /** Bill template the card saves its defaults for. */
  templateId?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [defaultsErrors, setDefaultsErrors] = useState<string[]>([]);
  const cardChanged = companyConfig ? cardDiffersFromCompany(resolution, companyConfig, templateId) : false;

  async function saveCompanyDefaults() {
    const e = resolution.effective;
    setSavingDefaults(true);
    setDefaultsErrors([]);
    const result = await saveUtilityBillCompanyDefaults({
      description: e(COMPANY_CARD_KEYS.description),
      hsCode: e(COMPANY_CARD_KEYS.hsCode),
      uom: e(COMPANY_CARD_KEYS.uom),
      rate: isRentalBillTemplateId(templateId) || isBackupBillTemplateId(templateId) ? 0 : e(COMPANY_CARD_KEYS.rate),
      taxRate: e(COMPANY_CARD_KEYS.taxRate),
      dueDays: e(COMPANY_CARD_KEYS.dueDays),
      // The backup and rental bills have no surcharge percentage on their card: keep the company's saved one.
      lateSurchargePercent:
        isBackupBillTemplateId(templateId) || isRentalBillTemplateId(templateId)
          ? (companyConfig?.lateSurchargePercent ?? 0)
          : e(COMPANY_CARD_KEYS.lateSurchargePercent),
      adminFee: isBackupBillTemplateId(templateId) || isRentalBillTemplateId(templateId) ? e(COMPANY_CARD_KEYS.adminFee) : undefined,
    }, templateId);
    setSavingDefaults(false);
    if (result.ok) {
      toast.success("Company defaults saved.");
      router.refresh();
    } else {
      setDefaultsErrors(result.errors);
      toast.error("Could not save the company defaults.");
    }
  }

  // Platform-wide categories. Falls back to the defaults if the list cannot be loaded.
  const [categoryOptions, setCategoryOptions] = useState<string[] | null>(() => cachedCategoryOptions);
  useEffect(() => {
    if (cachedCategoryOptions !== null) return;
    let alive = true;
    listInvoiceCategoryOptions()
      .then((options) => {
        cachedCategoryOptions = options;
        if (alive) setCategoryOptions(options);
      })
      .catch(() => {
        const fallback = [...DEFAULT_INVOICE_CATEGORY_OPTIONS];
        cachedCategoryOptions = fallback;
        if (alive) setCategoryOptions(fallback);
      });
    return () => {
      alive = false;
    };
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sections = useMemo(() => groupBillSections(resolution, templateId), [resolution.states, templateId]);

  // The card lists exactly these rows, in this order, whenever they are filled automatically.
  const cardKeys: readonly string[] = cardKeysFor(templateId);
  const autoFilled = cardKeys.flatMap((key) => {
    const state =
      resolution.states.find((s) => s.input.key === key && isInlineCardState(s, templateId)) ??
      resolution.autoFilled.find((s) => s.input.key === key) ??
      // The backup bill's administrative fee is a visible field too, so the card reads it from the states.
      (key === "totals.adminFee" ? resolution.states.find((s) => s.input.key === key) : undefined);
    return state ? [state] : [];
  });

  // Company defaults sit at the top of the charges card; a bill without one shows them in its last card.
  const defaultsSection = sections.some((entry) => entry.section === "charges") ? "charges" : sections[sections.length - 1]?.section;
  const categoryState = resolution.states.find((state) => state.input.key === "meter.type");
  // Monthly rental: the rent is typed per bill and sits in the card, like the electricity rate.
  const rentalBill = isRentalBillTemplateId(templateId);
  // The backup bill has no rate: its value excluding sales tax sits in the card instead, and the taxes follow it.
  const backupBill = isBackupBillTemplateId(templateId);
  const rentState = rentalBill
    ? resolution.states.find((state) => state.input.key === "lines.rate")
    : backupBill
      ? resolution.states.find((state) => state.input.key === "lines.valueExSt")
      : undefined;
  const defaultsBlock = autoFilled.length > 0 || categoryState || companyConfig ? (
    <div className="invoice-template-fields__autofilled">
      <div className="invoice-defaults-head">
        <p className="invoice-template-fields__autofilled-title">{t("invoice.templateAutoFilled")}</p>
      </div>
      <div className={rentalBill || backupBill ? "invoice-defaults-body invoice-defaults-body--rental" : "invoice-defaults-body"}>
      <div className={rentalBill ? "invoice-defaults-chips invoice-defaults-chips--rental" : "invoice-defaults-chips"}>
        {categoryState ? (
          <CategoryChip
            label={categoryState.input.label}
            value={categoryState.effectiveValue}
            options={categoryOptions}
            disabled={disabled}
            editLabel={`${t("invoice.templateEdit")}: ${categoryState.input.label}`}
            onChange={(next) => onChange(categoryState.input.key, next)}
            onAddOption={async (label) => {
              const saved = await addInvoiceCategoryOption(label);
              cachedCategoryOptions = saved.options;
              setCategoryOptions(saved.options);
            }}
          />
        ) : null}
        {autoFilled.filter((state) => state.input.key !== "lines.rate" && state.input.key !== "meter.type").map((state) =>
          state.input.key === "lines.salesTax" ? (
            <span key={state.input.key} className="invoice-defaults-chip">
              {state.input.label}: <strong>{state.effectiveValue || "—"}</strong>
            </span>
          ) : (
            <InlineDefaultChip
              key={state.input.key}
              label={state.input.key === "lines.uom" ? "UOM" : state.input.label}
              value={state.effectiveValue}
              numeric={state.input.control === "money" || state.input.control === "number"}
              disabled={disabled}
              editLabel={`${t("invoice.templateEdit")}: ${state.input.label}`}
              narrow={state.input.key === "doc.dueDays"}
              wide={state.input.key === "totals.adminFee"}
              onCommit={(next) => onChange(state.input.key, next)}
            />
          ),
        )}
      </div>
      {rentState ? (
        <div className="invoice-defaults-rent" data-invoice-field={rentState.input.key}>
          <InlineDefaultChip
            prominent
            label={rentState.input.required ? `${rentState.input.label} *` : rentState.input.label}
            value={rentState.effectiveValue}
            numeric
            disabled={disabled}
            editLabel={`${t("invoice.templateEdit")}: ${rentState.input.label}`}
            onCommit={(next) => onChange(rentState.input.key, next)}
          />
        </div>
      ) : null}
      {autoFilled
        .filter((state) => state.input.key === "lines.rate")
        .map((state) => (
          <InlineDefaultChip
            key={state.input.key}
            prominent
            label={state.input.label}
            value={state.effectiveValue}
            numeric
            disabled={disabled}
            editLabel={`${t("invoice.templateEdit")}: ${state.input.label}`}
            onCommit={(next) => onChange(state.input.key, next)}
          />
        ))}
      </div>
      {companyConfig ? (
        <div className="invoice-defaults-foot">
          <span className="text-xs text-muted-foreground">
            {cardChanged ? "Save these numbers as this company's defaults." : "Saved as this company's defaults."}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => void saveCompanyDefaults()}
            disabled={disabled || savingDefaults || !cardChanged}
          >
            {savingDefaults ? "Saving…" : cardChanged ? "Save" : "Saved"}
          </Button>
        </div>
      ) : null}
      {defaultsErrors.length ? (
        <ul role="alert" className="mt-2 list-disc space-y-1 pl-5 text-xs text-destructive">
          {defaultsErrors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="invoice-template-fields">
      {resolution.issues.map((issue) => (
        <p key={issue} className="invoice-field-error" role="alert">
          {issue}
        </p>
      ))}

      {sections.map(({ section, items }, sectionIndex) => {
        const titleKey = SECTION_LABEL_KEYS[section];
        return (
          <section key={section} className="invoice-template-fields__section">
            <StepHeading step={sectionIndex + 2} done={sectionComplete(items)} title={titleKey ? t(titleKey) : section} />
            {section === defaultsSection ? defaultsBlock : null}
            {groupBillItems(section, items).map((group, groupIndex) => (
            <div
              key={groupIndex}
              className={
                group.advance
                  ? "invoice-template-fields__grid invoice-template-fields__grid--advance"
                  : section === "meter"
                    ? "invoice-template-fields__grid invoice-template-fields__grid--meter"
                    : section === "charges" ? "invoice-template-fields__grid invoice-template-fields__grid--charges" : "invoice-template-fields__grid"
              }
            >
            {group.states.map((state) => {
              const { input, effectiveValue } = state;
              // The monthly rent is entered in the defaults card above, not repeated here.
              if (rentalBill && (input.key === "lines.rate" || input.key === "lines.hsCode")) return null;
              if (backupBill && input.key === "lines.valueExSt") return null;
              const id = `tpl-${input.key.replace(/\./g, "-")}`;
              const label = input.required ? `${input.label} *` : input.label;
              return (
                <Field key={input.key} data-invoice-field={input.key}>
                  <FieldLabel htmlFor={id}>{label}</FieldLabel>
                  {input.control === "date" ? (
                    <DatePickerField
                      id={id}
                      value={effectiveValue}
                      onChange={(next) => onChange(input.key, next)}
                      disabled={disabled}
                      className="invoice-control"
                    />
                  ) : input.computed ? (
                    <Input id={id} type="text" readOnly value={input.control === "money" ? groupAmount(effectiveValue) : effectiveValue} className="invoice-control text-start tabular-nums" data-ltr />
                  ) : input.control === "money" ? (
                    <DecimalField
                      id={id}
                      value={effectiveValue}
                      allowNegative={input.key === "totals.adjustment"}
                      onChange={(next) => onChange(input.key, next)}
                      disabled={disabled}
                    />
                  ) : input.control === "month" ? (
                    <MonthPickerField
                      id={id}
                      value={effectiveValue}
                      onChange={(next) => onChange(input.key, next)}
                      disabled={disabled}
                      disabledMonths={input.key === "doc.billingPeriod" ? takenMonths : undefined}
                      className="invoice-control"
                    />
                  ) : input.optionsFrom === "invoiceCategories" ? (
                    <CategorySelect
                      id={id}
                      value={effectiveValue}
                      options={categoryOptions}
                      loading={categoryOptions === null}
                      disabled={disabled}
                      onChange={(next) => onChange(input.key, next)}
                      onAddOption={async (label) => {
                        const saved = await addInvoiceCategoryOption(label);
                        cachedCategoryOptions = saved.options;
                        setCategoryOptions(saved.options);
                      }}
                    />
                  ) : input.control === "select" ? (
                    <ErpDropdown
                      id={id}
                      value={effectiveValue}
                      options={selectOptions(input.options, effectiveValue)}
                      onChange={(next) => onChange(input.key, next)}
                      disabled={disabled}
                      placeholder="Select"
                      className="invoice-control w-full"
                      matchTriggerWidth
                    />
                  ) : (
                    <DraftInput
                      id={id}
                      value={effectiveValue}
                      disabled={disabled}
                      inputMode={input.control === "number" ? "decimal" : undefined}
                      onChange={(next) => onChange(input.key, next)}
                      className="invoice-control text-start"
                    />
                  )}
                  {input.key === "doc.billingPeriod" && takenMonths.includes(effectiveValue.slice(0, 7)) ? (
                    <p role="alert" className="mt-1 text-xs text-destructive">
                      This customer already has a bill for this month. Pick another month.
                    </p>
                  ) : null}
                </Field>
              );
            })}
            </div>
            ))}
            {section === "meter" && resolution.states.some((state) => isBillHistoryKey(state.input.key)) ? (
              <BillHistoryCard resolution={resolution} onChange={onChange} disabled={disabled} />
            ) : null}
          </section>
        );
      })}
      {defaultsSection ? null : defaultsBlock}
    </div>
  );
}

/** Totals of the electricity bill, shown beside the form in place of the standard totals. */
export function UtilityBillSummary({
  resolution,
  embedded = false,
  registration,
  rental = false,
  templateId = UTILITY_BILL_TEMPLATE_ID,
}: {
  resolution: UtilityBillResolution;
  embedded?: boolean;
  /** Selected customer's registration; when set, the tax regulations panel is shown under the total. */
  registration?: TaxRegistration;
  /** Monthly rental bill: no energy or tax rows and no tax panel, only the rent totals below. */
  rental?: boolean;
  /** Bill template. The backup bill's administrative fee is its own PKR line, with no surcharge line. */
  templateId?: string;
}) {
  const { t } = useI18n();
  const c = resolution.calc;
  const rows: { label: string; value: string }[] = rental
    ? []
    : [
        { label: t("invoice.templateSummary.energy"), value: formatMoney(c.energyCharges) },
        { label: t("invoice.templateSummary.gst"), value: formatMoney(c.gstAmount) },
        { label: "Extra tax", value: formatMoney(c.extraTax) },
        { label: "Further tax", value: formatMoney(c.furtherTax) },
        { label: "Income tax", value: formatMoney(c.incomeTax) },
      ];
  const billRows: { label: string; value: string }[] = [
    { label: t("invoice.templateSummary.currentBill"), value: formatMoney(c.currentBill) },
    // The electricity bill's per-bill amount is the administrative fee; rental keeps its arrears line.
    // The backup bill's administrative fee is the PKR figure, and it already is the late charge.
    ...(isBackupBillTemplateId(templateId) ? [{ label: t("invoice.templateSummary.arrears"), value: formatMoney(c.arrears) }] : []),
    { label: rental ? t("invoice.templateSummary.arrears") : "Administrative fee", value: formatMoney(rental ? c.arrears : c.adminFee) },
    { label: t("invoice.templateSummary.adjustment"), value: formatMoney(c.adjustment) },
    ...(isBackupBillTemplateId(templateId)
      ? []
      : [{ label: t("invoice.templateSummary.lateSurcharge"), value: formatMoney(c.lateSurcharge) }]),
  ];
  return (
    <section
      className={embedded ? "invoice-totals invoice-bill-summary invoice-totals-embedded" : "invoice-totals invoice-bill-summary"}
      aria-label={t("invoice.templateSummary.title")}
    >
      <h2 className="-mt-2 text-center text-sm font-bold">{t("invoice.templateSummary.title")}</h2>
      {rows.length > 0 ? (
        <>
          <dl className="invoice-template-summary__rows mt-5 space-y-3 text-sm">
            {rows.map((row) => (
              <div key={row.label} className="invoice-template-summary__row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          <div className="invoice-template-summary__divider" aria-hidden="true" />
        </>
      ) : null}
      <dl className={`invoice-template-summary__rows space-y-3 text-sm${rows.length > 0 ? "" : " mt-5"}`}>
        {billRows.map((row) => (
          <div key={row.label} className="invoice-template-summary__row">
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="invoice-grand-total min-w-0 max-w-full rounded-2xl px-4 py-4" data-invoice-field="totalPayable">
        <p className="text-xs font-medium">{t("invoice.templateSummary.totalPayable")}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{formatMoney(c.totalPayable)}</p>
        <p className="mt-3 flex justify-between gap-4 text-sm">
          <span>{t("invoice.templateSummary.payableAfterDue")}</span>
          <span className="font-semibold tabular-nums">{formatMoney(c.payableAfterDueDate)}</span>
        </p>
        {c.amountInWords ? <p className="invoice-amount-words mt-2 break-words text-sm text-ink/75">{c.amountInWords}</p> : null}
      </div>
      {!embedded && registration && !rental ? (
        <TaxRegulationPanel
          registration={registration}
          value={c.energyCharges}
          salesTax={c.gstAmount}
          furtherTax={c.furtherTax}
          commercial={
            resolution.effective("meter.type").trim().toLowerCase() === "commercial"
              ? {
                  extraTax: c.extraTax,
                  incomeTax: c.incomeTax,
                  extraTaxPercent: extraTaxPercentFor(c.energyCharges),
                  gstPercent: c.taxRate,
                  furtherTaxPercent: c.energyCharges > 0 && c.furtherTax > 0 ? Math.round((c.furtherTax / c.energyCharges) * 10_000) / 100 : COMMERCIAL_FURTHER_TAX_PERCENT,
                }
              : undefined
          }
        />
      ) : null}
      {!embedded && rental ? (
        <RentalBillBreakdownPanel
          currentBill={c.currentBill}
          arrears={c.arrears}
          lateSurcharge={c.lateSurcharge}
          lateSurchargePercent={Number(resolution.effective("totals.lateSurchargePercent")) || 0}
          billingPeriod={resolution.effective("doc.billingPeriod")}
          dueDate={resolution.effective("doc.dueDate")}
        />
      ) : null}
    </section>
  );
}
