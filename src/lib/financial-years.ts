export type FinancialYearInput = { id?: string; name: string; startDate: string; endDate: string; makeCurrent?: boolean };
export type FinancialYearFieldErrors = Partial<Record<"name" | "startDate" | "endDate", string>>;

export function isRealIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateFinancialYear(input: FinancialYearInput):
  { ok: true } | { ok: false; message: string; fieldErrors: FinancialYearFieldErrors } {
  const fieldErrors: FinancialYearFieldErrors = {};
  if (!input.name.trim()) fieldErrors.name = "Enter a financial-year name.";
  if (!isRealIsoDate(input.startDate)) fieldErrors.startDate = "Select a valid start date.";
  if (!isRealIsoDate(input.endDate)) fieldErrors.endDate = "Select a valid end date.";
  if (!fieldErrors.startDate && !fieldErrors.endDate && input.startDate >= input.endDate) fieldErrors.endDate = "End date must be after the start date.";
  const message = Object.values(fieldErrors)[0];
  return message ? { ok: false, message, fieldErrors } : { ok: true };
}

export function suggestFinancialYear(years: { startDate: string; endDate: string }[], now = new Date()) {
  let year = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const latest = years.filter((row) => isRealIsoDate(row.endDate)).sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
  if (latest) {
    const end = new Date(`${latest.endDate}T00:00:00Z`);
    year = Math.max(year, end.getUTCFullYear() + (end.getUTCMonth() >= 6 ? 1 : 0));
  }
  return { name: `FY ${year}-${String(year + 1).slice(-2)}`, startDate: `${year}-07-01`, endDate: `${year + 1}-06-30` };
}

/** Existing documents keep their accounting period when saved again. */
export function documentFinancialYearId(existing: { fyId?: string | null } | null | undefined, currentId?: string) {
  return existing ? existing.fyId : currentId;
}
