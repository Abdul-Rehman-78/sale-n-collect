import type { TemplateContext } from "@/lib/document-email/types";

export function buildSmartEmailSubject(
  ctx: TemplateContext,
  doc: { number: string; poNo?: string | null; deliveryChallanNo?: string | null }
): string {
  const inv = doc.number?.trim() || ctx.invoice_number?.trim() || ctx.doc_number?.trim();
  const po = doc.poNo?.trim() || ctx.po_number?.trim();
  const dc = doc.deliveryChallanNo?.trim() || ctx.dc_number?.trim();
  const amount = ctx.total_amount?.trim();
  const company = ctx.company_name?.trim();

  if (po) {
    if (dc) return `Invoice ${inv} against PO ${po} / DC ${dc} – ${amount}`;
    return `Invoice ${inv} against PO ${po} – ${amount}`;
  }
  if (company && inv) {
    return `${company} – Sales invoice ${inv}${amount ? ` (${amount})` : ""}`;
  }
  if (inv && amount) return `Invoice ${inv} – ${amount}`;
  return inv ? `Invoice ${inv}` : "Invoice";
}
