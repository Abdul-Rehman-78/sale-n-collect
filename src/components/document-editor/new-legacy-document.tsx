"use client";

import { useEffect, useState } from "react";
import { loadFiscalEditorData } from "@/actions/document-editor-fiscal";
import { loadDocumentEditorLookups } from "@/actions/document-editor-open";
import type { PartyRecord } from "@/actions/parties";
import { DocumentEditor } from "@/components/document-editor";
import type { DocumentEditorProps } from "@/components/document-editor-form";
import type { FbrEditorData } from "@/components/fbr-line-fields";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";

type LookupPayload = Awaited<ReturnType<typeof loadDocumentEditorLookups>>;

const EMPTY_ITEMS: CatalogItemRecord[] = [];
const EMPTY_PARTIES: PartyRecord[] = [];
const EMPTY_LOCATIONS: LookupPayload["locations"] = [];
const EMPTY_TEMPLATES: PrintFormatTemplateSummary[] = [];

type EditorPayload = LookupPayload & {
  printTemplates: PrintFormatTemplateSummary[];
  defaultPrintTemplateId: string | null;
  initialPrintTemplateId: string | null;
  fbrEditorData: FbrEditorData | null;
};

export function NewLegacyDocument({
  type,
  defaultDate,
  documentCaps,
  showGrandTotalInWords,
  fiscalize,
}: {
  type: string;
  defaultDate: string;
  documentCaps: NonNullable<DocumentEditorProps["documentCaps"]>;
  showGrandTotalInWords: boolean;
  fiscalize: boolean;
}) {
  const [data, setData] = useState<EditorPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    const lookups = loadDocumentEditorLookups();
    const fiscal = fiscalize ? loadFiscalEditorData().catch(() => null) : Promise.resolve(null);
    Promise.all([lookups, fiscal])
      .then(([rows, fiscalData]) => {
        if (cancelled) return;
        setData({
          ...rows,
          printTemplates: fiscalData?.printTemplates ?? EMPTY_TEMPLATES,
          defaultPrintTemplateId: fiscalData?.defaultPrintTemplateId ?? null,
          initialPrintTemplateId: fiscalData?.initialPrintTemplateId ?? null,
          fbrEditorData: fiscalData?.fbrEditorData ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setData({
            items: EMPTY_ITEMS,
            parties: EMPTY_PARTIES,
            locations: EMPTY_LOCATIONS,
            printTemplates: EMPTY_TEMPLATES,
            defaultPrintTemplateId: null,
            initialPrintTemplateId: null,
            fbrEditorData: null,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fiscalize]);

  return (
    <div className="min-w-0 max-w-full">
      <DocumentEditor
        type={type}
        defaultDate={defaultDate}
        items={data?.items ?? EMPTY_ITEMS}
        parties={data?.parties ?? EMPTY_PARTIES}
        locations={data?.locations ?? EMPTY_LOCATIONS}
        printTemplates={data?.printTemplates ?? EMPTY_TEMPLATES}
        defaultPrintTemplateId={data?.defaultPrintTemplateId ?? null}
        initialPrintTemplateId={data?.initialPrintTemplateId ?? null}
        fbrEditorData={data?.fbrEditorData}
        documentCaps={documentCaps}
        showGrandTotalInWords={showGrandTotalInWords}
        lookupsReady={data !== null}
      />
    </div>
  );
}
