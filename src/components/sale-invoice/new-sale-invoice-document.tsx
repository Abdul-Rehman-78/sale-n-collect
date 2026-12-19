"use client";

import type { PartyRecord } from "@/actions/parties";
import { SaleInvoiceNewEnter } from "@/components/sale-invoice-new-enter";
import { useDeferredEditorLookups } from "@/components/document-editor/use-deferred-editor-lookups";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";
import type { InvoiceTemplateOption } from "@/lib/invoice-templates/options";
import { SaleInvoiceWorkspace } from "./invoice-workspace";

const EMPTY_ITEMS: CatalogItemRecord[] = [];
const EMPTY_PARTIES: PartyRecord[] = [];
const EMPTY_LOCATIONS: { id: string; name: string }[] = [];
const EMPTY_TEMPLATES: PrintFormatTemplateSummary[] = [];
const EMPTY_SEED = {
  items: EMPTY_ITEMS,
  parties: EMPTY_PARTIES,
  locations: EMPTY_LOCATIONS,
  printTemplates: EMPTY_TEMPLATES,
  defaultPrintTemplateId: null,
  initialPrintTemplateId: null,
  fbrEditorData: null,
};

export function NewSaleInvoiceDocument({
  type,
  defaultDate,
  documentCaps,
  showGrandTotalInWords,
  invoiceTemplates,
}: {
  type: string;
  defaultDate: string;
  documentCaps: DocumentCaps;
  showGrandTotalInWords: boolean;
  invoiceTemplates?: InvoiceTemplateOption[];
}) {
  const data = useDeferredEditorLookups({ enabled: true, active: true, fiscalize: true, fastSaleInvoice: true, seed: EMPTY_SEED });

  return (
    <SaleInvoiceNewEnter enabled>
      <SaleInvoiceWorkspace
        type={type}
        defaultDate={defaultDate}
        items={data.items}
        parties={data.parties}
        locations={data.locations}
        printTemplates={data.printTemplates}
        defaultPrintTemplateId={data.defaultPrintTemplateId}
        initialPrintTemplateId={data.initialPrintTemplateId}
        fbrEditorData={data.fbrEditorData}
        documentCaps={documentCaps}
        showGrandTotalInWords={showGrandTotalInWords}
        invoiceTemplates={invoiceTemplates}
        lookupsReady={data.lookupsReady}
        lookupsError={data.lookupsFailed}
        onRetryLookups={data.retryLookups}
      />
    </SaleInvoiceNewEnter>
  );
}
