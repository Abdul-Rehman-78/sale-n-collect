"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { documentEditorLookups } from "@/lib/lookups";
import { getPrintTemplatePickerData } from "@/actions/print-formats";

/** Catalog, parties, and locations for a new document. Does not load FBR reference data. */
async function loadDocumentEditorLookupsImpl(options?: { skipParties?: boolean }) {
  const { items, parties, locations } = await documentEditorLookups({ skipParties: options?.skipParties });
  return { items, parties, locations };
}

/** Lookups and print templates in one request, so the editor opens with a single server action. */
async function loadSaleDocumentEditorDataImpl(options?: { skipParties?: boolean }) {
  const [lookups, templates] = await Promise.all([
    loadDocumentEditorLookupsImpl(options),
    loadSaleDocumentPrintTemplatesImpl(),
  ]);
  return { lookups, templates };
}

/** Print templates for a sale document editor. Ordering and challan layouts use the same template list as invoices. */
async function loadSaleDocumentPrintTemplatesImpl(documentId?: string | null) {
  const picker = await getPrintTemplatePickerData(documentId);
  return {
    printTemplates: picker.templates,
    defaultPrintTemplateId: picker.defaultTemplateId ?? null,
    initialPrintTemplateId: picker.selectedTemplateId || null,
  };
}


// CPU audit #7 (P1): every editor action reports its own cost.
export async function loadDocumentEditorLookups(...args: Parameters<typeof loadDocumentEditorLookupsImpl>): ReturnType<typeof loadDocumentEditorLookupsImpl> {
  return meterCpu("action:document-editor-open.loadDocumentEditorLookups", () => loadDocumentEditorLookupsImpl(...args));
}

export async function loadSaleDocumentPrintTemplates(...args: Parameters<typeof loadSaleDocumentPrintTemplatesImpl>): ReturnType<typeof loadSaleDocumentPrintTemplatesImpl> {
  return meterCpu("action:document-editor-open.loadSaleDocumentPrintTemplates", () => loadSaleDocumentPrintTemplatesImpl(...args));
}

export async function loadSaleDocumentEditorData(...args: Parameters<typeof loadSaleDocumentEditorDataImpl>): ReturnType<typeof loadSaleDocumentEditorDataImpl> {
  return meterCpu("action:document-editor-open.loadSaleDocumentEditorData", () => loadSaleDocumentEditorDataImpl(...args));
}
