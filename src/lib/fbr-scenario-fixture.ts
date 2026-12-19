import type { LineInput } from "@/actions/documents";
import { CUSTOM_ITEM_ID, DEFAULT_LINE_UOM } from "@/lib/documents";
import { buildSaleTypeChangePatch } from "@/lib/fbr-sale-type-rate";
import { FBR_UOM_NUMBERS_PIECES_UNITS, scenarioFbrUomDescription } from "@/lib/fbr-scenario-uom";
import { getScenarioBuyerProfile, isFbrSandboxBuyerName } from "@/lib/fbr-sandbox-buyers";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { isSro297SaleType, normalizeFbrSaleType, scenarioFixtureRateDesc } from "@/lib/fbr-constants";
import { getScenarioFixture } from "@/lib/fbr-scenarios";
import { normalizeInvoiceLine, savedLineInput } from "@/lib/sale-invoice-input";

type SaleTypeRate = { saleType: string; rateId: string; rateDesc: string };

type CatalogItem = {
  id: string;
  sku: string;
  name: string;
  hsCode: string;
  saleRate: number;
  taxRate: number;
};

type Customer = {
  id: string;
  name: string;
  registrationType?: string;
  ntn?: string;
};

/** Line + optional catalog item fields when applying a sandbox scenario fixture */
export function applyScenarioFixture({
  scenarioId,
  line,
  saleTypeRates,
  catalogItem,
  preserveCatalogItem,
}: {
  scenarioId: string;
  line: LineInput;
  saleTypeRates: SaleTypeRate[];
  catalogItem?: CatalogItem | null;
  /** When true, only FBR fields change (user keeps their catalog item). */
  preserveCatalogItem?: boolean;
}): Partial<LineInput> {
  const fixture = getScenarioFixture(scenarioId);
  if (!fixture) return {};

  const salePatch = buildSaleTypeChangePatch(fixture.saleType, saleTypeRates, line);
  const patch: Partial<LineInput> = {
    ...salePatch,
    saleType: fixture.saleType,
    hsCode: normalizeFbrHsCode(fixture.hsCode),
    taxRate: fixture.taxRate,
    rateDesc: scenarioFixtureRateDesc(fixture.saleType, fixture.taxRate, fixture.pralRateDesc),
    rateId: fixture.pralRateDesc?.trim() ? salePatch.rateId || "di-sn017-pral-rate" : salePatch.rateId,
    fedPayable: fixture.fedPayable ?? 0,
    sroScheduleNo: fixture.sroScheduleNo ?? "",
    sroItemSerialNo: fixture.sroItemSerialNo ?? "",
  };

  const scenarioUom = scenarioFbrUomDescription(scenarioId);
  patch.uomCode =
    fixture.lineUomCode?.trim() ||
    (scenarioUom === FBR_UOM_NUMBERS_PIECES_UNITS
      ? DEFAULT_LINE_UOM
      : scenarioUom === "MT"
        ? "MT"
        : scenarioUom === "Liter"
          ? "ltr"
          : scenarioUom === "KG" || scenarioUom === "Kilogram"
            ? "kg"
            : line.uomCode || DEFAULT_LINE_UOM);

  if (fixture.saleType === "Goods at Reduced Rate") {
    patch.extraTax = 0;
    patch.furtherTax = 0;
    patch.fedPayable = 0;
    patch.fixedNotifiedValueOrRetailPrice = 0;
  }

  if (fixture.saleType === "Goods at zero-rate") {
    patch.fixedNotifiedValueOrRetailPrice = 0;
  }

  if (normalizeFbrSaleType(fixture.saleType) === "Processing/Conversion of Goods") {
    patch.fixedNotifiedValueOrRetailPrice = 0;
  }

  if (fixture.saleType === "Goods (FED in ST Mode)") {
    patch.fixedNotifiedValueOrRetailPrice = 0;
  }

  if (fixture.saleType === "Services (FED in ST Mode)") {
    patch.fixedNotifiedValueOrRetailPrice = 0;
    patch.fedPayable = fixture.fedPayable ?? 0;
  }

  if (isSro297SaleType(fixture.saleType)) {
    patch.fixedNotifiedValueOrRetailPrice = 0;
  }

  const keepCatalog =
    preserveCatalogItem ?? (Boolean(line.itemId?.trim()) && line.itemId !== CUSTOM_ITEM_ID);

  if (keepCatalog && line.hsCode?.trim()) {
    patch.hsCode = line.hsCode.trim().replace(/[^\d.]/g, "").slice(0, 12);
  }

  if (!keepCatalog) {
    if (catalogItem) {
      patch.itemId = catalogItem.id;
      patch.itemCode = catalogItem.sku;
      patch.description = fixture.itemName;
      if (fixture.defaultValueExSt == null) patch.rate = catalogItem.saleRate;
    } else {
      patch.itemId = CUSTOM_ITEM_ID;
      patch.itemCode = fixture.itemSku;
      patch.description = fixture.itemName;
    }
  }

  if (fixture.defaultValueExSt != null && Number.isFinite(fixture.defaultValueExSt)) {
    const qty = fixture.defaultQty ?? 1;
    patch.qty = qty;
    // Invoice Rate column = PRAL valueSalesExcludingST per unit (audit snapshots).
    patch.rate = fixture.defaultValueExSt;
  } else if (!keepCatalog && fixture.defaultQty != null) {
    patch.qty = fixture.defaultQty;
  }

  if (fixture.fixedNotifiedEqualsValue && fixture.defaultValueExSt != null) {
    patch.fixedNotifiedValueOrRetailPrice = fixture.defaultValueExSt;
  }

  return patch;
}

/** PRAL `valueSalesExcludingST` for qty 1 from successful sandbox posts (when captured in fixtures). */
export function scenarioAuditUnitRate(scenarioId: string): number | undefined {
  const value = getScenarioFixture(scenarioId)?.defaultValueExSt;
  return value != null && Number.isFinite(value) ? value : undefined;
}

/** One invoice line prefilled from a sandbox scenario (JDX SNR snapshot defaults). */
export function buildScenarioInvoiceLine({
  scenarioId,
  saleTypeRates,
  catalogItem,
  taxOn,
  seed,
}: {
  scenarioId: string;
  saleTypeRates: SaleTypeRate[];
  catalogItem?: CatalogItem | null;
  taxOn: boolean;
  seed?: LineInput;
}): LineInput {
  const base = savedLineInput(
    seed ?? {
      itemId: CUSTOM_ITEM_ID,
      itemCode: "",
      description: "",
      uomCode: DEFAULT_LINE_UOM,
      qty: 1,
      rate: 0,
      taxRate: taxOn ? 18 : 0,
      hsCode: "",
      saleType: "Goods at Standard Rate (default)",
    },
  );
  return normalizeInvoiceLine(
    {
      ...base,
      ...applyScenarioFixture({
        scenarioId,
        line: base,
        saleTypeRates,
        catalogItem,
        preserveCatalogItem: false,
      }),
    },
    taxOn,
  );
}

export function findScenarioCustomer(customers: Customer[], scenarioId: string): Customer | undefined {
  const profile = getScenarioBuyerProfile(scenarioId);
  const ntnDigits = profile.ntn?.replace(/\D/g, "") || "";

  if (profile.key === "registered" && ntnDigits) {
    const byNtn = customers.find(
      (c) => c.registrationType === "Registered" && c.ntn?.replace(/\D/g, "") === ntnDigits,
    );
    if (byNtn) return byNtn;
  }

  if (profile.key === "unregistered_with_cnic" && profile.cnic) {
    const byCnic = customers.find(
      (c) =>
        c.registrationType === "Unregistered" &&
        (c as Customer & { cnic?: string }).cnic === profile.cnic,
    );
    if (byCnic) return byCnic;
  }

  if (profile.key === "unregistered") {
    const byName = customers.find((c) => c.name === profile.name);
    if (byName) return byName;
  }

  const exact = customers.find(
    (c) => c.name === profile.name && c.registrationType === profile.registrationType,
  );
  if (exact) return exact;

  const bySandboxName = customers.find((c) => isFbrSandboxBuyerName(c.name || ""));
  if (bySandboxName && bySandboxName.registrationType === profile.registrationType) {
    if (profile.registrationType === "Registered" && ntnDigits && bySandboxName.ntn?.replace(/\D/g, "") === ntnDigits) {
      return bySandboxName;
    }
    if (profile.key === "unregistered") return bySandboxName;
  }

  return customers.find((c) => c.registrationType === profile.registrationType);
}
