"use client";

import { DatePickerField } from "@/components/date-picker-field";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import { RECEIVABLE_STATUSES } from "@/lib/collections/status";
import { defaultBillingFilters, sanitizeBillingFilters, type BillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import { BillingField, CONTROL } from "./billing-ui";

export function filtersFromParams(params: URLSearchParams): BillingFilters {
  return sanitizeBillingFilters({ period: params.get("period") as BillingFilters["period"], dateField: params.get("dateField") as BillingFilters["dateField"],
    from: params.get("from") ?? "", to: params.get("to") ?? "", partyType: (params.get("partyType") ?? "") as BillingFilters["partyType"],
    partyName: params.get("partyName") ?? "", employeeName: params.get("employee") ?? "", status: params.get("status") ?? "", overdueOnly: params.get("overdue") === "1",
    q: params.get("q") ?? "", sort: (params.get("sort") ?? "") as BillingFilters["sort"], dir: params.get("dir") === "desc" ? "desc" : "asc", page: Number(params.get("page") ?? 1), pageSize: Number(params.get("pageSize") ?? 25) });
}

export function filtersToParams(filters: BillingFilters) {
  const defaults = defaultBillingFilters();
  const patch: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(filters)) {
    const urlKey = key === "employeeName" ? "employee" : key === "overdueOnly" ? "overdue" : key;
    patch[urlKey] = value === defaults[key as keyof BillingFilters] ? null : typeof value === "boolean" ? (value ? "1" : null) : String(value) || null;
  }
  return patch;
}

export function filterChips(filters: BillingFilters): { label: string; clear: Partial<BillingFilters> }[] {
  const result: { label: string; clear: Partial<BillingFilters> }[] = [];
  if (filters.q) result.push({ label: `Search: ${filters.q}`, clear: { q: "" } });
  if (filters.period !== "all") result.push({ label: filters.period === "custom" ? `${filters.from || "Start"} → ${filters.to || "End"}` : `This ${filters.period === "weekly" ? "week" : filters.period === "monthly" ? "month" : "quarter"}`, clear: { period: "all", from: "", to: "" } });
  if (filters.dateField === "invoice") result.push({ label: "Invoice date", clear: { dateField: "due" } });
  if (filters.partyType) result.push({ label: `Type: ${filters.partyType}`, clear: { partyType: "" } });
  if (filters.partyName) result.push({ label: filters.partyName, clear: { partyName: "" } });
  if (filters.employeeName) result.push({ label: `Employee: ${filters.employeeName}`, clear: { employeeName: "" } });
  if (filters.status) result.push({ label: RECEIVABLE_STATUSES.find((item) => item.key === filters.status)?.label ?? filters.status, clear: { status: "" } });
  if (filters.overdueOnly) result.push({ label: "Overdue only", clear: { overdueOnly: false } });
  return result;
}

export const PERIOD_OPTIONS = [{ value: "all", label: "All dates" }, { value: "weekly", label: "This week" }, { value: "monthly", label: "This month" }, { value: "quarterly", label: "This quarter" }, { value: "custom", label: "Custom dates" }];

export function BillingFilterFields({ filters, onChange, parties = [], employees = [], loading = false, includeSearch = false }: {
  filters: BillingFilters; onChange: (patch: Partial<BillingFilters>) => void; parties?: string[]; employees?: string[]; loading?: boolean; includeSearch?: boolean;
}) {
  return <div className="space-y-5">
    {includeSearch ? <BillingField label="Search"><Input aria-label="Audience search" value={filters.q} onChange={(event) => onChange({ q: event.target.value })} placeholder="Party, invoice or phone" className={CONTROL} /></BillingField> : null}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <BillingField label="Period"><ErpDropdown aria-label="Date period" value={filters.period} options={PERIOD_OPTIONS} onChange={(value) => onChange({ period: value as BillingFilters["period"] })} className={CONTROL} /></BillingField>
      <BillingField label="Date applies to"><ErpDropdown aria-label="Date field" value={filters.dateField} options={[{ value: "due", label: "Due date" }, { value: "invoice", label: "Invoice date" }]} onChange={(value) => onChange({ dateField: value as "due" | "invoice" })} className={CONTROL} /></BillingField>
    </div>
    {filters.period === "custom" ? <div className="grid grid-cols-2 gap-3"><BillingField label="From"><DatePickerField id="billing-filter-from" value={filters.from} onChange={(from) => onChange({ from })} className={CONTROL} /></BillingField><BillingField label="To"><DatePickerField id="billing-filter-to" value={filters.to} onChange={(to) => onChange({ to })} className={CONTROL} /></BillingField></div> : null}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <BillingField label="Party type"><ErpDropdown aria-label="Party type" value={filters.partyType} options={[{ value: "", label: "All types" }, { value: "company", label: "Company" }, { value: "employee", label: "Employee" }, { value: "individual", label: "Individual" }]} onChange={(value) => onChange({ partyType: value as BillingFilters["partyType"] })} className={CONTROL} /></BillingField>
      <BillingField label="Collection status"><ErpDropdown aria-label="Collection status" value={filters.status} options={[{ value: "", label: "All statuses" }, ...RECEIVABLE_STATUSES.filter((s) => s.key !== "paid" && s.key !== "written_off").map((s) => ({ value: s.key, label: s.label }))]} onChange={(status) => onChange({ status })} className={CONTROL} /></BillingField>
      <BillingField label="Party"><ErpDropdown aria-label="Party" value={filters.partyName} loading={loading} options={[{ value: "", label: "All parties" }, ...[...new Set([...parties, filters.partyName].filter(Boolean))].map((name) => ({ value: name, label: name }))]} onChange={(partyName) => onChange({ partyName })} className={CONTROL} /></BillingField>
      <BillingField label="Employee"><ErpDropdown aria-label="Employee" value={filters.employeeName} loading={loading} options={[{ value: "", label: "All employees" }, ...[...new Set([...employees, filters.employeeName].filter(Boolean))].map((name) => ({ value: name, label: name }))]} onChange={(employeeName) => onChange({ employeeName })} className={CONTROL} /></BillingField>
    </div>
    <BillingField label="Sort invoices"><ErpDropdown aria-label="Sort invoices" value={`${filters.sort}:${filters.dir}`} options={[
      { value: "dueDate:asc", label: "Due date · oldest first" }, { value: "dueDate:desc", label: "Due date · newest first" },
      { value: "balance:desc", label: "Balance · highest first" }, { value: "balance:asc", label: "Balance · lowest first" },
      { value: "partyName:asc", label: "Party name · A–Z" }, { value: "invoiceNo:asc", label: "Invoice number" },
      { value: "invoiceDate:desc", label: "Invoice date · newest first" }, { value: "lastSent:desc", label: "Most recently reminded" },
      { value: "amount:desc", label: "Invoice total · highest first" }, { value: "age:desc", label: "Most overdue first" },
    ]} onChange={(value) => { const [sort, dir] = value.split(":"); onChange({ sort: sort as BillingFilters["sort"], dir: dir as BillingFilters["dir"] }); }} className={CONTROL} /></BillingField>
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={filters.overdueOnly} onChange={(event) => onChange({ overdueOnly: event.target.checked })} className="size-4 accent-[var(--color-forest)]" />Overdue invoices only</label>
  </div>;
}
