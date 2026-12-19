const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function labelFor(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})/.exec((value ?? "").trim());
  if (!match) return "";
  const month = Number(match[2]);
  if (month < 1 || month > 12) return "";
  return `${MONTHS[month - 1]} ${match[1]}`;
}

/**
 * The month a bill covers, as printed in the email ("Nov 2026"). A bill's billing period wins; documents
 * without one fall back to the month of the document date. Empty when neither is a date.
 */
export function billMonthLabel(billingPeriod: string | null | undefined, docDate: string | null | undefined): string {
  return labelFor(billingPeriod) || labelFor(docDate);
}
