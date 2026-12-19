"use client";

import { Kpi } from "@/components/ui/kpi";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Ban, Copy, Download, FileText, Pencil, Plus, Search } from "lucide-react";
import {
  listCollectionQuotations,
  saveCollectionQuotation,
  voidCollectionInvoice,
  type CollectionQuotationRow,
} from "@/actions/collections-invoices";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerField } from "@/components/date-picker-field";
import { CollectionClientCombobox } from "@/components/collections/collection-client-combobox";
import { QuotationTableEditor } from "@/components/collections/quotation-table-editor";
import {
  DEFAULT_QUOTATION_TABLE,
  parseQuotationTable,
  quotationAmountColumnIndex,
  quotationTableDescription,
  quotationTableTotal,
  type QuotationTable,
} from "@/lib/collections/quotation-table";
import { RECEIVABLE_WORKSPACE_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { formatNtnOrCnicInputAsYouType } from "@/lib/format";
import { formatDisplayPhone, formatPhoneInputAsYouType } from "@/lib/phone";
import { validateReceivableForm, type ReceivableFormIssue } from "@/lib/collections/receivable-form";
import { cn } from "@/lib/utils";
import { pkr } from "@/lib/format";
import { amountInWordsPkrForLocale } from "@/lib/number-to-words";
import type { PartyRecord } from "@/lib/party-record";

const PARTY_TYPES = [
  { value: "company", label: "Company" },
  { value: "employee", label: "Employee" },
  { value: "individual", label: "Individual" },
];

const VALID_FOR_DAYS = [7, 15, 30, 45];

type QuotationForm = {
  id?: string;
  partyId: string | null;
  partyType: string;
  partyName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  projectRef: string;
  invoiceDate: string;
  dueDate: string;
  taxId: string;
  showQuotationNote: boolean;
  quotationNote: string;
};

type QuotationStatus = "active" | "expiring" | "expired" | "void";
type StatusFilter = "all" | "active" | QuotationStatus;

const STATUS_STYLE: Record<QuotationStatus, { label: string; pill: string; text: string; bar: string }> = {
  active: { label: "Active", pill: "bg-[var(--color-lime)] text-[var(--color-ink-solid)]", text: "text-emerald-700 dark:text-emerald-300", bar: "bg-emerald-600" },
  expiring: { label: "Expiring", pill: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200", text: "text-amber-800 dark:text-amber-300", bar: "bg-amber-500" },
  expired: { label: "Expired", pill: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200", text: "text-red-700 dark:text-red-300", bar: "bg-red-500" },
  void: { label: "Void", pill: "bg-muted text-muted-foreground", text: "text-muted-foreground", bar: "bg-muted-foreground/50" },
};

const SELECT_PILL = "bg-foreground text-background";

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(iso: string, days: number) {
  const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86_400_000).toISOString().slice(0, 10);
}

function dayDiff(fromIso: string, toIso: string) {
  const ms = (iso: string) => {
    const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(toIso) - ms(fromIso)) / 86_400_000);
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "—";
  return `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
}

function emptyForm(): QuotationForm {
  return {
    partyId: null,
    partyType: "company",
    partyName: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    projectRef: "",
    invoiceDate: today(),
    dueDate: addDays(today(), 30),
    taxId: "",
    showQuotationNote: false,
    quotationNote: "",
  };
}

function describeRow(row: CollectionQuotationRow) {
  const issued = String(row.issueDate ?? "").slice(0, 10);
  const until = String(row.dueDate ?? "").slice(0, 10);
  const now = today();
  const daysLeft = until ? dayDiff(now, until) : 0;
  let status: QuotationStatus = "active";
  if (row.status === "void") status = "void";
  else if (until && daysLeft < 0) status = "expired";
  else if (until && daysLeft <= 7) status = "expiring";
  const span = issued && until ? Math.max(1, dayDiff(issued, until)) : 1;
  const elapsed = issued ? Math.min(1, Math.max(0, dayDiff(issued, now) / span)) : 0;
  let leftLabel: string;
  if (status === "void") leftLabel = "Voided";
  else if (status === "expired") leftLabel = `Expired ${Math.abs(daysLeft)} ${Math.abs(daysLeft) === 1 ? "day" : "days"} ago`;
  else if (!until) leftLabel = "No expiry";
  else if (daysLeft === 0) leftLabel = "Expires today";
  else leftLabel = `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
  return { issued, until, status, pct: Math.round(elapsed * 100), leftLabel };
}

function StatusPill({ status }: { status: QuotationStatus }) {
  const style = STATUS_STYLE[status];
  return <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap", style.pill)}>{style.label}</span>;
}

function StepHeading({ n, title, hint }: { n: number; title: string; hint: string }) {
  return (
    <div className="flex items-center gap-3.5">
      <span aria-hidden className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-violet-200 text-[15px] font-bold text-violet-900 dark:bg-violet-500/25 dark:text-violet-100">{n}</span>
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}

const CARD = "rounded-[var(--radius-card)] bg-card p-5 sm:p-6";
const FIELD_LABEL = "flex flex-col gap-2 text-[13px] font-semibold text-foreground/80";
const FIELD = "min-h-12 rounded-2xl border-0 bg-[var(--color-field)] px-4 text-[15px]";

/** Company logo (or initial) and name shown at the top of the quotation preview cards. */
function QuotationPreviewBrand({ companyName }: { companyName: string }) {
  const name = companyName.trim() || "Your company";
  return (
    <div className="min-w-0">
      <span className="block truncate text-sm font-bold">{name}</span>
    </div>
  );
}

export function CollectionQuotationWorkspace({
  initialQuotations,
  companyName,
  canManage,
  canVoid,
}: {
  initialQuotations: CollectionQuotationRow[];
  companyName: string;
  canManage: boolean;
  canVoid: boolean;
}) {
  const [rows, setRows] = useState(initialQuotations);
  const [editing, setEditing] = useState<QuotationForm | null>(null);
  const [table, setTable] = useState<QuotationTable>(DEFAULT_QUOTATION_TABLE);
  const [touched, setTouched] = useState<Set<ReceivableFormIssue["field"]>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const form = editing ?? emptyForm();
  const formCheck = useMemo(
    () => validateReceivableForm({
      partyName: form.partyName,
      contactPhone: form.contactPhone,
      description: quotationTableDescription(table),
      amountTotal: quotationTableTotal(table),
      invoiceDate: form.invoiceDate,
      dueDate: form.dueDate,
      taxId: form.taxId,
    }),
    [form.partyName, form.contactPhone, form.invoiceDate, form.dueDate, form.taxId, table],
  );

  const described = useMemo(() => rows.map((row, index) => ({ row, index, ...describeRow(row) })), [rows]);
  const recentParties = useMemo(() => [...new Set(rows.map((row) => row.partyName).filter(Boolean))].slice(0, 3), [rows]);

  function fieldIssue(field: ReceivableFormIssue["field"]) {
    if (formCheck.ok || (!submitted && !touched.has(field))) return null;
    const issue = formCheck.issues.find((entry) => entry.field === field);
    if (!issue) return null;
    return field === "description" ? "Add at least one quotation row." : issue.message;
  }

  function openNew() {
    setEditing(emptyForm());
    setTable(DEFAULT_QUOTATION_TABLE);
    setTouched(new Set());
    setSubmitted(false);
  }

  function openEdit(row: CollectionQuotationRow, duplicate = false) {
    setEditing({
      id: duplicate ? undefined : row.id,
      partyId: row.partyId ?? null,
      partyType: "company",
      partyName: row.partyName,
      contactName: row.contactName ?? "",
      contactEmail: row.contactEmail ?? "",
      contactPhone: row.contactPhone ? formatDisplayPhone(row.contactPhone) : "",
      projectRef: row.projectRef ?? "",
      invoiceDate: duplicate ? today() : String(row.issueDate ?? "").slice(0, 10),
      dueDate: duplicate ? addDays(today(), 30) : String(row.dueDate ?? "").slice(0, 10),
      taxId: row.taxId ?? "",
      showQuotationNote: Boolean(row.showQuotationNote),
      quotationNote: row.quotationNote ?? "",
    });
    setTable(parseQuotationTable(row.quotationConfig) ?? DEFAULT_QUOTATION_TABLE);
    setTouched(new Set());
    setSubmitted(false);
  }

  function closeEditor() {
    if (!pending) setEditing(null);
  }

  function updateForm(partial: Partial<QuotationForm>) {
    setEditing((current) => current ? { ...current, ...partial } : current);
  }

  function save() {
    setSubmitted(true);
    if (!editing || !formCheck.ok) return;
    startTransition(async () => {
      const result = await saveCollectionQuotation({
        ...editing,
        amountTotal: quotationTableTotal(table),
        quotationConfig: JSON.stringify(table),
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      setRows(await listCollectionQuotations());
      setEditing(null);
    });
  }

  function voidQuotation(id: string) {
    startTransition(async () => {
      const result = await voidCollectionInvoice(id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      setRows(await listCollectionQuotations());
    });
  }

  /* ------------------------------------------------------------------ EDITOR */
  if (editing) {
    const total = quotationTableTotal(table);
    const amountIndex = quotationAmountColumnIndex(table);
    const windowDays = dayDiff(form.invoiceDate, form.dueDate);
    const editingNo = editing.id ? rows.find((row) => row.id === editing.id)?.invoiceNo : null;
    const filledRows = table.rows.filter((row) => row.some((cell) => cell.trim()));
    const previewRows = filledRows.length ? filledRows : [];
    const gridCols = `repeat(${table.columns.length}, minmax(0, 1fr))`;

    return (
      <div className="erp-english-only-pane erp-main-safe-bottom space-y-6 pb-8 [zoom:0.9]" dir="ltr" lang="en">
        <AppHeaderSlot>
          <span className="inline-flex min-h-9 items-center gap-2 rounded-full bg-card px-3.5 text-[13px] font-semibold text-foreground/80">
            <span className="size-2 rounded-full bg-violet-500" />{editingNo ? editingNo : "Draft"}
          </span>
        </AppHeaderSlot>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <form
            id="collection-quotation-form"
            noValidate
            onSubmit={(event) => { event.preventDefault(); save(); }}
            onBlurCapture={(event) => {
              const field = event.target.closest<HTMLElement>("[data-quotation-field]")?.dataset.quotationField as ReceivableFormIssue["field"] | undefined;
              if (field) setTouched((previous) => new Set(previous).add(field));
            }}
            className="min-w-0 space-y-4"
          >
            {/* 1 — party */}
            <section className={cn(CARD, "space-y-5")} aria-label="Party">
              <StepHeading n={1} title="Who is it for?" hint="Same details you would enter for a receivable." />
              <div className="flex flex-wrap items-center gap-3">
                <div role="group" aria-label="Party type" className="inline-flex gap-1 rounded-full bg-[var(--color-field)] p-1">
                  {PARTY_TYPES.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      aria-pressed={form.partyType === type.value}
                      onClick={() => updateForm({ partyType: type.value })}
                      className={cn("min-h-11 rounded-full px-5 text-sm font-semibold", form.partyType === type.value ? "bg-[var(--color-forest)] text-white" : "text-foreground/75")}
                    >{type.label}</button>
                  ))}
                </div>
                {recentParties.length ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] text-muted-foreground">Recent</span>
                    {recentParties.map((name) => (
                      <button key={name} type="button" onClick={() => updateForm({ partyName: name, partyId: null })} className="min-h-11 rounded-full border border-border bg-card px-4 text-[13px] font-semibold">{name}</button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
                <div data-quotation-field="partyName" className={FIELD_LABEL}>
                  <label htmlFor="quotation-party-name">Party name *</label>
                  <CollectionClientCombobox
                    id="quotation-party-name"
                    value={form.partyName}
                    selectedPartyId={form.partyId}
                    onValueChange={(partyName) => updateForm({ partyName, partyId: null })}
                    onSelectParty={(party: PartyRecord) => {
                      const rawTax = party.ntn || party.cnic;
                      const nextTaxId = rawTax
                        ? /[A-Za-z]/.test(rawTax)
                          ? rawTax
                          : formatNtnOrCnicInputAsYouType(rawTax)
                        : "";
                      updateForm({
                        partyId: party.id,
                        partyName: party.name,
                        contactPhone: party.phone ? formatDisplayPhone(party.phone) : form.contactPhone,
                        contactEmail: party.email || form.contactEmail,
                        contactName: party.contactName || form.contactName,
                        taxId: nextTaxId || form.taxId,
                      });
                    }}
                    placeholder="Search Maintain clients or type a new name"
                    className={FIELD}
                    aria-required
                    aria-invalid={Boolean(fieldIssue("partyName"))}
                  />
                  {fieldIssue("partyName") ? <span className="block text-xs font-normal text-destructive">{fieldIssue("partyName")}</span> : null}
                </div>
                <label data-quotation-field="contactPhone" className={FIELD_LABEL}>WhatsApp phone *<Input value={form.contactPhone} onChange={(event) => updateForm({ contactPhone: formatPhoneInputAsYouType(event.target.value) })} className={FIELD} inputMode="tel" placeholder="0300 1234567" aria-invalid={Boolean(fieldIssue("contactPhone"))} />{fieldIssue("contactPhone") ? <span className="block text-xs font-normal text-destructive">{fieldIssue("contactPhone")}</span> : null}</label>
                <label className={FIELD_LABEL}>Contact name<Input value={form.contactName} onChange={(event) => updateForm({ contactName: event.target.value })} className={FIELD} /></label>
                <label className={FIELD_LABEL}>Contact email<Input type="email" inputMode="email" value={form.contactEmail} onChange={(event) => updateForm({ contactEmail: event.target.value })} className={FIELD} /></label>
                <label data-quotation-field="taxId" className={FIELD_LABEL}>CNIC or NTN<Input value={form.taxId} onChange={(event) => updateForm({ taxId: formatNtnOrCnicInputAsYouType(event.target.value) })} className={cn(FIELD, "tabular-nums")} inputMode="numeric" placeholder="7-digit NTN or 13-digit CNIC" aria-invalid={Boolean(fieldIssue("taxId"))} />{fieldIssue("taxId") ? <span className="block text-xs font-normal text-destructive">{fieldIssue("taxId")}</span> : null}</label>
                <label className={FIELD_LABEL}>Project reference<Input value={form.projectRef} onChange={(event) => updateForm({ projectRef: event.target.value })} className={FIELD} /></label>
              </div>
            </section>

            {/* 2 — validity */}
            <section className={cn(CARD, "space-y-5")} aria-label="Validity">
              <StepHeading n={2} title="How long is it valid?" hint="Pick a window, or set the exact date." />
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                <label data-quotation-field="invoiceDate" className={FIELD_LABEL}>Quotation date *<DatePickerField value={form.invoiceDate} onChange={(invoiceDate) => updateForm({ invoiceDate, dueDate: addDays(invoiceDate, Math.max(0, windowDays)) })} futureYears={1} className="h-12 min-h-12 rounded-2xl bg-[var(--color-field)] px-4" />{fieldIssue("invoiceDate") ? <span className="block text-xs font-normal text-destructive">{fieldIssue("invoiceDate")}</span> : null}</label>
                <label data-quotation-field="dueDate" className={FIELD_LABEL}>Valid until *<DatePickerField value={form.dueDate} onChange={(dueDate) => updateForm({ dueDate })} futureYears={10} className="h-12 min-h-12 rounded-2xl bg-[var(--color-field)] px-4" />{fieldIssue("dueDate") ? <span className="block text-xs font-normal text-destructive">{fieldIssue("dueDate")}</span> : null}</label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[13px] text-muted-foreground">Valid for</span>
                {VALID_FOR_DAYS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={windowDays === days}
                    onClick={() => updateForm({ dueDate: addDays(form.invoiceDate, days) })}
                    className={cn("min-h-11 rounded-full border px-[18px] text-sm font-semibold", windowDays === days ? "border-foreground bg-foreground text-background" : "border-border bg-card")}
                  >{days} days</button>
                ))}
                <span className="ml-2 text-[13px] text-muted-foreground">{windowDays >= 0 ? `Ends on ${formatDate(form.dueDate)}` : "Valid-until is before the quotation date"}</span>
              </div>
            </section>

            {/* 3 — lines */}
            <section className={cn(CARD, "space-y-5")} aria-label="Quotation lines">
              <StepHeading n={3} title="What are you quoting?" hint="Name your columns, then fill one card per line." />
              <QuotationTableEditor value={table} onChange={setTable} />
              {fieldIssue("description") ? <p className="text-xs font-normal text-destructive">{fieldIssue("description")}</p> : null}
              {fieldIssue("amountTotal") ? <p className="text-xs font-normal text-destructive">{fieldIssue("amountTotal")}</p> : null}
              <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 px-1">
                <span className="text-[13px] font-semibold text-muted-foreground">Total</span>
                <span className="text-[26px] font-bold tracking-tight tabular-nums">{pkr(total)}</span>
              </div>
            </section>

            {/* 4 — note */}
            <section className={cn(CARD, "space-y-4 py-5")} aria-label="Note">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-[17px] font-bold">Note above the footer</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">Prints a short line at the bottom of the quotation.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.showQuotationNote}
                  aria-label="Show note above footer"
                  onClick={() => updateForm({ showQuotationNote: !form.showQuotationNote })}
                  className="flex h-11 w-14 shrink-0 items-center"
                >
                  <span className={cn("relative block h-[30px] w-[52px] rounded-full transition-colors", form.showQuotationNote ? "bg-[var(--color-forest)]" : "bg-muted-foreground/40")}>
                    <span className={cn("absolute top-[3px] size-6 rounded-full bg-white transition-all", form.showQuotationNote ? "left-[25px]" : "left-[3px]")} />
                  </span>
                </button>
              </div>
              {form.showQuotationNote ? (
                <label className={FIELD_LABEL}>
                  Note
                  <textarea
                    value={form.quotationNote}
                    onChange={(event) => updateForm({ quotationNote: event.target.value })}
                    rows={3}
                    placeholder="e.g. Prices exclude sales tax."
                    className="w-full resize-y rounded-2xl border-0 bg-[var(--color-field)] px-4 py-3 text-[15px] font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
              ) : null}
            </section>
          </form>

          {/* live preview rail */}
          <aside aria-label="Live preview" className="space-y-3.5 xl:sticky xl:top-4">
            <div className="space-y-1 rounded-[var(--radius-card)] bg-[var(--color-lime)] px-6 py-5 text-[#1b2a00]">
              <p className="text-[13px] font-semibold">Total amount</p>
              <p className="break-words text-[32px] font-bold leading-tight tracking-tight tabular-nums">{pkr(total)}</p>
              <p className="text-[13px]">{amountInWordsPkrForLocale(total)}</p>
            </div>
            <div className="space-y-3.5 rounded-[var(--radius-card)] bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Live preview</p>
              <div className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] p-5">
                <div className="flex items-center justify-between">
                  <QuotationPreviewBrand companyName={companyName} />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Quotation</span>
                </div>
                <div>
                  <p className="text-xl font-bold tracking-tight">{editingNo ?? "New quotation"}</p>
                  <p className={cn("mt-1 text-[13px]", form.partyName.trim() ? "text-foreground/80" : "text-muted-foreground")}>{form.partyName.trim() ? `Prepared for ${form.partyName.trim()}` : "Party name appears here"}</p>
                  {form.projectRef.trim() ? <p className="mt-0.5 text-xs text-muted-foreground">Ref: {form.projectRef.trim()}</p> : null}
                </div>
                <div className="flex gap-5">
                  <div><p className="text-[11px] font-semibold text-muted-foreground">ISSUED</p><p className="mt-0.5 text-[13px] font-semibold">{formatDate(form.invoiceDate)}</p></div>
                  <div><p className="text-[11px] font-semibold text-muted-foreground">VALID UNTIL</p><p className="mt-0.5 text-[13px] font-semibold">{formatDate(form.dueDate)}</p></div>
                </div>
                <div className="grid items-baseline gap-x-2.5 gap-y-2 border-t border-[var(--color-border-subtle)] pt-3" style={{ gridTemplateColumns: gridCols }}>
                  {table.columns.map((column, index) => (
                    <span key={`ph-${index}`} className={cn("break-words text-xs text-muted-foreground", column.bold ? "font-bold" : "font-medium", index === amountIndex && "text-right")}>{column.name}</span>
                  ))}
                  {previewRows.length
                    ? previewRows.flatMap((row, rowIndex) => table.columns.map((_, index) => (
                        <span key={`pc-${rowIndex}-${index}`} className={cn("break-words text-xs tabular-nums", index === amountIndex ? "text-right font-semibold" : "font-medium", !(row[index] ?? "").trim() && "text-muted-foreground/60")}>{(row[index] ?? "").trim() || "—"}</span>
                      )))
                    : [0, 1].flatMap((rowIndex) => table.columns.map((_, index) => (
                        <span key={`pe-${rowIndex}-${index}`} className={cn("text-xs text-muted-foreground/50", index === amountIndex && "text-right")}>{index === amountIndex ? "0" : "· · ·"}</span>
                      )))}
                </div>
                {form.showQuotationNote ? <p className="break-words border-t border-dashed border-[var(--color-border-subtle)] pt-2.5 text-xs text-muted-foreground">{form.quotationNote || "Your note appears here."}</p> : null}
                <div className="flex items-baseline justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-3">
                  <span className="text-xs font-semibold text-muted-foreground">TOTAL</span>
                  <span className="text-[17px] font-bold tabular-nums">{pkr(total)}</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Button type="button" className={cn(RECEIVABLE_WORKSPACE_ACTION_BTN, "min-h-[54px] flex-[2_1_11rem] rounded-full text-base")} disabled={pending} onClick={save}>{pending ? "Saving…" : "Save quotation"}</Button>
              <Button type="button" variant="outline" className="min-h-[54px] flex-1 basis-24 rounded-full border-0 bg-card text-base" disabled={pending} onClick={closeEditor}>Cancel</Button>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------------------- LIST */
  const open = described.filter((entry) => entry.status === "active" || entry.status === "expiring");
  const expiring = described.filter((entry) => entry.status === "expiring");
  const month = today().slice(0, 7);
  const monthCount = described.filter((entry) => entry.issued.startsWith(month)).length;
  const closedCount = described.filter((entry) => entry.status === "expired" || entry.status === "void").length;
  const sum = (list: typeof described) => list.reduce((total, entry) => total + entry.row.total, 0);

  const tabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: described.length },
    { id: "active", label: "Active", count: open.length },
    { id: "expiring", label: "Expiring soon", count: expiring.length },
    { id: "expired", label: "Expired", count: described.filter((entry) => entry.status === "expired").length },
    { id: "void", label: "Void", count: described.filter((entry) => entry.status === "void").length },
  ];

  const needle = query.trim().toLowerCase();
  const visible = described.filter((entry) => {
    const tabOk = filter === "all" ? true : filter === "active" ? (entry.status === "active" || entry.status === "expiring") : entry.status === filter;
    return tabOk && (!needle || entry.row.partyName.toLowerCase().includes(needle) || entry.row.invoiceNo.toLowerCase().includes(needle));
  });
  const selected = described.find((entry) => entry.row.id === selectedId) ?? visible[0] ?? described[0] ?? null;

  return (
    <div className="erp-english-only-pane erp-main-safe-bottom space-y-6 pb-8 [zoom:0.9]" dir="ltr" lang="en">
      {canManage ? (
        <>
          <AppHeaderSlot>
            <Button type="button" className={cn(RECEIVABLE_WORKSPACE_ACTION_BTN, "min-h-11 rounded-full px-5")} onClick={openNew}>New quotation<Plus className="size-[18px]" /></Button>
          </AppHeaderSlot>
          <Button type="button" className={cn(RECEIVABLE_WORKSPACE_ACTION_BTN, "min-h-12 w-full rounded-full md:hidden")} onClick={openNew}>New quotation<Plus className="size-[18px]" /></Button>
        </>
      ) : null}

      {!rows.length ? (
        <section className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] bg-card px-5 py-16 text-center">
          <FileText className="size-8 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <p className="font-medium">No quotations yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">Create a quotation with the same party and billing details used in Pending Cash List.</p>
          {canManage ? <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={openNew}><Plus className="size-4" />New quotation</Button> : null}
        </section>
      ) : (
        <>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))]">
            <Kpi tone="hero" label="Open value" prefix="Rs" value={sum(open).toLocaleString("en-PK", { maximumFractionDigits: 0 })} caption={`${open.length} ${open.length === 1 ? "quotation" : "quotations"} still valid`} />
            <Kpi tone="warn" litWhen={expiring.length} label="Expiring in 7 days" value={String(expiring.length)} caption={`Rs ${sum(expiring).toLocaleString("en-PK", { maximumFractionDigits: 0 })} to follow up`} />
            <Kpi label="Issued this month" value={String(monthCount)} caption={new Date().toLocaleString("en-US", { month: "long", year: "numeric" })} />
            <Kpi tone="info" label="Expired or void" value={String(closedCount)} caption="Closed out, not counted as open" />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Filter by status" className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-card p-1.5">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={filter === tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={cn("inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold", filter === tab.id ? SELECT_PILL : "text-foreground/75")}
                >
                  {tab.label}
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", filter === tab.id ? "bg-background/20" : "bg-[var(--color-field)]")}>{tab.count}</span>
                </button>
              ))}
            </div>
            <label className="relative block min-w-[12.5rem] flex-1 basis-60">
              <span className="sr-only">Search quotations</span>
              <Search className="pointer-events-none absolute left-[18px] top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search party or quotation no." className="h-[52px] rounded-full border-0 bg-card pl-[46px] pr-5 text-[15px]" />
            </label>
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="min-w-0 space-y-2.5">
              {visible.map((entry) => {
                const style = STATUS_STYLE[entry.status];
                const on = selected?.row.id === entry.row.id;
                return (
                  <button
                    key={entry.row.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSelectedId(entry.row.id)}
                    className={cn(
                      "flex w-full flex-wrap items-center gap-x-5 gap-y-3.5 rounded-[22px] border-2 bg-card px-5 py-4 text-left",
                      on ? "border-violet-400 bg-violet-50 dark:bg-violet-500/10" : "border-transparent",
                    )}
                  >
                    <span className="flex min-w-[13rem] flex-1 items-center gap-3.5">
                      <PartyAvatar name={entry.row.partyName} phone={entry.row.contactPhone} className="size-[46px]" />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-base font-semibold">{entry.row.partyName}</span>
                        <span className="text-[13px] text-muted-foreground">{entry.row.invoiceNo} · issued {formatDate(entry.issued)}</span>
                      </span>
                    </span>
                    <span className="flex min-w-[9.5rem] flex-1 basis-44 flex-col gap-[7px]">
                      <span className={cn("text-[13px] font-semibold", style.text)}>{entry.leftLabel}</span>
                      <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", style.bar)} style={{ width: `${entry.pct}%` }} /></span>
                      <span className="text-xs text-muted-foreground">Valid until {formatDate(entry.until)}</span>
                    </span>
                    <span className="ml-auto flex items-center gap-4">
                      <span className="whitespace-nowrap text-lg font-bold tracking-tight tabular-nums">{pkr(entry.row.total)}</span>
                      <StatusPill status={entry.status} />
                    </span>
                  </button>
                );
              })}
              {!visible.length ? <div className="rounded-[var(--radius-card)] bg-card px-6 py-10 text-center text-[15px] text-muted-foreground">No quotations match this filter.</div> : null}
            </div>

            {selected ? (
              <aside aria-label="Selected quotation" className="xl:sticky xl:top-4">
                <div className="space-y-4 rounded-[var(--radius-card)] bg-card p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Preview</span>
                    <StatusPill status={selected.status} />
                  </div>
                  <div className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] p-5">
                    <div className="flex items-center justify-between">
                      <QuotationPreviewBrand companyName={companyName} />
                      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Quotation</span>
                    </div>
                    <div>
                      <p className="text-[22px] font-bold tracking-tight">{selected.row.invoiceNo}</p>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">Prepared for {selected.row.partyName}</p>
                    </div>
                    <div className="flex gap-5">
                      <div><p className="text-[11px] font-semibold text-muted-foreground">ISSUED</p><p className="mt-0.5 text-[13px] font-semibold">{formatDate(selected.issued)}</p></div>
                      <div><p className="text-[11px] font-semibold text-muted-foreground">VALID UNTIL</p><p className="mt-0.5 text-[13px] font-semibold">{formatDate(selected.until)}</p></div>
                    </div>
                    <div aria-hidden className="space-y-[7px]">
                      <span className="block h-2 w-full rounded-full bg-muted" />
                      <span className="block h-2 w-[82%] rounded-full bg-muted" />
                      <span className="block h-2 w-[64%] rounded-full bg-muted" />
                    </div>
                    <div className="border-t border-[var(--color-border-subtle)] pt-3">
                      <div className="flex items-baseline justify-between gap-3"><span className="text-xs font-semibold text-muted-foreground">TOTAL</span><span className="text-lg font-bold tabular-nums">{pkr(selected.row.total)}</span></div>
                      <p className="mt-1 text-xs text-muted-foreground">{amountInWordsPkrForLocale(selected.row.total)}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canManage && selected.status !== "void" ? (
                      <Button type="button" className={cn(RECEIVABLE_WORKSPACE_ACTION_BTN, "min-h-12 flex-1 basis-32 rounded-full")} disabled={pending} onClick={() => openEdit(selected.row)}><Pencil className="size-4" />Edit</Button>
                    ) : null}
                    <Button type="button" variant="outline" className="min-h-12 flex-1 basis-32 rounded-full" nativeButton={false} render={<a href={`/api/collections/invoices/${encodeURIComponent(selected.row.id)}/pdf`} target="_blank" rel="noreferrer" />}><Download className="size-4" />PDF</Button>
                  </div>
                  <div className="flex items-center justify-between">
                    {canManage ? <button type="button" disabled={pending} onClick={() => openEdit(selected.row, true)} className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold"><Copy className="size-4" />Duplicate</button> : <span />}
                    {canVoid && selected.status !== "void" ? <button type="button" disabled={pending} onClick={() => voidQuotation(selected.row.id)} className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold text-destructive"><Ban className="size-4" />Void quotation</button> : null}
                  </div>
                </div>
              </aside>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
