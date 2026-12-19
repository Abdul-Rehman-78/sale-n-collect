import type { PrintDetail, PrintPreviewData } from "@/components/print/print-preview-page";
import { formatNumber, formatPrintDate } from "@/lib/format";
import { DOCUMENT_META } from "@/lib/nav";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";

/** The document fields the print preview header and side cards show. Saved and draft documents both fit. */
export type PrintPreviewSource = {
  type: string;
  number: string;
  date: string;
  status?: string | null;
  grandTotal?: number | null;
  totalPayable?: number | null;
  invoiceTemplateId?: string | null;
  dueDate?: string | null;
  billingPeriod?: string | null;
};

export type PrintPreviewParty = {
  name: string;
  phone?: string | null;
  ntn: string;
  cnic?: string | null;
  address: string;
  province?: string | null;
};

/**
 * Side-card data for every invoice print view. The saved print route and the pre-post preview both build it here,
 * so the two screens show the same header, total card, billed-to block and invoice details.
 */
export function buildPrintPreviewData(
  doc: PrintPreviewSource,
  party: PrintPreviewParty | null,
  links: { backHref?: string; pdfHref?: string; locationName?: string } = {},
): PrintPreviewData {
  const meta = DOCUMENT_META[doc.type];
  const title = meta?.title ?? "Document";
  const taxId = party ? party.ntn || party.cnic || "" : "";
  const address = party ? [party.address, party.province].filter(Boolean).join(" · ") : "";
  const details = [
    { labelKey: "print.invoiceNo", value: doc.number },
    { labelKey: "print.invoiceDate", value: formatPrintDate(doc.date) },
    doc.dueDate ? { labelKey: "print.dueDate", value: formatPrintDate(doc.dueDate) } : null,
    doc.billingPeriod ? { labelKey: "print.billingPeriod", value: doc.billingPeriod } : null,
    links.locationName && links.locationName !== "—" ? { labelKey: "print.location", value: links.locationName } : null,
  ].filter((row): row is PrintDetail => row !== null);
  return {
    backHref: links.backHref,
    sectionKey: meta?.partyKind === "vendor" ? "print.sectionPurchases" : "print.sectionSales",
    breadcrumbTail: [title, doc.number],
    status: doc.status ?? undefined,
    total: documentPayableAmount(doc) ? formatNumber(documentPayableAmount(doc)) : undefined,
    currency: "PKR",
    totalCaption: `${doc.number} · ${formatPrintDate(doc.date)}`,
    billedTo: party
      ? {
          name: party.name,
          phone: party.phone,
          details: [
            taxId ? { labelKey: "print.ntnCnic", value: taxId } : null,
            address ? { labelKey: "print.address", value: address } : null,
          ].filter((row): row is PrintDetail => row !== null),
        }
      : null,
    details,
    pdfHref: links.pdfHref,
  };
}
