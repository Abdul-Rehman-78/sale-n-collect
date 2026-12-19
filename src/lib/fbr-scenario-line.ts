import type { LineInput } from "@/actions/documents";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM } from "@/lib/documents";
import { buildSaleTypeChangePatch, type SaleTypeRate } from "@/lib/fbr-sale-type-rate";
import { FBR_UOM_NUMBERS_PIECES_UNITS, scenarioFbrUomDescription } from "@/lib/fbr-scenario-uom";
import { isSro297SaleType, normalizeFbrSaleType, scenarioFixtureRateDesc } from "@/lib/fbr-constants";
import { getScenarioFixture } from "@/lib/fbr-scenarios";
import type { DocumentLine } from "@/types/database";

/** Normalize HS for comparison (PRAL uses `dddd.dddd` e.g. 9983.0000). */
export function normalizeFbrHsCode(value: string | null | undefined) {
  const raw = (value || "").trim().replace(/[^\d.]/g, "");
  if (!raw) return "";
  const [head, tail] = raw.split(".");
  const left = (head || "").padStart(4, "0").slice(-4);
  const right = (tail || "0000").padEnd(4, "0").slice(0, 4);
  return `${left}.${right}`;
}

function scenarioLineUomCode(
  fixture: ReturnType<typeof getScenarioFixture>,
  scenarioUom: string,
  lineUom: string
) {
  if (fixture?.lineUomCode?.trim()) return fixture.lineUomCode.trim();
  if (scenarioUom === FBR_UOM_NUMBERS_PIECES_UNITS) return DEFAULT_LINE_UOM;
  if (scenarioUom === "MT") return "MT";
  if (scenarioUom === "Liter") return "ltr";
  if (scenarioUom === "KG" || scenarioUom === "Kilogram") return "kg";
  return lineUom;
}

/**
 * PRAL sandbox scenarios (SN018/SN019 services, etc.) require a fixed saleType + hsCode pair.
 * See FBR_DI_API_Implementation_Guide.md §2 and scenario table in Technical Spec v1.12 §9.
 */
export function alignLineWithSandboxScenario<
  T extends Pick<
    LineInput,
    | "saleType"
    | "hsCode"
    | "taxRate"
    | "fedPayable"
    | "sroScheduleNo"
    | "sroItemSerialNo"
    | "rateId"
    | "rateDesc"
    | "uomCode"
    | "extraTax"
    | "furtherTax"
    | "fixedNotifiedValueOrRetailPrice"
  >,
>(line: T, scenarioId?: string | null, saleTypeRates?: SaleTypeRate[]): T {
  if (!scenarioId?.trim()) return line;
  const fixture = getScenarioFixture(scenarioId);
  if (!fixture) return line;

  const scenarioUom = scenarioFbrUomDescription(scenarioId);
  const uomCode = scenarioLineUomCode(fixture, scenarioUom, line.uomCode);

  let aligned: T = {
    ...line,
    saleType: fixture.saleType,
    hsCode: normalizeFbrHsCode(fixture.hsCode),
    taxRate: fixture.taxRate,
    fedPayable: fixture.fedPayable ?? 0,
    sroScheduleNo: fixture.sroScheduleNo ?? "",
    sroItemSerialNo: fixture.sroItemSerialNo ?? "",
    uomCode: uomCode || line.uomCode,
  };

  if (saleTypeRates?.length) {
    const salePatch = buildSaleTypeChangePatch(fixture.saleType, saleTypeRates, aligned);
    aligned = {
      ...aligned,
      ...salePatch,
      rateDesc: fixture.pralRateDesc?.trim() || salePatch.rateDesc || aligned.rateDesc,
      taxRate: fixture.taxRate,
    };
  }

  const rateDesc = scenarioFixtureRateDesc(fixture.saleType, fixture.taxRate, fixture.pralRateDesc);

  const reducedRate = fixture.saleType === "Goods at Reduced Rate";
  const zeroRate = fixture.saleType === "Goods at zero-rate";
  const processingConversion =
    normalizeFbrSaleType(fixture.saleType) === "Processing/Conversion of Goods";
  const fedStGoods = fixture.saleType === "Goods (FED in ST Mode)";
  const fedStServices = fixture.saleType === "Services (FED in ST Mode)";
  const sro297 = isSro297SaleType(fixture.saleType);

  return {
    ...aligned,
    saleType: fixture.saleType,
    hsCode: normalizeFbrHsCode(fixture.hsCode),
    taxRate: fixture.taxRate,
    fedPayable: fixture.fedPayable ?? 0,
    sroScheduleNo: fixture.sroScheduleNo ?? "",
    sroItemSerialNo: fixture.sroItemSerialNo ?? "",
    rateDesc,
    uomCode: uomCode || line.uomCode,
    ...(reducedRate
      ? {
          extraTax: 0,
          furtherTax: 0,
          fedPayable: 0,
          fixedNotifiedValueOrRetailPrice: 0,
        }
      : {}),
    ...(zeroRate || processingConversion || fedStGoods || fedStServices || sro297
      ? {
          fixedNotifiedValueOrRetailPrice: 0,
        }
      : {}),
  };
}

/** Keep catalog line identity (description/SKU/rate) while applying scenario FBR fields. */
export function lineHasCatalogItem(line: Pick<LineInput, "itemId">) {
  return Boolean(line.itemId?.trim() && line.itemId !== CUSTOM_ITEM_ID);
}

export function mergeSandboxFbrAlignment<
  T extends LineInput,
>(line: T, scenarioId?: string | null, saleTypeRates?: SaleTypeRate[]): T {
  const aligned = alignLineWithSandboxScenario(line, scenarioId, saleTypeRates);
  // Keep the user's typed HS as-is in the editor (normalize only on save / fiscal JSON).
  const userHs = (line.hsCode || "").trim().replace(/[^\d.]/g, "").slice(0, 12);
  const hsPatch = userHs ? { hsCode: userHs } : {};
  if (!lineHasCatalogItem(line)) {
    return { ...aligned, ...hsPatch };
  }
  return {
    ...aligned,
    ...hsPatch,
    itemId: line.itemId,
    itemCode: line.itemCode,
    description: line.description,
    rate: line.rate,
  };
}

export function documentLineMatchesScenario(line: DocumentLine, scenarioId: string) {
  const fixture = getScenarioFixture(scenarioId);
  if (!fixture) return true;
  return (
    normalizeFbrSaleType(line.saleType || "") === normalizeFbrSaleType(fixture.saleType)
  );
}
