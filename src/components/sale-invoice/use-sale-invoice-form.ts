"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { LineInput, SaveDocumentInput } from "@/actions/documents";
import { ensureCatalogItemFromLine } from "@/actions/items";
import { ensureFbrScenarioBuyer } from "@/actions/fbr-scenario-buyers";
import { catalogItemKey, dedupeCatalogItems, mergeCatalogPreservingLocal, type CatalogItemRecord } from "@/lib/catalog-item-utils";
import { mergeById } from "@/lib/editor-lookup-hydrate";
import { inferLineQtyPackState } from "@/lib/catalog-qty-pricing";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM } from "@/lib/documents";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { buildScenarioInvoiceLine, findScenarioCustomer, scenarioAuditUnitRate } from "@/lib/fbr-scenario-fixture";
import { defaultSandboxScenarioId, getScenarioFixture, invoiceSandboxScenarioIds } from "@/lib/fbr-scenarios";
import { buildSaleTypeChangePatch } from "@/lib/fbr-sale-type-rate";
import { dedupeParties, resolveCanonicalPartyId } from "@/lib/party-utils";
import {
  applyCatalogItemUrdu,
  catalogBlurUrdu,
  preserveUrduOnNonDescriptionPatch,
} from "@/lib/document-line-urdu";
import type { DocumentLineState } from "@/lib/document-line-state";
import { savedLineInput, normalizeInvoiceLine } from "@/lib/sale-invoice-input";
import { createLineHsAutofill } from "@/lib/line-hs-autofill-client";
import type { SaleInvoiceWorkspaceProps } from "./types";
import {
  getPartyMeterSnapshotForBill,
  getPartyPendingBillHistory,
  getTakenBillingPeriods,
  type PartyMeterSnapshot,
} from "@/actions/invoice-templates";
import { todayIso } from "@/lib/format";
import {
  BACKUP_BILL_TEMPLATE_ID,
  RENTAL_BILL_TEMPLATE_ID,
  isBillTemplateId,
  isRentalBillTemplateId,
} from "@/lib/invoice-templates/utility-bill/config";
import {
  resolveUtilityBill,
  type UtilityBillPartyData,
  type UtilityBillResolution,
} from "@/lib/invoice-templates/utility-bill/resolve";
import type { PendingBillHistoryRow } from "@/lib/invoice-templates/utility-bill/pending-history";
import type { PartyRecord } from "@/lib/party-record";

/** The electricity charge line the bill saves, as a line input. */
function billChargeLine(line: UtilityBillResolution["line"]): LineInput {
  return {
    itemId: CUSTOM_ITEM_ID,
    itemCode: "",
    description: line.description,
    hsCode: line.hsCode,
    uomCode: line.uomCode || DEFAULT_LINE_UOM,
    qty: line.qty,
    rate: line.rate,
    taxRate: line.taxRate,
    saleType: DEFAULT_SALE_TYPE,
    valueExSt: line.valueExSt,
  };
}

export type DraftInvoiceLine = DocumentLineState & { clientId: string };
export type FbrInvoiceEnvironment = "sandbox" | "production";

export type InvoiceFormValues = {
  date: string;
  partyId: string;
  locationId: string;
  poNo: string;
  deliveryChallanNo: string;
  notes: string;
  discount: number;
  printFormatId: string;
  invoiceRefNo: string;
  /** Sale return: id of the posted invoice it reverses (chosen from the picker). */
  sourceId: string;
  fbrEnvironment: FbrInvoiceEnvironment;
  /** Matches `fbrEnvironment` after user confirms posting target for this invoice. */
  fbrEnvironmentAck: FbrInvoiceEnvironment | null;
  scenarioId: string;
  /** Centralized invoice template id. The standard FBR invoice unless the company chose another type. */
  invoiceTemplateId: string;
  /** Values for the template's inputs, keyed by manifest input key (e.g. "doc.dueDate"). */
  templateInputs: Record<string, string | number | null | undefined>;
  /** Auto-filled template inputs the user opened for editing. */
  openedTemplateInputs: string[];
  lines: DraftInvoiceLine[];
};

const STANDARD_TEMPLATE_ID = "inv_fbr_tax_standard";

function templateInputsFromDoc(doc: SaleInvoiceWorkspaceProps["doc"]): InvoiceFormValues["templateInputs"] {
  if (!doc) return {};
  const line = doc.lines[0];
  const lineRate = line?.rate;
  const lineQty = line?.qty ?? 0;
  const lineAmount = line?.amount;
  const hasCustomValueExSt =
    typeof lineAmount === "number" &&
    typeof lineRate === "number" &&
    Math.abs(lineAmount - Math.round(lineQty * lineRate * 100) / 100) > 0.01;
  return {
    "doc.billingPeriod": doc.billingPeriod ?? "",
    "doc.dueDate": doc.dueDate ?? "",
    "doc.readingDate": doc.readingDate ?? "",
    "totals.arrears": doc.arrearsAmount ?? 0,
    "totals.adjustment": doc.adjustmentAmount ?? 0,
    "totals.incomeTax": doc.incomeTaxAmount ?? 0,
    "totals.extraTax": doc.extraTaxAmount ?? 0,
    // Keep what the saved bill carries: its further tax and a units-consumed figure that was corrected by hand.
    ...(typeof line?.furtherTax === "number" ? { "totals.furtherTax": line.furtherTax } : {}),
    ...(doc.meterReading &&
    Math.abs(doc.meterReading.consumedUnits - (doc.meterReading.currentReading - doc.meterReading.previousReading)) > 0.001
      ? { "meter.consumedUnits": doc.meterReading.consumedUnits }
      : {}),
    "meter.number": doc.meterReading?.meterNo ?? "",
    "meter.type": doc.meterReading?.meterType ?? "",
    "meter.previousReading": doc.meterReading?.previousReading ?? "",
    "meter.currentReading": doc.meterReading?.currentReading ?? "",
    ...(isRentalBillTemplateId(doc.invoiceTemplateId) && typeof lineRate === "number" && lineRate > 0
      ? { "lines.rate": lineRate }
      : {}),
    ...(hasCustomValueExSt ? { "lines.valueExSt": lineAmount } : {}),
  };
}

function emptyLine(taxOn: boolean): LineInput {
  return savedLineInput({ itemId: CUSTOM_ITEM_ID, itemCode: "", description: "", uomCode: DEFAULT_LINE_UOM, qty: 1, rate: 0, taxRate: taxOn ? 18 : 0, hsCode: "", saleType: DEFAULT_SALE_TYPE });
}

function newLineUntouched(lines: { itemId: string; description: string; hsCode: string; rate: number; qty: number }[]) {
  const line = lines[0];
  if (!line || lines.length !== 1) return false;
  return line.itemId === CUSTOM_ITEM_ID && !line.description.trim() && !line.hsCode.trim() && line.rate === 0 && line.qty === 1;
}

function initialValues(props: SaleInvoiceWorkspaceProps): InvoiceFormValues {
  const { doc, fbrEditorData: fbr } = props;
  const taxOn = props.type !== "sale_invoice_nontax";
  const superadminSandbox = fbr ? fbr.isSandbox : doc?.fbrEnvironment === "sandbox";
  const sandboxScenarios = fbr?.isSandbox ? invoiceSandboxScenarioIds(fbr.assignedScenarios) : [];
  const fbrEnvironment: FbrInvoiceEnvironment =
    doc?.fbrEnvironment === "production"
      ? "production"
      : superadminSandbox
        ? "sandbox"
        : "production";
  const scenarioId =
    superadminSandbox && fbrEnvironment === "sandbox"
      ? doc?.scenarioId || defaultSandboxScenarioId(sandboxScenarios) || ""
      : "";
  const fixture = superadminSandbox && scenarioId ? getScenarioFixture(scenarioId) : undefined;
  let lines: LineInput[] = doc?.lines.length ? doc.lines.map(savedLineInput) : [emptyLine(taxOn)];
  if (!doc && fixture && superadminSandbox && fbr) {
    const catalogItem = props.items.find((item) => item.sku === fixture.itemSku);
    lines = [
      {
        ...buildScenarioInvoiceLine({
          scenarioId,
          saleTypeRates: fbr.saleTypeRates,
          catalogItem,
          taxOn,
        }),
        descriptionUr: "",
      },
    ];
  }
  const parties = dedupeParties(props.parties);
  const initialPartyId =
    doc?.partyId || (!doc && superadminSandbox && scenarioId ? findScenarioCustomer(parties, scenarioId)?.id : "") || "";
  return {
    date: doc?.date || props.defaultDate,
    partyId: initialPartyId ? resolveCanonicalPartyId(parties, initialPartyId) : "",
    locationId: doc?.locationId || props.locations[0]?.id || "", poNo: doc?.poNo || "", deliveryChallanNo: doc?.deliveryChallanNo || "",
    invoiceTemplateId:
      doc?.invoiceTemplateId ||
      (props.invoiceTemplates?.find((option) => option.isDefault) ?? props.invoiceTemplates?.[0])?.id ||
      STANDARD_TEMPLATE_ID,
    templateInputs: templateInputsFromDoc(doc),
    openedTemplateInputs: [],
    notes: doc?.notes || "", discount: doc?.discount ?? 0, printFormatId: props.initialPrintTemplateId ?? props.defaultPrintTemplateId ?? "",
    invoiceRefNo: doc?.invoiceRefNo || "",
    sourceId: doc?.sourceId || "",
    fbrEnvironment,
    fbrEnvironmentAck:
      superadminSandbox ? (fbrEnvironment === "production" ? "production" : null) : "production",
    scenarioId,
    lines: lines.map((line, i) => {
      const catalogItem = props.items.find((item) => item.id === line.itemId);
      const qtyPack = inferLineQtyPackState(line, catalogItem);
      return { ...line, ...qtyPack, clientId: `line-${i}` };
    }),
  };
}

export function useSaleInvoiceForm(props: SaleInvoiceWorkspaceProps) {
  const [values, setState] = useState(() => initialValues(props));
  const current = useRef(values);
  const [baseline, setBaseline] = useState(() => JSON.stringify(values));
  const [recoveredId, setRecoveredId] = useState<string>();
  const [incompleteSave, setIncompleteSave] = useState(false);
  const [catalogItems, setCatalogItems] = useState(() => dedupeCatalogItems(props.items));
  const catalogRef = useRef(catalogItems);
  const [partyOptions, setPartyOptions] = useState(() => dedupeParties(props.parties));
  const [scenarioPending, setScenarioPending] = useState(false);
  const counter = useRef(values.lines.length);
  const catalogJobs = useRef(new Map<string, Promise<void>>());
  const taxOn = props.type !== "sale_invoice_nontax";

  function updateValues(update: Partial<InvoiceFormValues> | ((old: InvoiceFormValues) => InvoiceFormValues)) {
    // Keep an immediate snapshot for async blur/save handlers; React may batch the render.
    const next = typeof update === "function" ? update(current.current) : { ...current.current, ...update };
    current.current = next; setState(next);
  }
  function updateLine(clientId: string, patch: Partial<DocumentLineState>) {
    updateValues((old) => ({
      ...old,
      lines: old.lines.map((line) =>
        line.clientId === clientId
          ? ({ ...preserveUrduOnNonDescriptionPatch(line, patch), clientId: line.clientId } as DraftInvoiceLine)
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
    // Stable helpers; `updateLine` closes over `updateValues` + `current`.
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
    const patch: Partial<InvoiceFormValues> = {};
    const lines = current.current.lines.map((line) => {
      const catalogItem = nextCatalog.find((item) => item.id === line.itemId);
      return { ...line, ...inferLineQtyPackState(line, catalogItem) };
    });
    const qtyPackChanged = lines.some((line, index) => {
      const previous = current.current.lines[index];
      return line.useQtyPackPricing !== previous?.useQtyPackPricing || line.qtyPackRate !== previous?.qtyPackRate;
    });
    if (qtyPackChanged) patch.lines = lines;
    if (!current.current.locationId && props.locations[0]) patch.locationId = props.locations[0].id;
    if (!current.current.printFormatId) {
      const templateId = props.initialPrintTemplateId || props.defaultPrintTemplateId || "";
      if (templateId) patch.printFormatId = templateId;
    }
    if (!props.doc && props.fbrEditorData?.isSandbox && current.current.fbrEnvironment !== "sandbox") {
      const scenarios = invoiceSandboxScenarioIds(props.fbrEditorData.assignedScenarios);
      patch.fbrEnvironment = "sandbox";
      patch.fbrEnvironmentAck = null;
      patch.scenarioId = current.current.scenarioId || defaultSandboxScenarioId(scenarios) || "";
    }
    if (props.doc && props.fbrEditorData && !props.fbrEditorData.isSandbox && current.current.fbrEnvironment === "sandbox") {
      patch.fbrEnvironment = "production";
      patch.fbrEnvironmentAck = "production";
      patch.scenarioId = "";
    }
    if (Object.keys(patch).length) updateValues(patch);
    if (wasClean) setBaseline(JSON.stringify(current.current));
  }, [
    baseline,
    props.defaultPrintTemplateId,
    props.doc,
    props.fbrEditorData,
    props.initialPrintTemplateId,
    props.items,
    props.locations,
    props.lookupsReady,
    props.parties,
  ]);
  async function selectScenario(scenarioId: string, initialize = false) {
    const fbr = props.fbrEditorData;
    if (!fbr?.isSandbox || current.current.fbrEnvironment !== "sandbox") return;
    setScenarioPending(true);
    try {
      const buyer = await ensureFbrScenarioBuyer(scenarioId);
      const canonicalPartyId = resolveCanonicalPartyId(
        dedupeParties([...partyOptions, buyer], buyer.id),
        buyer.id,
      );
      addParty(buyer);
      const fixture = getScenarioFixture(scenarioId);
      const item = props.items.find((row) => row.sku === fixture?.itemSku);
      const scenarioLine = buildScenarioInvoiceLine({
        scenarioId,
        saleTypeRates: fbr.saleTypeRates,
        catalogItem: item,
        taxOn,
      });
      const untouched = newLineUntouched(current.current.lines);
      const replaceLine = !initialize || untouched;
      updateValues((old) => ({
        ...old,
        scenarioId,
        partyId: canonicalPartyId,
        lines: replaceLine
          ? [{ ...scenarioLine, descriptionUr: "", clientId: old.lines[0]?.clientId ?? "line-0" }]
          : old.lines,
      }));
      if (initialize && untouched) setBaseline(JSON.stringify(current.current));
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not apply sandbox scenario."); }
    finally { setScenarioPending(false); }
  }
  const initialScenario = useRef(values.scenarioId);
  const scenarioBootstrapped = useRef(false);
  useEffect(() => {
    if (props.doc || !props.fbrEditorData?.isSandbox || current.current.fbrEnvironment !== "sandbox") return;
    const scenarioId = initialScenario.current || current.current.scenarioId;
    if (!scenarioId || scenarioBootstrapped.current) return;
    scenarioBootstrapped.current = true;
    void selectScenario(scenarioId, true);
    // Initialization only. Existing invoices keep their saved buyer and line values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fbrEditorData?.isSandbox, values.fbrEnvironment]);

  useEffect(() => {
    if (props.doc || !props.fbrEditorData?.isSandbox || current.current.fbrEnvironment !== "sandbox") return;
    const scenarioId = current.current.scenarioId;
    const auditRate = scenarioId ? scenarioAuditUnitRate(scenarioId) : undefined;
    if (auditRate == null) return;
    const line = current.current.lines[0];
    if (!line || !newLineUntouched(current.current.lines)) return;
    const fixture = getScenarioFixture(scenarioId);
    const item = catalogRef.current.find((row) => row.sku === fixture?.itemSku);
    const scenarioLine = buildScenarioInvoiceLine({
      scenarioId,
      saleTypeRates: props.fbrEditorData!.saleTypeRates,
      catalogItem: item,
      taxOn,
    });
    updateValues((old) => ({
      ...old,
      lines: old.lines.map((row, i) =>
        i === 0 ? { ...scenarioLine, descriptionUr: "", clientId: row.clientId } : row,
      ),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.scenarioId, values.fbrEnvironment, props.fbrEditorData, props.doc]);

  function addLine() {
    const line = { ...emptyLine(taxOn), clientId: `line-${counter.current++}` };
    updateValues((old) => ({ ...old, lines: [...old.lines, line] }));
    return line.clientId;
  }
  function removeLine(clientId: string) {
    hsAutofill.clearClient(clientId);
    if (current.current.lines.length > 1) updateValues((old) => ({ ...old, lines: old.lines.filter((line) => line.clientId !== clientId) }));
  }
  function selectItem(clientId: string, itemId: string) {
    const item = catalogRef.current.find((row) => row.id === itemId);
    if (!item) return;
    hsManual.current.delete(clientId);
    hsAutofill.clearStale(clientId);
    updateValues((old) => {
      const row = old.lines.find((line) => line.clientId === clientId);
      if (!row) return old;
      const auditRate =
        props.fbrEditorData?.isSandbox && current.current.fbrEnvironment === "sandbox"
          ? scenarioAuditUnitRate(current.current.scenarioId)
          : undefined;
      let nextRow = { ...row, ...applyCatalogItemUrdu(row, item) };
      const patch: Partial<DocumentLineState> = {
        itemCode: item.sku,
        showItemNumber: Boolean(item.showItemNumberOnInvoice),
        hsCode: item.hsCode?.trim() || row.hsCode?.trim() || "",
        rate: auditRate ?? item.saleRate,
      };
      Object.assign(patch, { useQtyPackPricing: false, qtyPackRate: undefined });
      if (props.fbrEditorData?.saleTypeRates.length) {
        Object.assign(patch, buildSaleTypeChangePatch(row.saleType || DEFAULT_SALE_TYPE, props.fbrEditorData.saleTypeRates, row));
      }
      if (!taxOn) {
        patch.taxRate = 0;
        patch.rateDesc = "0%";
      }
      nextRow = { ...nextRow, ...patch };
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
        if (result.status === "queued") { toast.message("Item queued for catalog sync."); return; }
        addCatalogItem(result.item);
        const savedItem = result.item as CatalogItemRecord & { nameUr?: string };
        const urdu = catalogBlurUrdu(line, {
          name: savedItem.name,
          nameUr: savedItem.nameUr,
          isNew: result.status === "created",
        });
        const latest = current.current.lines.find((row) => row.clientId === clientId);
        if (latest?.itemId === CUSTOM_ITEM_ID && latest.description === line.description && latest.itemCode === line.itemCode) {
          updateLine(clientId, {
            itemId: result.item.id,
            itemCode: result.item.sku,
            description: urdu.description,
            descriptionUr: urdu.descriptionUr,
            hsCode: latest.hsCode || result.item.hsCode,
          });
        }
      } catch { /* Saving still resolves the typed item on the server. */ }
      finally { catalogJobs.current.delete(clientId); }
    })();
    catalogJobs.current.set(clientId, job);
    return job;
  }

  // Electricity bill: the bill is resolved on the client with the same rules the server applies.
  const billOption = props.invoiceTemplates?.find((option) => option.id === values.invoiceTemplateId);
  const isBill =
    props.type === "sale_invoice" && isBillTemplateId(values.invoiceTemplateId) && Boolean(billOption?.config);
  // The rental bill has no meter, so there is no customer meter snapshot to load for it.
  const isRentalBill = values.invoiceTemplateId === RENTAL_BILL_TEMPLATE_ID;
  const partyMeterCache = useRef(new Map<string, PartyMeterSnapshot>());
  const [partyMeter, setPartyMeter] = useState<PartyMeterSnapshot>(null);
  useEffect(() => {
    if (!isBill || isRentalBill || !values.partyId) {
      setPartyMeter(null);
      return;
    }
    const cacheKey = `${values.partyId}:${props.doc?.id ?? ""}`;
    if (partyMeterCache.current.has(cacheKey)) {
      setPartyMeter(partyMeterCache.current.get(cacheKey) ?? null);
      return;
    }
    let active = true;
    getPartyMeterSnapshotForBill(values.partyId, props.doc?.id)
      .then((meter) => {
        partyMeterCache.current.set(cacheKey, meter);
        if (active) setPartyMeter(meter);
      })
      .catch(() => {
        if (active) setPartyMeter(null);
      });
    return () => {
      active = false;
    };
  }, [isBill, isRentalBill, values.partyId, props.doc?.id]);
  // Earlier bills the customer still owes, for the backup bill's history rows (filled in automatically).
  const isBackupBill = values.invoiceTemplateId === BACKUP_BILL_TEMPLATE_ID;
  const partyHistoryCache = useRef(new Map<string, PendingBillHistoryRow[]>());
  const [partyHistory, setPartyHistory] = useState<PendingBillHistoryRow[]>([]);
  useEffect(() => {
    if (!isBill || !isBackupBill || !values.partyId) {
      setPartyHistory([]);
      return;
    }
    const cacheKey = `${values.partyId}:${props.doc?.id ?? ""}`;
    if (partyHistoryCache.current.has(cacheKey)) {
      setPartyHistory(partyHistoryCache.current.get(cacheKey) ?? []);
      return;
    }
    let active = true;
    getPartyPendingBillHistory(values.partyId, values.invoiceTemplateId, props.doc?.id)
      .then((rows) => {
        partyHistoryCache.current.set(cacheKey, rows);
        if (active) setPartyHistory(rows);
      })
      .catch(() => {
        if (active) setPartyHistory([]);
      });
    return () => {
      active = false;
    };
  }, [isBill, isBackupBill, values.partyId, values.invoiceTemplateId, props.doc?.id]);
  // Months this customer already has a bill for (same bill type), frozen in the month picker.
  // Electricity and monthly-rental bills are tracked separately: results are keyed by
  // customer + bill type so one type's months never show as frozen on the other.
  const takenKey = `${values.partyId}|${values.invoiceTemplateId}`;
  const [taken, setTaken] = useState<{ key: string; months: string[] }>({ key: "", months: [] });
  useEffect(() => {
    if (!isBill || !values.partyId) return;
    let active = true;
    getTakenBillingPeriods(values.partyId, values.invoiceTemplateId, props.doc?.id)
      .then((months) => {
        if (active) setTaken({ key: takenKey, months });
      })
      .catch(() => {
        if (active) setTaken({ key: takenKey, months: [] });
      });
    return () => {
      active = false;
    };
  }, [isBill, values.partyId, values.invoiceTemplateId, props.doc?.id, takenKey]);
  const takenBillingPeriods = useMemo(
    () => (isBill && values.partyId && taken.key === takenKey ? taken.months : []),
    [isBill, values.partyId, taken, takenKey],
  );
  const billResolution = useMemo<UtilityBillResolution | null>(() => {
    const config = billOption?.config;
    if (!isBill || !config) return null;
    const row: PartyRecord | undefined =
      partyOptions.find((party) => party.id === values.partyId) ??
      props.parties.find((party) => party.id === values.partyId);
    const party: UtilityBillPartyData | null = row
      ? {
          name: row.name,
          cnic: row.cnic ?? "",
          ntn: row.ntn ?? "",
          address: row.address ?? "",
          houseNo: row.houseNo ?? "",
          monthlyRent: row.monthlyRent ?? null,
          tariffCategory: row.tariffCategory ?? "",
          registrationType: row.registrationType,
          meter: partyMeter ?? { number: "", type: "", previousReading: null },
          history: partyHistory,
        }
      : null;
    return resolveUtilityBill({
      templateId: values.invoiceTemplateId,
      values: { ...values.templateInputs, "doc.date": values.date },
      openedKeys: new Set(values.openedTemplateInputs),
      creationDate: todayIso(),
      party,
      config,
    });
  }, [isBill, billOption, values.invoiceTemplateId, values.templateInputs, values.openedTemplateInputs, values.date, values.partyId, partyMeter, partyHistory, props.parties, partyOptions]);

  function payload(action: SaveDocumentInput["action"]): SaveDocumentInput {
    const form = current.current;
    const sandboxTesting =
      Boolean(props.fbrEditorData?.isSandbox) && form.fbrEnvironment === "sandbox";
    // The invoice number typed on an electricity bill becomes the document number (new bills only).
    const typedBillNumber = isBill ? String(form.templateInputs["doc.number"] ?? "").trim() : "";
    return {
      ...form,
      id: props.doc?.id || recoveredId,
      type: props.type,
      number: typedBillNumber || undefined,
      action,
      taxOn,
      fbrEnvironment: sandboxTesting ? form.fbrEnvironment : "production",
      scenarioId: sandboxTesting ? form.scenarioId : "",
      lines: isBill && billResolution
        ? [billChargeLine(billResolution.line)]
        : form.lines.map((line) => normalizeInvoiceLine(line, taxOn)),
    };
  }
  function markSaved() { setBaseline(JSON.stringify(current.current)); setIncompleteSave(false); }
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
    selectScenario,
    catalogItems,
    partyOptions,
    isBill,
    takenBillingPeriods,
    billResolution,
    billConfig: isBill ? billOption?.config ?? null : null,
    scenarioPending,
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
  };
}
