"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { LineInput, SaveDocumentInput } from "@/actions/documents";
import { ensureCatalogItemFromLine } from "@/actions/items";
import { catalogItemKey, dedupeCatalogItems, mergeCatalogPreservingLocal, type CatalogItemRecord } from "@/lib/catalog-item-utils";
import { mergeById } from "@/lib/editor-lookup-hydrate";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM } from "@/lib/documents";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { DOCUMENT_META } from "@/lib/nav";
import { dedupeParties } from "@/lib/party-utils";
import { catalogLinePatch } from "@/lib/catalog-line-patch";
import {
  applyCatalogItemUrdu,
  catalogBlurUrdu,
  preserveUrduOnNonDescriptionPatch,
} from "@/lib/document-line-urdu";
import type { DocumentLineState } from "@/lib/document-line-state";
import { savedLineInput, normalizeInvoiceLine } from "@/lib/sale-invoice-input";
import { createLineHsAutofill } from "@/lib/line-hs-autofill-client";
import type { SaleDocumentWorkspaceProps } from "./types";
import { parseSalesQuotationConfig, salesQuotationDescription, salesQuotationTableTotal, type SalesQuotationConfig } from "@/lib/sales-quotation";
import { DEFAULT_QUOTATION_TABLE } from "@/lib/collections/quotation-table";

export type DraftSaleLine = DocumentLineState & { clientId: string };

export type SaleFormValues = {
  date: string;
  partyId: string;
  locationId: string;
  /** Customer purchase order number (sales orders and challans). */
  poNo: string;
  /** Print layout chosen for this document; empty means the company default. */
  printFormatId: string;
  notes: string;
  discount: number;
  lines: DraftSaleLine[];
  quotation: SalesQuotationConfig;
};

function emptyLine(taxOn: boolean): LineInput {
  return savedLineInput({
    itemId: CUSTOM_ITEM_ID,
    itemCode: "",
    description: "",
    uomCode: DEFAULT_LINE_UOM,
    qty: 1,
    rate: 0,
    taxRate: taxOn ? 18 : 0,
    hsCode: "",
    saleType: DEFAULT_SALE_TYPE,
  });
}

function initialValues(props: SaleDocumentWorkspaceProps): SaleFormValues {
  const { doc } = props;
  const taxOn = DOCUMENT_META[props.type]?.taxDefault !== false;
  const lines: LineInput[] = doc?.lines.length ? doc.lines.map(savedLineInput) : [emptyLine(taxOn)];
  const quotation = parseSalesQuotationConfig(doc?.quotationConfig);
  if (props.type === "sale_quotation" && !doc?.quotationConfig && doc?.lines.length) {
    quotation.table = {
      columns: DEFAULT_QUOTATION_TABLE.columns,
      rows: doc.lines.map((line) => [line.description || "", "", String(Number(line.amount) || Number(line.qty) * Number(line.rate) || "")]),
    };
  }
  if (!quotation.dueDate) quotation.dueDate = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  return {
    date: doc?.date || props.defaultDate,
    partyId: doc?.partyId || "",
    locationId: doc?.locationId || props.locations[0]?.id || "",
    poNo: doc?.poNo || "",
    printFormatId: props.initialPrintTemplateId || "",
    notes: doc?.notes || "",
    discount: doc?.discount ?? 0,
    lines: lines.map((line, i) => ({ ...line, clientId: `line-${i}` })),
    quotation,
  };
}

export function useSaleDocumentForm(props: SaleDocumentWorkspaceProps) {
  const taxOn = DOCUMENT_META[props.type]?.taxDefault !== false;
  const [values, setState] = useState(() => initialValues(props));
  const current = useRef(values);
  const [baseline, setBaseline] = useState(() => JSON.stringify(values));
  const [recoveredId, setRecoveredId] = useState<string>();
  const [incompleteSave, setIncompleteSave] = useState(false);
  const [catalogItems, setCatalogItems] = useState(() => dedupeCatalogItems(props.items));
  const catalogRef = useRef(catalogItems);
  const [partyOptions, setPartyOptions] = useState(() => dedupeParties(props.parties));
  const counter = useRef(values.lines.length);
  const catalogJobs = useRef(new Map<string, Promise<void>>());

  function updateValues(update: Partial<SaleFormValues> | ((old: SaleFormValues) => SaleFormValues)) {
    const next = typeof update === "function" ? update(current.current) : { ...current.current, ...update };
    current.current = next;
    setState(next);
  }

  function updateLine(clientId: string, patch: Partial<DocumentLineState>) {
    updateValues((old) => ({
      ...old,
      lines: old.lines.map((line) =>
        line.clientId === clientId
          ? ({ ...preserveUrduOnNonDescriptionPatch(line, patch), clientId: line.clientId } as DraftSaleLine)
          : line,
      ),
    }));
  }

  function setLineUrdu(clientId: string, text: string) {
    updateLine(clientId, { descriptionUr: text });
  }
  const hsManual = useRef(new Set<string>());
  const [hsLookupPending, setHsLookupPending] = useState<ReadonlySet<string>>(() => new Set());
  /* eslint-disable react-hooks/refs -- HS autofill reads `current` only inside blur/event callbacks */
  const hsAutofill = useMemo(
    () =>
      createLineHsAutofill({
        getLine: (clientId) => current.current.lines.find((line) => line.clientId === clientId),
        getAllClientIds: () => current.current.lines.map((line) => line.clientId),
        updateLine,
        hsManual,
        setLineLoading: (clientId, loading) => {
          setHsLookupPending((prev) => {
            const has = prev.has(clientId);
            if (loading === has) return prev;
            const next = new Set(prev);
            if (loading) next.add(clientId);
            else next.delete(clientId);
            return next;
          });
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  /* eslint-enable react-hooks/refs */

  function addCatalogItem(item: CatalogItemRecord) {
    const old = catalogRef.current;
    if (old.some((row) => row.id === item.id || catalogItemKey(row) === catalogItemKey(item))) return;
    catalogRef.current = [...old, item];
    setCatalogItems(catalogRef.current);
  }

  function addParty(party: typeof partyOptions[number]) {
    setPartyOptions((old) => dedupeParties([...old.filter((row) => row.id !== party.id), party], party.id));
  }

  const lookupsHydrated = useRef(false);
  useEffect(() => {
    if (props.lookupsReady !== true || lookupsHydrated.current) return;
    lookupsHydrated.current = true;
    const wasClean = JSON.stringify(current.current) === baseline;
    const nextCatalog = mergeCatalogPreservingLocal(catalogRef.current, props.items);
    catalogRef.current = nextCatalog;
    setCatalogItems(nextCatalog);
    setPartyOptions((currentParties) => dedupeParties(mergeById(currentParties, props.parties)));
    if (!current.current.locationId && props.locations[0]) {
      updateValues({ locationId: props.locations[0].id });
    }
    if (wasClean) setBaseline(JSON.stringify(current.current));
  }, [baseline, props.items, props.locations, props.lookupsReady, props.parties]);

  function addLine() {
    const line = { ...emptyLine(taxOn), clientId: `line-${counter.current++}` };
    updateValues((old) => ({ ...old, lines: [...old.lines, line] }));
    return line.clientId;
  }

  function removeLine(clientId: string) {
    hsAutofill.clearClient(clientId);
    if (current.current.lines.length > 1) {
      updateValues((old) => ({ ...old, lines: old.lines.filter((line) => line.clientId !== clientId) }));
    }
  }

  function selectItem(clientId: string, itemId: string) {
    const item = catalogRef.current.find((row) => row.id === itemId);
    if (!item) return;
    hsManual.current.delete(clientId);
    hsAutofill.clearStale(clientId);
    updateValues((old) => {
      const row = old.lines.find((line) => line.clientId === clientId);
      if (!row) return old;
      const nextRow = { ...row, ...applyCatalogItemUrdu(row, item), ...catalogLinePatch(item, row, taxOn, "sale") };
      return {
        ...old,
        lines: old.lines.map((line) => (line.clientId === clientId ? nextRow : line)),
      };
    });
    if (!item.hsCode?.trim()) hsAutofill.runImmediate(clientId);
  }

  function commitLine(clientId: string): Promise<void> {
    const running = catalogJobs.current.get(clientId);
    if (running) return running;
    const line = current.current.lines.find((row) => row.clientId === clientId);
    if (!line || line.itemId !== CUSTOM_ITEM_ID || !line.description.trim()) return Promise.resolve();
    const job = (async () => {
      try {
        const createUrdu = catalogBlurUrdu(line, { name: line.description, nameUr: "", isNew: true });
        const result = await ensureCatalogItemFromLine(
          {
            itemId: line.itemId,
            itemCode: line.itemCode,
            description: line.description,
            hsCode: line.hsCode,
            rate: line.rate,
            taxRate: line.taxRate,
            ...(createUrdu.itemNameUr ? { nameUr: createUrdu.itemNameUr } : {}),
          } as Parameters<typeof ensureCatalogItemFromLine>[0],
          { type: props.type, id: props.doc?.id || recoveredId },
        );
        if (!result) return;
        if (result.status === "queued") {
          toast.message("Item queued for catalog sync.");
          return;
        }
        addCatalogItem(result.item);
        const savedItem = result.item as CatalogItemRecord & { nameUr?: string };
        const urdu = catalogBlurUrdu(line, {
          name: savedItem.name,
          nameUr: savedItem.nameUr,
          isNew: result.status === "created",
        });
        const latest = current.current.lines.find((row) => row.clientId === clientId);
        if (
          latest?.itemId === CUSTOM_ITEM_ID &&
          latest.description === line.description &&
          latest.itemCode === line.itemCode
        ) {
          updateLine(clientId, {
            itemId: result.item.id,
            itemCode: result.item.sku,
            description: urdu.description,
            descriptionUr: urdu.descriptionUr,
            hsCode: latest.hsCode || result.item.hsCode,
          });
        }
      } catch {
        /* server may still resolve typed lines */
      } finally {
        catalogJobs.current.delete(clientId);
      }
    })();
    catalogJobs.current.set(clientId, job);
    return job;
  }

  function payload(action: SaveDocumentInput["action"]): SaveDocumentInput {
    const form = current.current;
    const isQuotation = props.type === "sale_quotation";
    const quotationLine = {
      ...emptyLine(false),
      description: salesQuotationDescription(form.quotation.table) || "Quotation",
      qty: 1,
      rate: salesQuotationTableTotal(form.quotation.table),
      taxRate: 0,
    };
    return {
      ...form,
      id: props.doc?.id || recoveredId,
      type: props.type,
      action,
      taxOn,
      ...(isQuotation ? { quotationConfig: JSON.stringify(form.quotation) } : {}),
      ...(isQuotation ? { notes: form.quotation.showQuotationNote ? form.quotation.quotationNote : form.notes } : {}),
      lines: isQuotation ? [quotationLine] : form.lines.map((line) => normalizeInvoiceLine(line, taxOn)),
    };
  }

  function markSaved() {
    setBaseline(JSON.stringify(current.current));
    setIncompleteSave(false);
  }

  return {
    values,
    getValues: () => current.current,
    updateValues,
    updateLine,
    addLine,
    removeLine,
    selectItem,
    setLineUrdu,
    markLineHsCodeManual: hsAutofill.markManual,
    scheduleHsCodeLookup: hsAutofill.schedule,
    runHsCodeLookup: hsAutofill.runImmediate,
    isHsCodeLookupPending: (clientId: string) => hsLookupPending.has(clientId),
    reconcileAllHsCodes: () => hsAutofill.reconcileAll(),
    noteHsDescriptionChange: hsAutofill.noteDescriptionChange,
    cancelHsLookups: hsAutofill.cancelAll,
    commitLine,
    addCatalogItem,
    addParty,
    catalogItems,
    partyOptions,
    scenarioPending: false,
    taxOn,
    payload,
    markSaved,
    adoptIncompleteSave: (id: string) => {
      setRecoveredId(id);
      setIncompleteSave(true);
    },
    documentContext: { type: props.type, id: props.doc?.id || recoveredId },
    dirty: incompleteSave || JSON.stringify(values) !== baseline,
    flushCatalog: () => Promise.all(current.current.lines.map((line) => commitLine(line.clientId))),
    selectScenario: async () => {},
  };
}
