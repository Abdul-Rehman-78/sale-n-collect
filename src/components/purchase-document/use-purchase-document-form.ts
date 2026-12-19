"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { LineInput, SaveDocumentInput } from "@/actions/documents";
import { ensureCatalogItemFromLine } from "@/actions/items";
import { catalogItemKey, dedupeCatalogItems, mergeCatalogPreservingLocal, type CatalogItemRecord } from "@/lib/catalog-item-utils";
import { mergeById } from "@/lib/editor-lookup-hydrate";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM } from "@/lib/documents";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { catalogLinePatch } from "@/lib/catalog-line-patch";
import {
  applyCatalogItemUrdu,
  catalogBlurUrdu,
  preserveUrduOnNonDescriptionPatch,
} from "@/lib/document-line-urdu";
import type { DocumentLineState } from "@/lib/document-line-state";
import { savedLineInput, normalizeInvoiceLine } from "@/lib/sale-invoice-input";
import { createLineHsAutofill } from "@/lib/line-hs-autofill-client";
import { duplicateLineBelow, purchaseTaxOn } from "@/lib/purchase-document-workspace";
import type { PurchaseDocumentWorkspaceProps } from "./types";

export type DraftPurchaseLine = DocumentLineState & { clientId: string };

export type PurchaseFormValues = {
  date: string;
  partyId: string;
  locationId: string;
  poNo: string;
  deliveryChallanNo: string;
  notes: string;
  discount: number;
  lines: DraftPurchaseLine[];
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

function initialValues(props: PurchaseDocumentWorkspaceProps): PurchaseFormValues {
  const { doc } = props;
  const taxOn = purchaseTaxOn(props.type);
  const lines: LineInput[] = doc?.lines.length ? doc.lines.map(savedLineInput) : [emptyLine(taxOn)];
  return {
    date: doc?.date || props.defaultDate,
    partyId: doc?.partyId || "",
    locationId: doc?.locationId || props.locations[0]?.id || "",
    poNo: doc?.poNo || "",
    deliveryChallanNo: doc?.deliveryChallanNo || "",
    notes: doc?.notes || "",
    discount: doc?.discount ?? 0,
    lines: lines.map((line, i) => ({ ...line, clientId: `line-${i}` })),
  };
}

export function usePurchaseDocumentForm(props: PurchaseDocumentWorkspaceProps) {
  const [values, setState] = useState(() => initialValues(props));
  const current = useRef(values);
  const [baseline, setBaseline] = useState(() => JSON.stringify(values));
  const [recoveredId, setRecoveredId] = useState<string>();
  const [incompleteSave, setIncompleteSave] = useState(false);
  const [catalogItems, setCatalogItems] = useState(() => dedupeCatalogItems(props.items));
  const catalogRef = useRef(catalogItems);
  const [partyOptions, setPartyOptions] = useState(props.parties);
  const counter = useRef(values.lines.length);
  const catalogJobs = useRef(new Map<string, Promise<void>>());
  const taxOn = purchaseTaxOn(props.type);

  function updateValues(update: Partial<PurchaseFormValues> | ((old: PurchaseFormValues) => PurchaseFormValues)) {
    const next = typeof update === "function" ? update(current.current) : { ...current.current, ...update };
    current.current = next;
    setState(next);
  }

  function updateLine(clientId: string, patch: Partial<DocumentLineState>) {
    updateValues((old) => ({
      ...old,
      lines: old.lines.map((line) =>
        line.clientId === clientId
          ? ({ ...preserveUrduOnNonDescriptionPatch(line, patch), clientId: line.clientId } as DraftPurchaseLine)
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
    setPartyOptions((old) => [...old.filter((row) => row.id !== party.id), party]);
  }

  const lookupsHydrated = useRef(false);
  useEffect(() => {
    if (props.lookupsReady !== true || lookupsHydrated.current) return;
    lookupsHydrated.current = true;
    const wasClean = JSON.stringify(current.current) === baseline;
    const nextCatalog = mergeCatalogPreservingLocal(catalogRef.current, props.items);
    catalogRef.current = nextCatalog;
    setCatalogItems(nextCatalog);
    setPartyOptions((currentParties) => mergeById(currentParties, props.parties));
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

  function duplicateLine(clientId: string) {
    const nextClientId = `line-${counter.current++}`;
    const lines = duplicateLineBelow(current.current.lines, clientId, nextClientId);
    if (!lines) return;
    if (hsManual.current.has(clientId)) hsAutofill.markManual(nextClientId);
    updateValues({ lines });
    return nextClientId;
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
      const nextRow = { ...row, ...applyCatalogItemUrdu(row, item), ...catalogLinePatch(item, row, taxOn, "purchase") };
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
    return {
      ...form,
      id: props.doc?.id || recoveredId,
      type: props.type,
      action,
      taxOn,
      lines: form.lines.map((line) => normalizeInvoiceLine(line, taxOn)),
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
    duplicateLine,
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
