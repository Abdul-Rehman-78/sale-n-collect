import "server-only";

import { billMonthLabel } from "@/lib/document-email/bill-month";
import { fmtDecimal, pkr } from "@/lib/format";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import {
  buildItemsTableHtml,
  buildItemsTablePlain,
} from "@/lib/document-email/placeholders";
import type { TemplateContext } from "@/lib/document-email/types";
import type { Company, Document, DocumentLine, Party } from "@/types/database";

export function buildTemplateContext(params: {
  company: Company;
  party: Party | null;
  doc: Document;
  lines: DocumentLine[];
  signature: string;
  bankDetails: string;
  dueDate?: string;
}): TemplateContext {
  const { company, party, doc, lines, signature, bankDetails, dueDate } = params;
  const itemRows = lines.map((line) => ({
    name: line.description || line.itemCode,
    qty: String(line.qty),
    uom: line.uomCode || "pcs",
    rate: fmtDecimal(line.rate),
    amount: fmtDecimal(line.qty * line.rate),
  }));

  return {
    company_name: company.name,
    party_name: party?.name ?? "",
    doc_type: doc.type,
    doc_number: doc.number,
    doc_date: doc.date,
    due_date: dueDate ?? doc.date,
    bill_month: billMonthLabel(doc.billingPeriod, doc.date),
    po_number: doc.poNo?.trim() ?? "",
    dc_number: doc.deliveryChallanNo?.trim() ?? "",
    invoice_number: doc.number,
    fbr_invoice_number: doc.fbrInvoiceNumber?.trim() ?? doc.fbrIrn?.trim() ?? "",
    currency: "PKR",
    total_amount: pkr(documentPayableAmount(doc)).replace(/^PKR\s*/, "Rs "),
    amount_due: pkr(documentPayableAmount(doc)).replace(/^PKR\s*/, "Rs "),
    items_table: buildItemsTableHtml(itemRows),
    items_table_text: buildItemsTablePlain(itemRows),
    payment_terms: "",
    bank_details: bankDetails,
    signature,
  };
}
