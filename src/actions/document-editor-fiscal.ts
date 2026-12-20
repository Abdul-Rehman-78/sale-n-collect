"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { getFbrEditorData } from "@/actions/fbr";
import { getPrintTemplatePickerData } from "@/actions/print-formats";
import { loadDocumentEditorLookups } from "@/actions/document-editor-open";

/** Print templates and FBR editor lists. Loaded only for fiscal document types. */
async function loadFiscalEditorDataImpl(documentId?: string | null, options?: { syncIfMissing?: boolean }) {
  const [templatePicker, fbrEditorData] = await Promise.all([
    getPrintTemplatePickerData(documentId),
    getFbrEditorData(options),
  ]);
  return {
    printTemplates: templatePicker?.templates ?? [],
    defaultPrintTemplateId: templatePicker?.defaultTemplateId ?? null,
    initialPrintTemplateId: templatePicker?.selectedTemplateId ?? null,
    fbrEditorData,
  };
}

/** One client request, with the independent invoice lookup queries running on the server. */
async function loadSaleInvoiceEditorDataImpl(documentId?: string) {
  const [lookups, fiscal] = await Promise.all([
    // The invoice party picker searches the server, so the full party list is not loaded.
    loadDocumentEditorLookups({ skipParties: true }),
    // FBR reference lists can be missing (not synced yet). That must not block the item catalog.
    loadFiscalEditorData(documentId, { syncIfMissing: false }).catch((error: unknown) => {
      console.error("FBR editor data unavailable; loading catalog without it.", error);
      return null;
    }),
  ]);
  return { lookups, fiscal };
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function loadFiscalEditorData(...args: Parameters<typeof loadFiscalEditorDataImpl>): ReturnType<typeof loadFiscalEditorDataImpl> {
  return meterCpu("action:document-editor-fiscal.loadFiscalEditorData", () => loadFiscalEditorDataImpl(...args));
}

export async function loadSaleInvoiceEditorData(...args: Parameters<typeof loadSaleInvoiceEditorDataImpl>): ReturnType<typeof loadSaleInvoiceEditorDataImpl> {
  return meterCpu("action:document-editor-fiscal.loadSaleInvoiceEditorData", () => loadSaleInvoiceEditorDataImpl(...args));
}
