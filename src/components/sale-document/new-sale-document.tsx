"use client";

import { useEffect, useRef, useState } from "react";
import { loadSaleDocumentEditorData } from "@/actions/document-editor-open";
import type { PartyRecord } from "@/actions/parties";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";
import { withTimeout } from "@/lib/async-timeout";
import { SaleDocumentWorkspace } from "./sale-document-workspace";

type EditorPayload = Awaited<ReturnType<typeof loadSaleDocumentEditorData>>;
type LookupPayload = EditorPayload["lookups"];
type TemplatePayload = EditorPayload["templates"];

/** Long enough for a large catalog on a slow connection; short enough that a hung request never leaves dropdowns spinning. */
const LOOKUP_TIMEOUT_MS = 15_000;

const EMPTY_ITEMS: CatalogItemRecord[] = [];
const EMPTY_PARTIES: PartyRecord[] = [];
const EMPTY_LOCATIONS: LookupPayload["locations"] = [];
const EMPTY_TEMPLATES: PrintFormatTemplateSummary[] = [];

export function NewSaleDocument({
  type,
  defaultDate,
  documentCaps,
  showGrandTotalInWords,
}: {
  type: string;
  defaultDate: string;
  documentCaps: DocumentCaps;
  showGrandTotalInWords: boolean;
}) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<LookupPayload | null>(null);
  const [templates, setTemplates] = useState<TemplatePayload | null>(null);
  const [attempt, setAttempt] = useState(0);
  // One request per attempt and document type, even when React re-runs the effect (StrictMode) before the first reply arrives.
  const inFlight = useRef<{ key: string; promise: Promise<EditorPayload> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    // Keyed by type too: the same component can stay mounted when the route switches document type.
    const key = `${attempt}:${type}`;
    if (!inFlight.current || inFlight.current.key !== key) {
      inFlight.current = {
        key,
        // The quotation client picker filters the loaded list in memory; the other documents search the server.
        promise: withTimeout(
          loadSaleDocumentEditorData({ skipParties: type !== "sale_quotation" }),
          LOOKUP_TIMEOUT_MS,
          "Editor lookups timed out.",
        ),
      };
    }
    inFlight.current.promise
      .then(({ lookups, templates: printTemplates }) => {
        if (cancelled) return;
        setData(lookups);
        setTemplates(printTemplates);
        setStatus("ready");
      })
      .catch(() => {
        // Keep failures visible: the editor shows a retry banner and blocks save until lookups load.
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, type]);

  return (
    <SaleDocumentWorkspace
      type={type}
      defaultDate={defaultDate}
      items={data?.items ?? EMPTY_ITEMS}
      parties={data?.parties ?? EMPTY_PARTIES}
      locations={data?.locations ?? EMPTY_LOCATIONS}
      printTemplates={templates?.printTemplates ?? EMPTY_TEMPLATES}
      defaultPrintTemplateId={templates?.defaultPrintTemplateId ?? null}
      initialPrintTemplateId={templates?.initialPrintTemplateId ?? null}
      documentCaps={documentCaps}
      showGrandTotalInWords={showGrandTotalInWords}
      lookupsReady={status === "ready"}
      lookupsError={status === "error"}
      onRetryLookups={() => setAttempt((value) => value + 1)}
    />
  );
}
