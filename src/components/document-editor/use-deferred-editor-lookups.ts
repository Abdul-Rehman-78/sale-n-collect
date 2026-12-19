"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { loadFiscalEditorData, loadSaleInvoiceEditorData } from "@/actions/document-editor-fiscal";
import { loadDocumentEditorLookups } from "@/actions/document-editor-open";
import { withTimeout } from "@/lib/async-timeout";
import { mergeById } from "@/lib/editor-lookup-hydrate";
import { measureInvoiceStage } from "@/lib/invoice-performance";
import type { PartyRecord } from "@/actions/parties";
import type { FbrEditorData } from "@/components/fbr-line-fields";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";

type LocationRecord = { id: string; name: string };

export type DeferredEditorSeed = {
  items?: CatalogItemRecord[];
  parties: PartyRecord[];
  locations: LocationRecord[];
  printTemplates?: PrintFormatTemplateSummary[];
  defaultPrintTemplateId?: string | null;
  initialPrintTemplateId?: string | null;
  fbrEditorData?: FbrEditorData | null;
};

type EditorPayload = {
  items: CatalogItemRecord[];
  parties: PartyRecord[];
  locations: LocationRecord[];
  printTemplates: PrintFormatTemplateSummary[];
  defaultPrintTemplateId: string | null;
  initialPrintTemplateId: string | null;
  fbrEditorData: FbrEditorData | null;
};

const EMPTY_ITEMS: CatalogItemRecord[] = [];
const EMPTY_TEMPLATES: PrintFormatTemplateSummary[] = [];

export type DeferredEditorLookups = EditorPayload & {
  lookupsReady: boolean;
  lookupsFailed: boolean;
  retryLookups: () => void;
  ensureLoaded: () => Promise<EditorPayload>;
};

const LOOKUP_TIMEOUT_MS = 15_000;

function seedPayload(seed: DeferredEditorSeed): EditorPayload {
  return {
    items: seed.items ?? EMPTY_ITEMS,
    parties: seed.parties,
    locations: seed.locations,
    printTemplates: seed.printTemplates ?? EMPTY_TEMPLATES,
    defaultPrintTemplateId: seed.defaultPrintTemplateId ?? null,
    initialPrintTemplateId: seed.initialPrintTemplateId ?? null,
    fbrEditorData: seed.fbrEditorData ?? null,
  };
}

/**
 * Catalog, parties, print templates, and FBR lists for an open document.
 * View mode keeps the seed (the document's own party). Editing starts the fetch.
 */
export function useDeferredEditorLookups(options: {
  enabled: boolean;
  active: boolean;
  fiscalize: boolean;
  fastSaleInvoice?: boolean;
  documentId?: string;
  seed: DeferredEditorSeed;
}): DeferredEditorLookups {
  const seedRef = useRef(options.seed);
  useEffect(() => {
    seedRef.current = options.seed;
  }, [options.seed]);
  const [payload, setPayload] = useState<EditorPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const started = useRef<Promise<EditorPayload> | null>(null);
  const { enabled, active, fiscalize, documentId, fastSaleInvoice } = options;

  const load = useCallback(() => {
    if (started.current) return started.current;
    setFailed(false);
    const run = (async () => {
      const { lookups, fiscal } = fastSaleInvoice
        ? await measureInvoiceStage("invoice lookups", () => withTimeout(loadSaleInvoiceEditorData(documentId), LOOKUP_TIMEOUT_MS, "Editor lookups timed out."))
        : await Promise.all([
            measureInvoiceStage("editor lookups", () => withTimeout(loadDocumentEditorLookups(), LOOKUP_TIMEOUT_MS, "Editor lookups timed out.")),
            fiscalize ? measureInvoiceStage("fiscal lookups", () => withTimeout(loadFiscalEditorData(documentId), LOOKUP_TIMEOUT_MS, "FBR lookups timed out.")) : Promise.resolve(null),
          ]).then(([lookups, fiscal]) => ({ lookups, fiscal }));
      const seed = seedRef.current;
      const next: EditorPayload = {
        items: lookups.items,
        // Keep the seed (the document's own party): lookups may skip the full party list for server-searched pickers.
        parties: mergeById(seed.parties, lookups.parties),
        locations: lookups.locations,
        printTemplates: fiscal?.printTemplates.length ? fiscal.printTemplates : (seed.printTemplates ?? EMPTY_TEMPLATES),
        defaultPrintTemplateId: fiscal ? fiscal.defaultPrintTemplateId : (seed.defaultPrintTemplateId ?? null),
        initialPrintTemplateId: fiscal
          ? fiscal.initialPrintTemplateId || seed.initialPrintTemplateId || null
          : (seed.initialPrintTemplateId ?? null),
        fbrEditorData: fiscal ? fiscal.fbrEditorData : (seed.fbrEditorData ?? null),
      };
      setFailed(false);
      setPayload(next);
      return next;
    })().catch((error: unknown) => {
      started.current = null;
      setFailed(true);
      throw error;
    });
    started.current = run;
    return run;
  }, [documentId, fiscalize, fastSaleInvoice]);

  useEffect(() => {
    if (!enabled || !active) return;
    void load().catch(() => {
      toast.error("Could not load editor data.");
    });
  }, [active, enabled, load]);

  const retryLookups = useCallback(() => {
    void load().catch(() => undefined);
  }, [load]);

  const current = !enabled || !payload ? seedPayload(options.seed) : payload;
  return {
    ...current,
    lookupsReady: Boolean(enabled && payload),
    lookupsFailed: Boolean(enabled && failed && !payload),
    retryLookups,
    ensureLoaded: load,
  };
}
