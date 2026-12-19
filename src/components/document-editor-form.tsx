"use client";

import { AppLink as Link } from "@/components/loading/app-link";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { LineInput } from "@/actions/documents";
import { saveDocumentViaApi } from "@/lib/documents/client-api";
import { openSavedDocumentHref } from "@/lib/open-saved-document";
import { ensureCatalogItemFromLine } from "@/actions/items";
import { catalogItemKey, dedupeCatalogItems, mergeCatalogPreservingLocal } from "@/lib/catalog-item-utils";
import { mergeById } from "@/lib/editor-lookup-hydrate";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM, lineUomOptions } from "@/lib/documents";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { ensureFbrScenarioBuyer } from "@/actions/fbr-scenario-buyers";
import { buildScenarioInvoiceLine, findScenarioCustomer } from "@/lib/fbr-scenario-fixture";
import { lineHasCatalogItem, mergeSandboxFbrAlignment, normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { defaultSandboxScenarioId, getScenarioFixture, invoiceSandboxScenarioIds, scenarioOptionLabel } from "@/lib/fbr-scenarios";
import { buildSaleTypeChangePatch, isExemptSaleType } from "@/lib/fbr-sale-type-rate";
import { FbrLineFields, type FbrEditorData } from "@/components/fbr-line-fields";
import { DOCUMENT_META } from "@/lib/nav";
import { buildPrintTotals } from "@/lib/document-print";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import "@/components/sale-invoice/invoice-workspace.css";
import { InvoiceTotals } from "@/components/sale-invoice/invoice-totals";
import { QuantityInput } from "@/components/sale-invoice/invoice-line-editor";
import { useMobileDocumentHeaderActions } from "@/components/mobile-header-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { DatePickerField } from "@/components/date-picker-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormattedNumberInput } from "@/components/formatted-number-input";
import { QtyStepperInput } from "@/components/qty-stepper-input";
import { ItemLineCombobox } from "@/components/item-line-combobox";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { LineFbrToggle } from "@/components/line-fbr-toggle";
import { LineUomSelect } from "@/components/line-uom-select";
import { PartySelectField } from "@/components/party-select-field";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { documentHref, documentInvoicePdfApiHrefFromPrintHref, documentPrintHref } from "@/lib/document-routes";
import { canReachFbrFromBrowser, FBR_REQUIRES_INTERNET_MESSAGE } from "@/lib/pwa/fbr-online-guard";
import { downloadInvoiceSnapshot } from "@/lib/invoice-snapshot-download";
import { getFbrAuditTrailText } from "@/actions/fbr-audit-trail";
import { StatusBadge } from "@/components/page-header";
import type { PartyRecord } from "@/actions/parties";
import type { PrintFormatTemplateSummary } from "@/lib/print-format-editor";
import type { FbrSubmissionLog } from "@/types/database";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import { EMPTY_DOCUMENT_CAPS } from "@/lib/permissions/document-caps";
import { useI18n } from "@/components/language-provider";
import {
  applyCatalogItemUrdu,
  catalogBlurUrdu,
  clearUrduOnEnglishEdit,
  mergeDuplicateLineUrdu,
  preserveUrduOnNonDescriptionPatch,
} from "@/lib/document-line-urdu";
import type { DocumentLineState } from "@/lib/document-line-state";
import { InvoiceLineUrduField } from "@/components/sale-invoice/invoice-line-urdu-field";

type Item = { id: string; name: string; sku: string; saleRate: number; purchaseRate: number; taxRate: number; hsCode: string; barcode: string };
type Party = Pick<PartyRecord, "id" | "name" | "kind" | "registrationType">;
type Loc = { id: string; name: string };

export type DocumentEditorProps = {
  type: string;
  defaultDate: string;
  doc?: {
    id: string;
    number: string;
    date: string;
    partyId: string | null;
    locationId: string | null;
    poNo?: string;
    deliveryChallanNo?: string;
    notes: string;
    discount: number;
    status: string;
    fbrStatus: string;
    fbrIrn: string | null;
    fbrInvoiceNumber?: string | null;
    scenarioId?: string;
    invoiceRefNo?: string;
    cancelled: boolean;
    lines: {
      itemId: string;
      itemCode?: string;
      description: string;
      uomCode?: string;
      qty: number;
      rate: number;
      taxRate: number;
      hsCode: string;
      saleType?: string;
      sroScheduleNo?: string;
      sroItemSerialNo?: string;
      furtherTax?: number;
      extraTax?: number;
      fedPayable?: number;
      salesTaxWithheldAtSource?: number;
      fixedNotifiedValueOrRetailPrice?: number;
      discount?: number;
      rateId?: string;
      rateDesc?: string;
    }[];
  } | null;
  items: Item[];
  parties: Party[];
  locations: Loc[];
  fbrEditorData?: FbrEditorData | null;
  printTemplates?: PrintFormatTemplateSummary[];
  defaultPrintTemplateId?: string | null;
  initialPrintTemplateId?: string | null;
  fbrLogs?: FbrSubmissionLog[];
  /** Server-computed FBR audit trail switch; controls the audit text inside snapshots. */
  canDownloadFbrAuditTrail?: boolean;
  documentCaps?: DocumentCaps;
  /** Mobile totals card: show the compact PKR amount in words (non-superadmin sessions). */
  showGrandTotalInWords?: boolean;
  /** New documents paint first, then set this once catalog and parties arrive. */
  lookupsReady?: boolean;
  /** Saved documents paint first. Catalog and FBR lists load after the page is on screen. */
  deferLookups?: boolean;
};

const DEFAULT_TAX_RATE = 18;

function emptyLine(taxOn: boolean): LineInput {
  return {
    itemId: CUSTOM_ITEM_ID,
    itemCode: "",
    description: "",
    uomCode: DEFAULT_LINE_UOM,
    qty: 1,
    rate: 0,
    taxRate: taxOn ? DEFAULT_TAX_RATE : 0,
    hsCode: "",
    saleType: DEFAULT_SALE_TYPE,
    sroScheduleNo: "",
    sroItemSerialNo: "",
    furtherTax: 0,
    extraTax: 0,
    fedPayable: 0,
    salesTaxWithheldAtSource: 0,
    fixedNotifiedValueOrRetailPrice: 0,
    discount: 0,
    rateId: "",
    rateDesc: taxOn ? "18%" : "0%",
  };
}

type SavedLine = NonNullable<DocumentEditorProps["doc"]>["lines"][number];

function formatLineLabel(line: Pick<LineInput, "itemCode" | "description">) {
  if (line.itemCode && line.description) return `${line.itemCode} · ${line.description}`;
  return line.description || line.itemCode;
}

function parseLineLabel(value: string): Pick<LineInput, "itemCode" | "description"> {
  if (value.includes(" · ")) {
    const [code, ...rest] = value.split(" · ");
    return { itemCode: code.trim(), description: rest.join(" · ").trim() };
  }
  return { itemCode: "", description: value.trim() };
}

function normalizeLine(line: SavedLine, catalog: Item | undefined): LineInput {
  let itemCode = line.itemCode?.trim() || catalog?.sku || "";
  let description = line.description;

  if (!line.itemCode && description.includes(" · ")) {
    const [code, ...rest] = description.split(" · ");
    itemCode = code.trim();
    description = rest.join(" · ").trim();
  } else if (catalog && line.itemId !== CUSTOM_ITEM_ID) {
    itemCode = itemCode || catalog.sku;
    if (description.includes(" · ")) {
      description = description.split(" · ").slice(1).join(" · ").trim();
    } else {
      description = catalog.name;
    }
  }

  const descriptionUr = (line as { descriptionUr?: string }).descriptionUr?.trim()
    ? (line as { descriptionUr?: string }).descriptionUr!.trim()
    : undefined;

  return {
    itemId: line.itemId,
    itemCode,
    description,
    ...(descriptionUr ? { descriptionUr } : {}),
    uomCode: line.uomCode?.trim() || DEFAULT_LINE_UOM,
    qty: line.qty,
    rate: line.rate,
    taxRate: line.taxRate,
    hsCode: line.hsCode,
    saleType: line.saleType || DEFAULT_SALE_TYPE,
    sroScheduleNo: line.sroScheduleNo || "",
    sroItemSerialNo: line.sroItemSerialNo || "",
    furtherTax: line.furtherTax || 0,
    extraTax: line.extraTax || 0,
    fedPayable: line.fedPayable || 0,
    salesTaxWithheldAtSource: line.salesTaxWithheldAtSource || 0,
    fixedNotifiedValueOrRetailPrice: line.fixedNotifiedValueOrRetailPrice ?? 0,
    discount: line.discount || 0,
    rateId: line.rateId || "",
    rateDesc: line.rateDesc || (line.taxRate ? `${line.taxRate}%` : ""),
  };
}

/** Item uses 1fr; fixed rem tracks keep rate / value ex ST wide and tax column aligned. */
function lineRowGrid(showFbrColumn: boolean) {
  return cn(
    "grid w-full min-w-0 grid-cols-1 items-center gap-2 px-0 py-2 md:gap-x-1.5 md:px-3 md:py-1.5",
    showFbrColumn
      ? "md:grid-cols-[minmax(0,1fr)_5.4rem_4.375rem_4rem_6rem_3.5rem_6.75rem_3rem_1.5rem]"
      : "md:grid-cols-[minmax(0,1fr)_5.4rem_4.375rem_4rem_6rem_3.5rem_6.75rem_1.5rem]"
  );
}

const LINE_HEAD_CELL =
  "flex min-h-7 min-w-0 items-center justify-center text-center text-xs font-bold text-[var(--color-muted-on-field)]";

const LINE_INPUT_FOCUS =
  "focus-visible:border-[var(--color-ink)]/35 focus-visible:ring-1 focus-visible:ring-[var(--color-ink)]/10";

const LINE_CELL_CONTROL = cn(
  "h-7 min-h-7 w-full min-w-0 rounded-lg border border-[var(--color-control-border)] bg-transparent px-1 text-xs tabular-nums shadow-none",
  LINE_INPUT_FOCUS
);

const LINE_VALUE_EX_ST =
  "whitespace-nowrap text-right text-xs font-medium tabular-nums text-[var(--color-ink)]";

const FORM_DROPDOWN_CLASS = "min-w-0 max-w-full !shadow-none";

export function DocumentEditorForm({
  type,
  doc,
  defaultDate,
  items,
  parties,
  locations,
  printTemplates = [],
  defaultPrintTemplateId = null,
  initialPrintTemplateId = null,
  fbrEditorData = null,
  fbrLogs = [],
  canDownloadFbrAuditTrail = false,
  documentCaps = EMPTY_DOCUMENT_CAPS,
  showGrandTotalInWords = false,
  lookupsReady,
}: DocumentEditorProps) {
  const { t, dir, locale } = useI18n();
  const lookupsLoading = lookupsReady === false;
  const rtl = dir === "rtl";
  const textInputDir = locale === "ur-ar" ? "auto" : undefined;
  const meta = DOCUMENT_META[type];
  const caps = documentCaps;
  const router = useRouter();
  // Mobile only: Print + View PDF icons live in the app shell top bar (same as sale invoice / workspaces).
  useMobileDocumentHeaderActions({
    enabled: Boolean(doc && caps.print),
    printHref: doc && caps.print ? documentPrintHref(type, doc, { auto: "1" }) : null,
    pdfHref: doc && caps.print ? documentInvoicePdfApiHrefFromPrintHref(documentPrintHref(type, doc)) : null,
    pdfLabel: "View PDF",
  });
  const [pending, start] = useTransition();
  const [pendingAction, setPendingAction] = useState<
    "draft" | "post" | "update" | "fiscalize" | "offline" | "cancel" | "convert" | null
  >(null);
  const [snapshotPending, setSnapshotPending] = useState(false);
  const snapshotRootRef = useRef<HTMLDivElement>(null);
  const isFiscalized = doc?.fbrStatus === "fiscalized";
  const isPosted = doc?.status === "posted" && !doc?.cancelled;
  const canUpdatePosted = Boolean(doc && isPosted && !isFiscalized);
  const isSaleInvoice = type === "sale_invoice" || type === "sale_invoice_nontax";
  const isDebitNote = type === "sale_return";
  const fbrData = fbrEditorData;
  const [catalogItems, setCatalogItems] = useState(() => dedupeCatalogItems(items));

  useEffect(() => {
    setCatalogItems((current) => {
      const next = mergeCatalogPreservingLocal(current, items);
      if (next.length === current.length && next.every((row, index) => row === current[index])) return current;
      return next;
    });
  }, [items]);

  const uomOptions = lineUomOptions(fbrData?.uoms);
  const showFbrColumn = Boolean(meta?.fiscalize && fbrData);
  const reduceMotion = useReducedMotion();
  const [expandedFbrLine, setExpandedFbrLine] = useState<number | null>(null);
  const [enteringLineIndex, setEnteringLineIndex] = useState<number | null>(null);
  const [scenarioId, setScenarioId] = useState(
    doc?.scenarioId ||
      defaultSandboxScenarioId(invoiceSandboxScenarioIds(fbrEditorData?.assignedScenarios || [])) ||
      ""
  );
  const sandboxScenarioFixture = fbrData?.isSandbox && scenarioId ? getScenarioFixture(scenarioId) : undefined;
  const lockScenarioLineFields = Boolean(sandboxScenarioFixture);
  function alignLineForSandbox(line: DocumentLineState): DocumentLineState {
    if (!fbrData?.isSandbox || !scenarioId) return line;
    const aligned = mergeSandboxFbrAlignment(line, scenarioId, fbrData.saleTypeRates);
    return { ...aligned, descriptionUr: line.descriptionUr ?? "" };
  }
  const [invoiceRefNo, setInvoiceRefNo] = useState(doc?.invoiceRefNo || "");
  const [date, setDate] = useState(doc?.date || defaultDate);
  const [partyId, setPartyId] = useState(doc?.partyId || "");
  const [partyOptions, setPartyOptions] = useState(parties);
  const [locationId, setLocationId] = useState(doc?.locationId || locations[0]?.id || "");
  const [poNo, setPoNo] = useState(doc?.poNo || "");
  const [deliveryChallanNo, setDeliveryChallanNo] = useState(doc?.deliveryChallanNo || "");
  const [notes, setNotes] = useState(doc?.notes || "");
  const initialTemplateId = initialPrintTemplateId || defaultPrintTemplateId || "";
  const [printFormatId, setPrintFormatId] = useState(initialTemplateId);
  const lookupsHydrated = useRef(false);
  useEffect(() => {
    if (lookupsReady !== true || lookupsHydrated.current) return;
    lookupsHydrated.current = true;
    setPartyOptions((current) => mergeById(current, parties));
    setLocationId((current) => current || locations[0]?.id || "");
    setPrintFormatId((current) => current || initialPrintTemplateId || defaultPrintTemplateId || "");
    if (!doc && fbrEditorData?.isSandbox) {
      setScenarioId((current) => current || defaultSandboxScenarioId(invoiceSandboxScenarioIds(fbrEditorData.assignedScenarios)) || "");
    }
  }, [defaultPrintTemplateId, doc, fbrEditorData, initialPrintTemplateId, locations, lookupsReady, parties]);
  const taxOn = meta?.taxDefault !== false;
  const [lines, setLines] = useState<DocumentLineState[]>(
    doc?.lines.length
      ? doc.lines.map((line) => normalizeLine(line, items.find((it) => it.id === line.itemId)))
      : [emptyLine(taxOn)]
  );

  useEffect(() => {
    if (!fbrData?.saleTypeRates.length) return;
    setLines((rows) =>
      rows.map((line) => {
        const saleType = line.saleType || DEFAULT_SALE_TYPE;
        const needsRateSync = !line.rateId;
        const needsExemptTaxSync = isExemptSaleType(saleType) && line.taxRate !== 0;
        if (!needsRateSync && !needsExemptTaxSync) return line;
        return { ...line, ...buildSaleTypeChangePatch(saleType, fbrData.saleTypeRates, line) };
      })
    );
  }, [fbrData]);

  const alignedScenarioRef = useRef<string | null>(null);
  useEffect(() => {
    if (!fbrData?.isSandbox || !scenarioId || !sandboxScenarioFixture) return;
    if (alignedScenarioRef.current === scenarioId) return;
    alignedScenarioRef.current = scenarioId;
    setLines((rows) => rows.map((line) => alignLineForSandbox(line)));
  }, [fbrData?.isSandbox, scenarioId, sandboxScenarioFixture?.id]);

  useEffect(() => {
    if (!fbrData?.isSandbox || !scenarioId || doc?.fbrStatus === "fiscalized") return;
    let cancelled = false;
    void ensureFbrScenarioBuyer(scenarioId)
      .then((buyer) => {
        if (cancelled) return;
        setPartyOptions((prev) => {
          const rest = prev.filter((p) => p.id !== buyer.id);
          return [
            ...rest,
            {
              id: buyer.id,
              name: buyer.name,
              kind: buyer.kind,
              registrationType: buyer.registrationType,
            },
          ];
        });
        setPartyId((current) => current || buyer.id);
      })
      .catch(() => {
        /* dropdown change handles explicit errors */
      });
    return () => {
      cancelled = true;
    };
  }, [fbrData?.isSandbox, scenarioId, doc?.fbrStatus]);

  const [discount, setDiscount] = useState(doc?.discount || 0);
  const totals = useMemo(() => {
    const resolved = lines.map((l) => ({
      amount: l.qty * l.rate,
      taxRate: taxOn ? l.taxRate : 0,
      discount: l.discount,
      furtherTax: l.furtherTax,
      extraTax: l.extraTax,
      fedPayable: l.fedPayable,
      salesTaxWithheldAtSource: l.salesTaxWithheldAtSource,
      saleType: l.saleType,
    }));
    const printTotals = buildPrintTotals(resolved, discount);
    return {
      subtotal: printTotals.subtotalExcludingST,
      taxAmount: printTotals.totalSalesTax,
      ...printTotals,
    };
  }, [lines, taxOn, discount]);

  function updateLine(i: number, patch: Partial<DocumentLineState>) {
    setLines((rows) =>
      rows.map((r, idx) =>
        idx === i ? ({ ...preserveUrduOnNonDescriptionPatch(r, patch) } as DocumentLineState) : r,
      ),
    );
  }

  function setLineUrdu(i: number, text: string) {
    updateLine(i, { descriptionUr: text });
  }

  function addCatalogItem(item: Item) {
    setCatalogItems((rows) => {
      if (rows.some((row) => row.id === item.id)) return rows;
      const key = catalogItemKey(item);
      if (rows.some((row) => catalogItemKey(row) === key)) return rows;
      return [...rows, item];
    });
  }

  async function commitLineToCatalog(i: number) {
    if (!isSaleInvoice) return;

    const line = lines[i];
    if (!line || (line.itemId && line.itemId !== CUSTOM_ITEM_ID)) return;

    const { itemCode, description } = parseLineLabel(formatLineLabel(line));
    const payload = { ...line, itemCode, description: description.trim() };
    if (!payload.description) return;

    try {
      const createUrdu = catalogBlurUrdu(payload, { name: payload.description, nameUr: "", isNew: true });
      const result = await ensureCatalogItemFromLine(
        {
          itemId: payload.itemId,
          itemCode: payload.itemCode,
          description: payload.description,
          hsCode: payload.hsCode,
          rate: payload.rate,
          taxRate: payload.taxRate,
          ...(createUrdu.itemNameUr ? { nameUr: createUrdu.itemNameUr } : {}),
        } as Parameters<typeof ensureCatalogItemFromLine>[0],
        {
          type,
          id: doc?.id,
        },
      );
      if (!result) return;
      if (result.status === "queued") {
        toast.message("Item queued — sync it from Items/Products when ready.");
        return;
      }
      addCatalogItem(result.item);
      const savedItem = result.item as Item & { nameUr?: string };
      const urdu = catalogBlurUrdu(payload, {
        name: savedItem.name,
        nameUr: savedItem.nameUr,
        isNew: result.status === "created",
      });
      updateLine(i, {
        itemId: result.item.id,
        itemCode: result.item.sku,
        description: urdu.description,
        descriptionUr: urdu.descriptionUr,
        hsCode: line.hsCode || result.item.hsCode,
      });
    } catch {
      /* keep custom line if catalog sync fails */
    }
  }

  function loadFromCatalog(i: number, itemId: string) {
    if (!itemId) {
      updateLine(i, { itemId: CUSTOM_ITEM_ID });
      return;
    }
    const item = catalogItems.find((x) => x.id === itemId);
    if (!item) return;
    const rate =
      type.startsWith("purchase") || type.includes("goods") || type === "import_purchase"
        ? item.purchaseRate
        : item.saleRate;
    setLines((rows) => {
      const row = rows[i];
      if (!row) return rows;
      const userHs = row.hsCode?.trim();
      const catalogLine: DocumentLineState = {
        ...row,
        ...applyCatalogItemUrdu(row, item),
        itemCode: item.sku,
        rate,
        taxRate: taxOn ? DEFAULT_TAX_RATE : 0,
        hsCode: userHs || item.hsCode,
        rateDesc: taxOn ? "18%" : "0%",
      };
      const existingIdx = rows.findIndex((line, idx) => idx !== i && line.itemId === itemId);
      if (existingIdx < 0) {
        return rows.map((line, idx) =>
          idx === i ? alignLineForSandbox(catalogLine) : line,
        );
      }

      const qtyToAdd = row.qty > 0 ? row.qty : 1;
      const survivor = rows[existingIdx];
      const merged = rows.map((line, idx) =>
        idx === existingIdx
          ? alignLineForSandbox({
              ...catalogLine,
              qty: line.qty + qtyToAdd,
              descriptionUr: mergeDuplicateLineUrdu(survivor, row),
            })
          : line,
      );
      return merged.length > 1 ? merged.filter((_, idx) => idx !== i) : merged;
    });
  }

  function removeLine(i: number) {
    setLines((rows) => (rows.length <= 1 ? rows : rows.filter((_, idx) => idx !== i)));
    setExpandedFbrLine((cur) => (cur === i ? null : cur !== null && cur > i ? cur - 1 : cur));
  }

  function addLine() {
    const nextIndex = lines.length;
    setLines((rows) => [...rows, emptyLine(taxOn)]);
    setEnteringLineIndex(nextIndex);
    window.setTimeout(() => setEnteringLineIndex(null), 280);
  }

  function run(action: "draft" | "post" | "update" | "fiscalize" | "offline" | "cancel" | "convert") {
    if (meta?.fiscalize && (action === "fiscalize" || action === "offline")) {
      if (!canReachFbrFromBrowser()) {
        toast.error(FBR_REQUIRES_INTERNET_MESSAGE);
        return;
      }
    }
    if (action !== "cancel" && action !== "convert") {
      const requiresParty = meta?.partyKind && ["post", "update", "fiscalize", "offline"].includes(action);
      if (requiresParty && !partyId.trim()) {
        toast.error(
          meta.partyKind === "customer" ? "Select a customer before posting" : "Select a vendor before posting"
        );
        return;
      }

      const missing = lines.findIndex((l) => !l.description.trim());
      if (missing >= 0 && action !== "draft") {
        toast.error(`Line ${missing + 1}: enter an item description before posting`);
        return;
      }
    }

    setPendingAction(action);
    start(async () => {
      try {
        const res = await saveDocumentViaApi({
          id: doc?.id,
          type,
          date,
          partyId,
          locationId,
          poNo: isSaleInvoice ? poNo : undefined,
          deliveryChallanNo: isSaleInvoice ? deliveryChallanNo : undefined,
          notes,
          discount,
          lines,
          taxOn,
          action,
          convertTo: meta?.convertTo,
          printFormatId: meta?.fiscalize ? printFormatId || null : undefined,
          // Only sandbox fiscalization carries a scenario id; sending one in
          // production makes the server swap in the sandbox test buyer.
          scenarioId: meta?.fiscalize && fbrData?.isSandbox ? scenarioId : undefined,
          invoiceRefNo: isDebitNote ? invoiceRefNo : undefined,
        });
        if (res.ok === false) {
          toast.error(res.message);
          return;
        }
        toast.success(
          action === "fiscalize" ? "Submitted to FBR" : action === "update" ? "Invoice updated" : "Saved"
        );
        const savedHref = documentHref(res.type, { id: res.id, number: res.number });
        const samePath = typeof window !== "undefined" && window.location.pathname === savedHref;
        if (samePath) {
          router.refresh();
        } else {
          openSavedDocumentHref((href) => router.push(href), savedHref);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Save failed");
      } finally {
        setPendingAction(null);
      }
    });
  }

  const overlayMessage = snapshotPending
    ? t("loading.buildingSnapshot")
    : pendingAction === "post"
      ? t("loading.postingInvoice")
      : pendingAction === "update"
        ? t("loading.updatingInvoice")
        : pendingAction === "fiscalize" || pendingAction === "offline"
          ? t("loading.sendingFbr")
          : null;
  const showActionLoader = Boolean(overlayMessage);

  const snapshotCustomerName = parties.find((p) => p.id === doc?.partyId)?.name ?? null;
  const canSnapshot = Boolean(doc && meta?.fiscalize && fbrLogs.length > 0);

  async function handleSnapshot() {
    const root = snapshotRootRef.current;
    if (!doc || !root) return;
    setSnapshotPending(true);
    try {
      let auditText: string | null = null;
      if (canDownloadFbrAuditTrail) {
        const result = await getFbrAuditTrailText(type, doc.id);
        if (!result.ok) throw new Error(result.message);
        auditText = result.text;
      }
      await downloadInvoiceSnapshot({
        rootEl: root,
        printHref: documentPrintHref(type, doc),
        auditText,
        invoiceNumber: doc.number,
        customerName: snapshotCustomerName,
      });
      toast.success("Snapshot downloaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Snapshot failed");
    } finally {
      setSnapshotPending(false);
    }
  }

  return (
    <div
      className={cn("sale-invoice-workspace sale-invoice-workspace--editing min-w-0 max-w-full max-md:pb-24")}
      dir={rtl ? "rtl" : undefined}
    >
    <form
      className="scrollbar-hide flex min-w-0 max-w-full flex-col gap-4 overflow-x-hidden max-md:gap-3"
      autoComplete="off"
      onSubmit={(e) => e.preventDefault()}
    >
      {showActionLoader ? (
        <JadeedXLoader variant="overlay" message={overlayMessage ?? undefined} />
      ) : null}
      <div ref={snapshotRootRef} data-invoice-snapshot-root className="flex min-w-0 flex-col gap-4 max-md:gap-3">
      {doc ? (
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{doc.number}</span>
        <StatusBadge status={doc.status} />
        {doc && meta?.fiscalize ? <StatusBadge status={doc.fbrStatus} /> : null}
        {doc?.fbrIrn ? (
          <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
            FBR {doc.fbrInvoiceNumber || doc.fbrIrn}
          </span>
        ) : null}
        {isFiscalized ? <span className="text-xs text-amber-600 dark:text-amber-400">Locked — fiscalized</span> : null}
        {canUpdatePosted ? (
          <span className="text-xs text-muted-foreground">Edit below, then click Update invoice</span>
        ) : null}
      </div>
      ) : null}

      <fieldset disabled={isFiscalized} className="invoice-editor-fields flex min-w-0 flex-col gap-4 disabled:opacity-70">
      <FieldGroup className="invoice-form-details invoice-metadata-grid grid min-w-0 grid-cols-1 gap-4 !gap-y-4 md:grid-cols-2 lg:grid-cols-4">
        <Field>
          <FieldLabel htmlFor="date">{t("invoice.date")}</FieldLabel>
          <DatePickerField id="date" value={date} onChange={setDate} />
        </Field>
        {meta?.partyKind ? (
          <PartySelectField
            kind={meta.partyKind}
            label={meta.partyKind === "customer" ? t("party.customer") : t("party.vendor")}
            value={partyId}
            parties={partyOptions}
            provinces={fbrData?.provinces?.map((p) => ({ code: p.code, name: p.name })) || []}
            requireFbr={Boolean(meta.fiscalize)}
            documentContext={{ type, id: doc?.id }}
            dropdownClassName={FORM_DROPDOWN_CLASS}
            loading={lookupsLoading}
            onChange={(id) => {
              setPartyId(id);
            }}
            onPartyCreated={(party) => setPartyOptions((rows) => [...rows, party])}
          />
        ) : null}
        <Field>
          <FieldLabel htmlFor="loc">{t("invoice.location")}</FieldLabel>
          <ErpDropdown
            value={locationId}
            aria-label={t("invoice.location")}
            size="md"
            className={FORM_DROPDOWN_CLASS}
            loading={lookupsLoading}
            options={locations.map((l) => ({ value: l.id, label: l.name }))}
            onChange={setLocationId}
          />
        </Field>
        {isSaleInvoice ? (
          <>
            <Field className={rtl ? "invoice-print-template-field" : undefined}>
              <FieldLabel htmlFor="printTemplate">{t("invoice.printTemplate")}</FieldLabel>
              <ErpDropdown
                value={printFormatId}
                aria-label={t("invoice.printTemplate")}
                size="md"
                loading={lookupsLoading}
                truncateLabel
                triggerDir={rtl ? "rtl" : undefined}
                className={cn(FORM_DROPDOWN_CLASS, "invoice-control")}
                minMenuWidth={220}
                placeholder={t("invoice.printGlobal")}
                options={[
                  { value: "", label: t("invoice.printGlobal") },
                  ...printTemplates.map((template) => ({
                    value: template.id,
                    label: `${template.name}${template.id === defaultPrintTemplateId ? t("invoice.printDefaultSuffix") : ""}`,
                  })),
                ]}
                onChange={setPrintFormatId}
              />
            </Field>
            <Field className="invoice-reference-field">
              <FieldLabel htmlFor="poNo">{t("invoice.poNo")}</FieldLabel>
              <Input
                id="poNo"
                value={poNo}
                onChange={(e) => setPoNo(e.target.value)}
                placeholder={t("invoice.poPlaceholder")}
                autoComplete="off"
                {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })}
                className={cn("invoice-control invoice-reference-input", locale === "ur-ar" ? "text-end" : "text-start")}
              />
            </Field>
            <Field className="invoice-reference-field">
              <FieldLabel htmlFor="deliveryChallanNo">{t("invoice.deliveryChallan")}</FieldLabel>
              <Input
                id="deliveryChallanNo"
                value={deliveryChallanNo}
                onChange={(e) => setDeliveryChallanNo(e.target.value)}
                placeholder={t("invoice.challanPlaceholder")}
                autoComplete="off"
                {...(locale === "ur-ar" ? { dir: textInputDir } : { "data-ltr": true })}
                className={cn("invoice-control invoice-reference-input", locale === "ur-ar" ? "text-end" : "text-start")}
              />
            </Field>
            {meta?.fiscalize && fbrData?.isSandbox ? (
              <Field>
                <FieldLabel htmlFor="scenarioId">Sandbox scenario</FieldLabel>
                <ErpDropdown
                  value={scenarioId}
                  aria-label="Sandbox scenario"
                  size="md"
                  truncateLabel
                  className={FORM_DROPDOWN_CLASS}
                  minMenuWidth={280}
                  options={invoiceSandboxScenarioIds(fbrData.assignedScenarios).map((s) => ({
                    value: s,
                    label: scenarioOptionLabel(s),
                  }))}
                  onChange={(next) => {
                    setScenarioId(next);
                    alignedScenarioRef.current = null;
                    if (!fbrData) return;

                    const fixture = getScenarioFixture(next);
                    const fixtureItem = fixture
                      ? catalogItems.find((item) => item.sku === fixture.itemSku)
                      : undefined;

                    start(async () => {
                      try {
                        const buyer = await ensureFbrScenarioBuyer(next);
                        setPartyOptions((prev) => {
                          const rest = prev.filter((p) => p.id !== buyer.id);
                          return [
                            ...rest,
                            {
                              id: buyer.id,
                              name: buyer.name,
                              kind: buyer.kind,
                              registrationType: buyer.registrationType,
                            },
                          ];
                        });
                        setPartyId(buyer.id);
                      } catch (err) {
                        const fallback = findScenarioCustomer(partyOptions, next);
                        if (fallback) setPartyId(fallback.id);
                        toast.error(
                          err instanceof Error ? err.message : "Could not apply sandbox buyer for this scenario."
                        );
                      }
                    });

                    setLines([
                      {
                        ...buildScenarioInvoiceLine({
                          scenarioId: next,
                          saleTypeRates: fbrData.saleTypeRates,
                          catalogItem: fixtureItem,
                          taxOn,
                        }),
                        descriptionUr: "",
                      },
                    ]);
                  }}
                />
              </Field>
            ) : null}
          </>
        ) : null}
        {isDebitNote ? (
          <Field>
            <FieldLabel htmlFor="invoiceRefNo">Original FBR invoice no.</FieldLabel>
            <Input
              id="invoiceRefNo"
              value={invoiceRefNo}
              onChange={(e) => setInvoiceRefNo(e.target.value)}
              placeholder="Required for debit note"
            />
          </Field>
        ) : null}
      </FieldGroup>

      <Field className="min-w-0 gap-2">
        <FieldLabel className="md:sr-only">{t("invoice.lineItems")}</FieldLabel>
        <div className="invoice-items-panel min-w-0 w-full overflow-hidden rounded-xl border border-border text-sm">
        <div
          className={cn(
            lineRowGrid(showFbrColumn),
            cn("hidden border-b bg-muted/60 md:grid", isSaleInvoice && "font-bold")
          )}
        >
          <div className={cn(LINE_HEAD_CELL, "px-0.5")}>
            <span className="w-full truncate text-center">{t("invoice.col.item")}</span>
          </div>
          <div className={LINE_HEAD_CELL}>
            <span className="w-full truncate text-center">{t("invoice.col.hs")}</span>
          </div>
          <div className={LINE_HEAD_CELL}>
            <span className="w-full truncate text-center">{t("invoice.col.uom")}</span>
          </div>
          <div className={LINE_HEAD_CELL}>
            <span className="w-full truncate text-center">{t("invoice.col.qty")}</span>
          </div>
          <div className={LINE_HEAD_CELL}>
            <span className="w-full truncate text-center">{t("invoice.col.rate")}</span>
          </div>
          <div className={LINE_HEAD_CELL}>
            <span className="truncate">{t("invoice.col.tax")}</span>
          </div>
          <div
            className={LINE_HEAD_CELL}
            title={t("invoice.col.valueExSt")}
          >
            <span className="truncate">{t("invoice.col.valueExSt")}</span>
          </div>
          {showFbrColumn ? (
            <div className={cn(LINE_HEAD_CELL, "justify-center")}>
              <span className="truncate">{t("invoice.fbrDetails")}</span>
            </div>
          ) : null}
          <div aria-hidden="true" className="min-w-0" />
        </div>
        {lines.map((line, i) => (
          <motion.div
            key={i}
            initial={
              enteringLineIndex === i && !reduceMotion
                ? { opacity: 0, y: -8 }
                : enteringLineIndex === i && reduceMotion
                  ? { opacity: 0 }
                  : false
            }
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className="min-w-0 border-t"
          >
            <div className="flex min-w-0 flex-col gap-3 px-4 py-4 md:hidden invoice-edit-row">
              <div className="invoice-legacy-line-mobile flex min-w-0 items-start gap-2">
              <Field className="invoice-line-field invoice-line-mobile-cell min-w-0 flex-1 items-center gap-1.5 text-center">
                <FieldLabel className="invoice-mobile-label w-full text-center text-[11px] font-normal text-muted-foreground">{t("invoice.col.item")}</FieldLabel>
                <ItemLineCombobox
                  value={formatLineLabel(line)}
                  items={catalogItems}
                  loading={lookupsLoading}
                  placeholder={t("invoice.itemPlaceholder")}
                  aria-label={`Item ${i + 1}`}
                  enableQuickAdd={isSaleInvoice}
                  inputClassName="invoice-line-input min-w-0 w-full text-sm"
                  defaultTaxRate={line.taxRate}
                  defaultHsCode={line.hsCode}
                  defaultSaleRate={line.rate}
                  onItemCreated={(item) =>
                    addCatalogItem({
                      id: item.id,
                      name: item.name,
                      sku: item.sku,
                      saleRate: item.saleRate,
                      purchaseRate: item.purchaseRate,
                      taxRate: item.taxRate,
                      hsCode: item.hsCode,
                      barcode: item.barcode,
                    })
                  }
                  onDescriptionChange={(value) => {
                    const parsed = parseLineLabel(value);
                    const cleared = clearUrduOnEnglishEdit(
                      {
                        itemId: line.itemId,
                        description: line.description,
                        descriptionUr: line.descriptionUr,
                      },
                      parsed.description,
                    );
                    updateLine(i, {
                      ...cleared,
                      itemCode: parsed.itemCode,
                      itemId: CUSTOM_ITEM_ID,
                    });
                  }}
                  onCommit={isSaleInvoice ? () => void commitLineToCatalog(i) : undefined}
                  onSelectItem={(itemId) => loadFromCatalog(i, itemId)}
                />
                <InvoiceLineUrduField
                  locale={locale}
                  description={line.description}
                  descriptionUr={line.descriptionUr}
                  onSetUrdu={(text) => setLineUrdu(i, text)}
                />
              </Field>
                <Button
                  type="button"
                  variant="ghost"
                  className="invoice-remove-line mt-[22px] shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive disabled:text-muted-foreground disabled:hover:bg-transparent"
                  disabled={lines.length <= 1}
                  onClick={() => removeLine(i)}
                  aria-label={t("invoice.removeItem", { n: String(i + 1) })}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <div className="grid min-w-0 grid-cols-2 gap-2">
                <label className="invoice-line-item-ltr invoice-line-mobile-cell min-w-0 flex flex-col items-center gap-1 text-center">
                  <span className="invoice-mobile-label w-full text-center text-[11px] text-muted-foreground">{t("invoice.col.hs")}</span>
                  <Input
                    value={line.hsCode}
                    onChange={(e) => updateLine(i, { hsCode: e.target.value.replace(/[^\d.]/g, "").slice(0, 12) })}
                    aria-label="HS code"
                    inputMode="decimal"
                    maxLength={12}
                    placeholder={sandboxScenarioFixture?.hsCode || "8414.10"}
                    title={
                      lockScenarioLineFields
                        ? `Scenario default HS ${sandboxScenarioFixture?.hsCode} — you can override for PRAL testing`
                        : undefined
                    }
                    className="invoice-line-input w-full min-w-0 text-left tabular-nums"
                    autoComplete="off"
                  />
                </label>
                <label className="invoice-line-item-ltr invoice-line-mobile-cell min-w-0 flex flex-col items-center gap-1 text-center">
                  <span className="invoice-mobile-label w-full text-center text-[11px] text-muted-foreground">{t("invoice.col.uom")}</span>
                  <LineUomSelect
                    value={line.uomCode || DEFAULT_LINE_UOM}
                    options={uomOptions}
                    onChange={(uomCode) => updateLine(i, { uomCode })}
                    aria-label={`UOM ${i + 1}`}
                    className="!h-[42px] !min-h-[42px] !rounded-xl !bg-card"
                  />
                </label>
              </div>
              <div className="grid min-w-0 grid-cols-2 gap-2">
                <div className="invoice-line-item-ltr invoice-line-mobile-cell min-w-0 flex flex-col items-center gap-1 text-center">
                  <span className="invoice-mobile-label w-full text-center text-[11px] text-muted-foreground">{t("invoice.quantity")}</span>
                  <QuantityInput
                    value={line.qty}
                    onChange={(qty) => updateLine(i, { qty })}
                    label={`quantity item ${i + 1}`}
                  />
                </div>
                <label className="invoice-line-item-ltr invoice-line-mobile-cell min-w-0 flex flex-col items-center gap-1 text-center">
                  <span className="invoice-mobile-label w-full text-center text-[11px] text-muted-foreground">{t("invoice.col.rate")}</span>
                  <FormattedNumberInput
                    allowDecimals
                    value={line.rate}
                    onChange={(rate) => updateLine(i, { rate })}
                    aria-label="Rate"
                    className="invoice-line-input w-full min-w-0 text-left"
                  />
                </label>
              </div>
                <div className="flex min-w-0 items-center gap-2">
                <label className="invoice-line-item-ltr invoice-line-mobile-cell flex w-[88px] shrink-0 flex-col items-center gap-1 text-center">
                  <span className="invoice-mobile-label w-full text-center text-[11px] text-muted-foreground">{t("invoice.col.tax")}</span>
                  <Input
                    type="number"
                    value={isExemptSaleType(line.saleType) ? 0 : line.taxRate}
                    onChange={(e) => updateLine(i, { taxRate: Number(e.target.value) })}
                    readOnly={isExemptSaleType(line.saleType)}
                    aria-label="Tax"
                    placeholder={taxOn ? String(DEFAULT_TAX_RATE) : "0"}
                    className={cn(
                      "invoice-line-input w-full min-w-0 text-right tabular-nums",
                      isExemptSaleType(line.saleType) && "bg-muted/40 text-muted-foreground"
                    )}
                    autoComplete="off"
                  />
                </label>
                <div className="flex min-w-0 flex-1 items-center justify-center">
                  {showFbrColumn ? (
                    <button
                      type="button"
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-foreground hover:bg-muted"
                      aria-label={`FBR details line ${i + 1}`}
                      aria-expanded={expandedFbrLine === i}
                      title={line.saleType?.trim() ? `Sale type: ${line.saleType}` : "FBR tax fields for this line"}
                      onClick={() => setExpandedFbrLine((cur) => (cur === i ? null : i))}
                    >
                      <ChevronDown
                        className={cn(
                          "size-3.5 shrink-0 transition-transform duration-300",
                          expandedFbrLine === i && "rotate-180"
                        )}
                      />
                      {t("invoice.fbrDetails")}
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="invoice-line-value invoice-line-mobile-cell flex min-w-0 flex-col items-center gap-1.5 text-center">
                <span className="invoice-mobile-label w-full text-center text-[11px] text-muted-foreground" title={t("invoice.col.valueExSt")}>
                  {t("invoice.col.valueExSt")}
                </span>
                <p className={cn(LINE_VALUE_EX_ST, "text-sm")}>{pkr(line.qty * line.rate)}</p>
              </div>
            </div>

            <div className={cn(lineRowGrid(showFbrColumn), "hidden py-1 md:grid")}>
              <div className="flex min-w-0 flex-col">
                <ItemLineCombobox
                  value={formatLineLabel(line)}
                  items={catalogItems}
                  loading={lookupsLoading}
                  placeholder="Type or select item"
                  aria-label={`Item ${i + 1}`}
                  inputClassName={cn(
                    "h-7 min-w-0 truncate rounded-lg border border-[var(--color-control-border)] px-1.5 text-xs shadow-none",
                    LINE_INPUT_FOCUS
                  )}
                  enableQuickAdd={isSaleInvoice}
                  defaultTaxRate={line.taxRate}
                  defaultHsCode={line.hsCode}
                  defaultSaleRate={line.rate}
                  onItemCreated={(item) =>
                    addCatalogItem({
                      id: item.id,
                      name: item.name,
                      sku: item.sku,
                      saleRate: item.saleRate,
                      purchaseRate: item.purchaseRate,
                      taxRate: item.taxRate,
                      hsCode: item.hsCode,
                      barcode: item.barcode,
                    })
                  }
                  onDescriptionChange={(value) => {
                    const parsed = parseLineLabel(value);
                    const cleared = clearUrduOnEnglishEdit(
                      {
                        itemId: line.itemId,
                        description: line.description,
                        descriptionUr: line.descriptionUr,
                      },
                      parsed.description,
                    );
                    updateLine(i, {
                      ...cleared,
                      itemCode: parsed.itemCode,
                      itemId: CUSTOM_ITEM_ID,
                    });
                  }}
                  onCommit={isSaleInvoice ? () => void commitLineToCatalog(i) : undefined}
                  onSelectItem={(itemId) => loadFromCatalog(i, itemId)}
                />
                <InvoiceLineUrduField
                  locale={locale}
                  description={line.description}
                  descriptionUr={line.descriptionUr}
                  onSetUrdu={(text) => setLineUrdu(i, text)}
                />
              </div>
              <div className="min-w-0">
                <Input
                  value={line.hsCode}
                  onChange={(e) => updateLine(i, { hsCode: e.target.value.replace(/[^\d.]/g, "").slice(0, 12) })}
                  aria-label="HS code"
                  inputMode="decimal"
                  maxLength={12}
                  placeholder={sandboxScenarioFixture?.hsCode || "8414.10"}
                  title={
                    lockScenarioLineFields
                      ? `Scenario default HS ${sandboxScenarioFixture?.hsCode} — you can override for PRAL testing`
                      : "FBR HS code (e.g. 8414.10.00). Must match sale type in FBR reference data."
                  }
                  className={cn(LINE_CELL_CONTROL, "text-left")}
                  autoComplete="off"
                />
              </div>
              <div className="min-w-0">
                <LineUomSelect
                  value={line.uomCode || DEFAULT_LINE_UOM}
                  options={uomOptions}
                  onChange={(uomCode) => updateLine(i, { uomCode })}
                  aria-label={`UOM ${i + 1}`}
                />
              </div>
              <div className="min-w-0">
                <QtyStepperInput
                  value={line.qty}
                  onChange={(qty) => updateLine(i, { qty })}
                  aria-label="Qty"
                  compact
                  className="w-full min-w-0"
                />
              </div>
              <div className="min-w-0">
                <FormattedNumberInput
                  allowDecimals
                  value={line.rate}
                  onChange={(rate) => updateLine(i, { rate })}
                  aria-label="Rate"
                  className={cn(LINE_CELL_CONTROL, "text-left")}
                />
              </div>
              <div className="min-w-0 overflow-hidden">
                <Input
                  type="number"
                  value={isExemptSaleType(line.saleType) ? 0 : line.taxRate}
                  onChange={(e) => updateLine(i, { taxRate: Number(e.target.value) })}
                  readOnly={isExemptSaleType(line.saleType)}
                  aria-label="Tax"
                  placeholder={taxOn ? String(DEFAULT_TAX_RATE) : "0"}
                  title={isExemptSaleType(line.saleType) ? "Exempt — 0% sales tax per FBR" : undefined}
                  className={cn(
                    LINE_CELL_CONTROL,
                    "!px-1 text-center text-xs md:text-xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                    isExemptSaleType(line.saleType) && "bg-muted/40 text-muted-foreground"
                  )}
                  autoComplete="off"
                />
              </div>
              <div
                className={cn(LINE_VALUE_EX_ST, "min-w-0 overflow-visible")}
                title="Qty × rate (excluding sales tax). Sales tax is in the totals panel."
              >
                {pkr(line.qty * line.rate)}
              </div>
              {showFbrColumn ? (
                <div className="flex min-w-0 justify-center">
                  <LineFbrToggle
                    expanded={expandedFbrLine === i}
                    lineNumber={i + 1}
                    saleType={line.saleType}
                    onToggle={() => setExpandedFbrLine((cur) => (cur === i ? null : i))}
                  />
                </div>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-7 shrink-0 justify-self-end rounded-xl px-0 text-base font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive disabled:text-muted-foreground disabled:hover:bg-transparent"
                disabled={lines.length <= 1}
                onClick={() => removeLine(i)}
                aria-label="Remove line"
              >
                ×
              </Button>
            </div>
            <AnimatePresence initial={false}>
              {showFbrColumn && expandedFbrLine === i ? (
                <motion.div
                  key={`fbr-line-${i}`}
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                  className={cn("overflow-hidden", lineRowGrid(showFbrColumn), "hidden py-1 md:grid")}
                >
                  <FbrLineFields
                    line={line}
                    index={i}
                    fbrData={fbrData!}
                    sandboxScenarioActive={lockScenarioLineFields}
                    onChange={(patch) => updateLine(i, patch)}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </motion.div>
        ))}
        </div>
      </Field>
      <motion.button
        type="button"
        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
        transition={{ type: "spring", stiffness: 520, damping: 30 }}
        className={cn(buttonVariants({ variant: "outline", size: "default" }), "invoice-add-line max-md:h-11 max-md:w-full max-md:rounded-xl")}
        onClick={addLine}
      >
        <Plus className="size-4 md:hidden" aria-hidden />
        {t("invoice.addLine")}
      </motion.button>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex w-full max-w-md flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="notes">{t("invoice.notes")}</FieldLabel>
            <Textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-20 resize-y"
              autoComplete="off"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="discount">{t("invoice.documentDiscount")}</FieldLabel>
            <FormattedNumberInput
              value={discount}
              onChange={setDiscount}
              aria-label={t("invoice.documentDiscount")}
              className="h-8 w-full"
            />
          </Field>
        </div>

        <div className="flex w-full shrink-0 flex-col gap-1 rounded-xl border border-border bg-card p-4 text-sm max-md:hidden lg:w-80">
          <div className="flex justify-between"><span>Total excl. ST</span><span>{pkr(totals.subtotal)}</span></div>
          <div className="flex justify-between"><span>Sales tax</span><span>{pkr(totals.taxAmount)}</span></div>
          <div className="flex justify-between text-muted-foreground"><span>Further tax</span><span>{pkr(totals.totalFurtherTax)}</span></div>
          <div className="flex justify-between border-t pt-2 font-semibold"><span>Grand total</span><span>{pkr(totals.grandTotal)}</span></div>
        </div>
        {/* Mobile: same centered grand total card as the sale invoice editor. */}
        <div className="w-full md:hidden">
          <InvoiceTotals lines={lines} discount={discount} taxOn={taxOn} showAmountInWords={showGrandTotalInWords} />
        </div>
      </div>
      </fieldset>

      <div className="flex flex-wrap gap-2 max-md:mt-2 max-md:[&>button]:h-11 max-md:[&>button]:min-h-11 max-md:[&>button]:flex-1 max-md:[&>button]:rounded-xl">
        {!isPosted && caps.saveDraft ? (
          <Button type="button" variant="outline" className="invoice-button" disabled={pending} onClick={() => run("draft")}>
            {t("invoice.saveDraft")}
          </Button>
        ) : null}
        {!isPosted && caps.post ? (
          <Button type="button" className="invoice-button" disabled={pending} onClick={() => run("post")}>
            {t("docWorkspace.post")}
          </Button>
        ) : null}
        {canUpdatePosted && caps.update ? (
          <Button type="button" className="invoice-button" disabled={pending} onClick={() => run("update")}>
            {t("invoice.update")}
          </Button>
        ) : null}
        {meta?.fiscalize && !isFiscalized && (!isPosted || doc?.fbrStatus === "draft") ? (
          <>
            {caps.fiscalize ? (
              <Button type="button" className="invoice-button" disabled={pending} onClick={() => run("fiscalize")}>
                {isPosted ? t("invoice.fiscalizeFbr") : t("invoice.postAndFiscalizeFbr")}
              </Button>
            ) : null}
            {caps.offline ? (
              <Button type="button" variant="secondary" className="invoice-button" disabled={pending} onClick={() => run("offline")}>
                {t("invoice.postProvisional")}
              </Button>
            ) : null}
          </>
        ) : null}
        {doc && caps.cancel ? (
          <Button
            type="button"
            variant="destructive"
            className="invoice-button"
            disabled={pending || doc.cancelled || isFiscalized}
            onClick={() => run("cancel")}
          >
            {t("common.cancel")}
          </Button>
        ) : null}
        {doc && caps.print ? (
          <Link
            href={documentPrintHref(type, doc, { auto: "1" })}
            className={cn(buttonVariants({ variant: "outline" }), "invoice-button max-md:hidden")}
          >
            {t("docWorkspace.print")}
          </Link>
        ) : null}
        {canSnapshot ? (
          <Button
            type="button"
            variant="outline"
            className="invoice-button"
            disabled={pending || snapshotPending}
            onClick={() => void handleSnapshot()}
          >
            {t("invoice.snapshot")}
          </Button>
        ) : null}
      </div>
      </div>
    </form>
    </div>
  );
}
