/** URL segment for a document — prefers human-readable number (e.g. SI-0024). */
export function documentRef(doc: { id: string; number?: string | null }) {
  const num = doc.number?.trim();
  return num ? encodeURIComponent(num) : doc.id;
}

export function documentHref(type: string, doc: { id: string; number?: string | null }) {
  return `/docs/${type}/${documentRef(doc)}`;
}

export function documentPrintHref(
  type: string,
  doc: { id: string; number?: string | null },
  query?: Record<string, string>
) {
  const base = `${documentHref(type, doc)}/print`;
  if (!query || !Object.keys(query).length) return base;
  const params = new URLSearchParams(query);
  return `${base}?${params.toString()}`;
}

/** Minimal print layout for snapshot PDF (no preview chrome / zoom). */
export function documentPrintEmbedHref(type: string, doc: { id: string; number?: string | null }) {
  return documentPrintHref(type, doc, { embed: "1" });
}

export function documentPrintEmbedHrefFromPrintHref(printHref: string): string {
  const url = new URL(printHref, "http://local");
  url.searchParams.set("embed", "1");
  return `${url.pathname}${url.search}`;
}

export function documentInvoicePdfApiHref(
  type: string,
  doc: { id: string; number?: string | null },
) {
  const ref = documentRef(doc);
  return `/api/docs/${type}/${ref}/invoice-pdf`;
}

export function documentInvoicePdfApiHrefFromPrintHref(printHref: string): string {
  const url = new URL(printHref, "http://local");
  const segments = url.pathname.split("/").filter(Boolean);
  const printIdx = segments.lastIndexOf("print");
  if (printIdx < 3 || segments[0] !== "docs") {
    throw new Error("Invalid print URL");
  }
  const type = segments[1];
  const ref = segments[2];
  return `/api/docs/${type}/${ref}/invoice-pdf`;
}

/** Full HTML of an electricity bill (template-rendered, not the React print page). */
export function documentInvoiceHtmlHref(
  type: string,
  doc: { id: string; number?: string | null },
) {
  return `/api/docs/${type}/${documentRef(doc)}/invoice-html`;
}

/** True for documents printed from an invoice template bundle instead of the React print page. */
export function usesInvoiceTemplateBundle(doc: { invoiceTemplateId?: string | null }) {
  return Boolean(doc.invoiceTemplateId) && doc.invoiceTemplateId !== "inv_fbr_tax_standard";
}
