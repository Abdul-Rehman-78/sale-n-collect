import { DEFAULT_SALE_TYPE, normalizeFbrSaleType, scenarioFixtureRateDesc, saleTypeForPralPayload, isSro297SaleType } from "@/lib/fbr-constants";
import { getScenarioFixture } from "@/lib/fbr-scenarios";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { resolveFbrItemUom } from "@/lib/fbr-hs-uom";
import { mergeSandboxFbrAlignment } from "@/lib/fbr-scenario-line";
import { salesTaxApplicableForPralLine } from "@/lib/fbr-sale-type-rate";
import { resolveUomDescription } from "@/lib/fbr-refdata";
import type { DocumentLine, DocumentWithRelations, Party } from "@/types/database";
import { normalizeFbrRegNo } from "@/lib/fbr-registration";

/** PRAL DI API v1.12 invoice payload (sandbox + production). */
export type FbrInvoiceItemPayload = {
  hsCode: string;
  productDescription: string;
  rate: string;
  uoM: string;
  quantity: number;
  totalValues: number;
  valueSalesExcludingST: number;
  fixedNotifiedValueOrRetailPrice: number;
  salesTaxApplicable: number;
  salesTaxWithheldAtSource: number;
  extraTax: number;
  furtherTax: number;
  sroScheduleNo: string;
  fedPayable: number;
  discount: number;
  saleType: string;
  sroItemSerialNo: string;
};

export type FbrInvoicePayload = {
  invoiceType: "Sale Invoice" | "Debit Note";
  invoiceDate: string;
  sellerNTNCNIC: string;
  sellerBusinessName: string;
  sellerProvince: string;
  sellerAddress: string;
  buyerNTNCNIC: string;
  buyerBusinessName: string;
  buyerProvince: string;
  buyerAddress: string;
  buyerRegistrationType: "Registered" | "Unregistered";
  invoiceRefNo: string;
  scenarioId?: string;
  items: FbrInvoiceItemPayload[];
};

export { normalizeFbrRegNo } from "@/lib/fbr-registration";

export function sanitizeFbrText(value: string) {
  return value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .replace(/\\/g, " ")
    .replace(/(\d)\s*"\s*/g, "$1 inch ")
    .replace(/"/g, " ")
    .replace(/\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function safeMoney(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function safeQty(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

export function normalizeFbrInvoiceDate(value: string) {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return trimmed.slice(0, 10);
}

function cleanFbrLineItem(item: FbrInvoiceItemPayload): FbrInvoiceItemPayload {
  return {
    hsCode: sanitizeFbrText(item.hsCode),
    productDescription: sanitizeFbrText(item.productDescription),
    rate: sanitizeFbrText(item.rate),
    uoM: sanitizeFbrText(item.uoM),
    quantity: safeQty(item.quantity),
    totalValues: safeMoney(item.totalValues),
    valueSalesExcludingST: safeMoney(item.valueSalesExcludingST),
    fixedNotifiedValueOrRetailPrice: safeMoney(item.fixedNotifiedValueOrRetailPrice),
    salesTaxApplicable: safeMoney(item.salesTaxApplicable),
    salesTaxWithheldAtSource: safeMoney(item.salesTaxWithheldAtSource),
    extraTax: safeMoney(item.extraTax),
    furtherTax: safeMoney(item.furtherTax),
    sroScheduleNo: sanitizeFbrText(item.sroScheduleNo),
    fedPayable: safeMoney(item.fedPayable),
    discount: safeMoney(item.discount),
    saleType: sanitizeFbrText(item.saleType),
    sroItemSerialNo: sanitizeFbrText(item.sroItemSerialNo),
  };
}

/** Canonical object for FBR validate/post endpoints. */
export function cleanFbrInvoicePayload(payload: FbrInvoicePayload): FbrInvoicePayload {
  const cleaned: FbrInvoicePayload = {
    invoiceType: payload.invoiceType,
    invoiceDate: normalizeFbrInvoiceDate(payload.invoiceDate),
    sellerNTNCNIC: normalizeFbrRegNo(payload.sellerNTNCNIC),
    sellerBusinessName: sanitizeFbrText(payload.sellerBusinessName),
    sellerProvince: sanitizeFbrText(payload.sellerProvince),
    sellerAddress: sanitizeFbrText(payload.sellerAddress),
    buyerNTNCNIC: normalizeFbrRegNo(payload.buyerNTNCNIC),
    buyerBusinessName: sanitizeFbrText(payload.buyerBusinessName),
    buyerProvince: sanitizeFbrText(payload.buyerProvince),
    buyerAddress: sanitizeFbrText(payload.buyerAddress),
    buyerRegistrationType: payload.buyerRegistrationType,
    invoiceRefNo: sanitizeFbrText(payload.invoiceRefNo),
    items: payload.items.map(cleanFbrLineItem),
  };

  if (payload.scenarioId) {
    cleaned.scenarioId = sanitizeFbrText(payload.scenarioId);
  }

  return cleaned;
}

/** SN005 and SN028 reject numeric extraTax 0 (0091). Other scenarios keep 0. */
function fbrItemToJsonRecord(item: FbrInvoiceItemPayload, scenarioId?: string): Record<string, unknown> {
  const blankExtraTax = scenarioId ? getScenarioFixture(scenarioId)?.blankExtraTax : false;
  const extraTax = blankExtraTax ? "" : safeMoney(item.extraTax);
  return {
    hsCode: item.hsCode,
    productDescription: item.productDescription,
    rate: item.rate,
    uoM: item.uoM,
    quantity: safeQty(item.quantity),
    totalValues: safeMoney(item.totalValues),
    valueSalesExcludingST: safeMoney(item.valueSalesExcludingST),
    fixedNotifiedValueOrRetailPrice: safeMoney(item.fixedNotifiedValueOrRetailPrice),
    salesTaxApplicable: safeMoney(item.salesTaxApplicable),
    salesTaxWithheldAtSource: safeMoney(item.salesTaxWithheldAtSource),
    extraTax,
    furtherTax: safeMoney(item.furtherTax),
    sroScheduleNo: item.sroScheduleNo,
    fedPayable: safeMoney(item.fedPayable),
    discount: safeMoney(item.discount),
    saleType: item.saleType,
    sroItemSerialNo: item.sroItemSerialNo,
  };
}

/** Canonical JSON string for FBR validate/post endpoints. */
export function serializeFbrPayload(payload: FbrInvoicePayload): string {
  const cleaned = cleanFbrInvoicePayload(payload);
  const ordered: Record<string, unknown> = {
    invoiceType: cleaned.invoiceType,
    invoiceDate: cleaned.invoiceDate,
    sellerNTNCNIC: cleaned.sellerNTNCNIC,
    sellerBusinessName: cleaned.sellerBusinessName,
    sellerProvince: cleaned.sellerProvince,
    sellerAddress: cleaned.sellerAddress,
    buyerNTNCNIC: cleaned.buyerNTNCNIC,
    buyerBusinessName: cleaned.buyerBusinessName,
    buyerProvince: cleaned.buyerProvince,
    buyerAddress: cleaned.buyerAddress,
    buyerRegistrationType: cleaned.buyerRegistrationType,
    invoiceRefNo: cleaned.invoiceRefNo,
    items: cleaned.items.map((item) => fbrItemToJsonRecord(item, cleaned.scenarioId)),
  };

  if (cleaned.scenarioId) {
    ordered.scenarioId = cleaned.scenarioId;
  }

  const json = JSON.stringify(ordered);
  JSON.parse(json);
  return json;
}

function roundMoney(value: number) {
  return safeMoney(value);
}

function roundQty(value: number) {
  return safeQty(value);
}

function alignLineWithScenario(line: DocumentLine, scenarioId?: string): DocumentLine {
  return mergeSandboxFbrAlignment(line, scenarioId);
}

export function buildFbrLineItem(
  line: DocumentLine,
  fbrUoms: { code: string; name: string }[],
  uomOverride?: string,
  sandboxScenarioId?: string,
  preserveLineValues = false
): FbrInvoiceItemPayload {
  const lineDiscount = line.discount || 0;
  const lineAmount =
    Number.isFinite(line.amount) && line.amount > 0
      ? line.amount
      : roundMoney(Math.max(0, (line.qty || 0) * (line.rate || 0)));
  const valueSalesExcludingST = roundMoney(Math.max(0, lineAmount - lineDiscount));
  const scenarioFixture = sandboxScenarioId?.trim() ? getScenarioFixture(sandboxScenarioId) : undefined;
  const fixture = !preserveLineValues && scenarioFixture ? scenarioFixture : null;
  const saleType = saleTypeForPralPayload(
    !preserveLineValues || isSro297SaleType(line.saleType || "") ? sandboxScenarioId : undefined,
    fixture?.saleType ?? line.saleType?.trim() ?? DEFAULT_SALE_TYPE
  );
  const taxRate = fixture?.taxRate ?? line.taxRate;
  const isReducedRate = saleType === "Goods at Reduced Rate";
  const isZeroRate = saleType === "Goods at zero-rate";
  const isProcessingConversion = saleType === "Processing/Conversion of Goods";
  const isFedStGoods = saleType === "Goods (FED in ST Mode)";
  const isFedStServices = saleType === "Services (FED in ST Mode)";
  const isSro297 = isSro297SaleType(saleType) || sandboxScenarioId === "SN024";
  const rateDesc = (() => {
    if (!fixture) {
      return line.rateDesc?.trim() || (line.taxRate ? `${line.taxRate}%` : "0%");
    }
    const fixtureDesc = scenarioFixtureRateDesc(fixture.saleType, fixture.taxRate, fixture.pralRateDesc);
    const lineNorm = normalizeFbrSaleType(line.saleType || "");
    const fixtureNorm = normalizeFbrSaleType(fixture.saleType);
    if (lineNorm === fixtureNorm && line.rateDesc?.trim()) return line.rateDesc.trim();
    return fixtureDesc;
  })();
  const qty = roundQty(line.qty);
  const salesTaxApplicable = roundMoney(
    salesTaxApplicableForPralLine({
      saleType,
      taxRate,
      rateDesc,
      valueSalesExcludingST,
      quantity: qty,
      fedStRsPerUnit: scenarioFixture?.fedStRsPerUnit,
      sandboxScenarioId,
    })
  );
  const furtherTax = roundMoney(isReducedRate ? 0 : line.furtherTax || 0);
  const extraTax = roundMoney(isReducedRate ? 0 : line.extraTax || 0);
  const fedPayable = roundMoney(
    isReducedRate ? 0 : fixture != null ? (fixture.fedPayable ?? 0) : line.fedPayable || 0
  );
  const fixedPrice = roundMoney(
    isReducedRate || isZeroRate || isProcessingConversion || isFedStGoods || isFedStServices || isSro297
      ? 0
      : line.fixedNotifiedValueOrRetailPrice ?? line.rate
  );
  const totalValues = roundMoney(valueSalesExcludingST + salesTaxApplicable + furtherTax + extraTax + fedPayable);

  return {
    hsCode: normalizeFbrHsCode(line.hsCode?.trim() || fixture?.hsCode || line.hsCode),
    productDescription: line.description?.trim() || "",
    rate: rateDesc,
    uoM: uomOverride?.trim() || resolveUomDescription(line.uomCode, fbrUoms),
    quantity: qty,
    totalValues,
    valueSalesExcludingST,
    fixedNotifiedValueOrRetailPrice: fixedPrice,
    salesTaxApplicable,
    salesTaxWithheldAtSource: roundMoney(line.salesTaxWithheldAtSource || 0),
    extraTax,
    furtherTax,
    sroScheduleNo: (scenarioFixture && scenarioFixture.sroScheduleNo !== undefined
      ? scenarioFixture.sroScheduleNo
      : fixture?.sroScheduleNo ?? line.sroScheduleNo
    )?.trim() || "",
    fedPayable,
    discount: roundMoney(lineDiscount),
    saleType: saleType,
    sroItemSerialNo: (scenarioFixture && scenarioFixture.sroItemSerialNo !== undefined
      ? scenarioFixture.sroItemSerialNo
      : fixture?.sroItemSerialNo ?? line.sroItemSerialNo
    )?.trim() || "",
  };
}

export async function assembleFbrInvoicePayload(input: {
  invoiceType: "Sale Invoice" | "Debit Note";
  invoiceDate: string;
  sellerNTNCNIC: string;
  sellerBusinessName: string;
  sellerProvince: string;
  sellerAddress: string;
  buyerNTNCNIC: string;
  buyerBusinessName: string;
  buyerProvince: string;
  buyerAddress: string;
  buyerRegistrationType: "Registered" | "Unregistered";
  invoiceRefNo: string;
  scenarioId?: string;
  lines: DocumentLine[];
  fbrUoms: { code: string; name: string }[];
  fbrToken?: string;
  hsUomCache?: Record<string, { uoms: string[]; fetchedAt: string }>;
}): Promise<FbrInvoicePayload> {
  const items = await Promise.all(
    input.lines.map(async (line) => {
      const preserveLineValues = input.invoiceType === "Sale Invoice";
      const aligned = preserveLineValues ? line : alignLineWithScenario(line, input.scenarioId);
      const uom = await resolveFbrItemUom({
        hsCode: aligned.hsCode,
        uomCode: aligned.uomCode,
        scenarioId: input.scenarioId,
        fbrUoms: input.fbrUoms,
        token: input.fbrToken,
        hsUomCache: input.hsUomCache,
      });
      return buildFbrLineItem(aligned, input.fbrUoms, uom, input.scenarioId, preserveLineValues);
    })
  );

  const payload: FbrInvoicePayload = {
    invoiceType: input.invoiceType,
    invoiceDate: input.invoiceDate,
    sellerNTNCNIC: normalizeFbrRegNo(input.sellerNTNCNIC),
    sellerBusinessName: input.sellerBusinessName.trim(),
    sellerProvince: input.sellerProvince.trim(),
    sellerAddress: input.sellerAddress.trim(),
    buyerNTNCNIC: normalizeFbrRegNo(input.buyerNTNCNIC),
    buyerBusinessName: input.buyerBusinessName.trim(),
    buyerProvince: input.buyerProvince.trim(),
    buyerAddress: input.buyerAddress.trim(),
    buyerRegistrationType: input.buyerRegistrationType,
    invoiceRefNo: input.invoiceRefNo.trim(),
    items,
  };

  if (input.scenarioId) {
    payload.scenarioId = input.scenarioId;
  }

  return payload;
}

export function fbrInvoiceType(doc: DocumentWithRelations): "Sale Invoice" | "Debit Note" {
  return doc.type === "sale_return" || doc.type === "debit_note" ? "Debit Note" : "Sale Invoice";
}

export function fbrBuyerRegNo(party: Party | null) {
  if (!party) return "";
  if (party.cnic?.trim()) return normalizeFbrRegNo(party.cnic);
  return normalizeFbrRegNo(party.ntn);
}
