/**
 * PRAL sandbox scenarios SN001–SN028.
 * Catalogue text: `FBR_DI_API_Implementation_Guide.md` §3 (Section 9).
 * Sample payloads: `DI_Scenarios_Sandbox_Testing.md`.
 * Pre-submit rules: `error-codes-reference.md` (+ `fbr-validation.ts`).
 */
const DEFAULT_SALE_TYPE = "Goods at Standard Rate (default)";
/** DI_Scenarios_Sandbox_Testing.md SN024 sample `saleType` (must match PRAL scenario SN024). */
const SN024_SALE_TYPE = "Goods as per SRO.297(|)/2023";

export const FBR_SCENARIO_IDS = [
  "SN001",
  "SN002",
  "SN003",
  "SN004",
  "SN005",
  "SN006",
  "SN007",
  "SN008",
  "SN009",
  "SN010",
  "SN011",
  "SN012",
  "SN013",
  "SN014",
  "SN015",
  "SN016",
  "SN017",
  "SN018",
  "SN019",
  "SN020",
  "SN021",
  "SN022",
  "SN023",
  "SN024",
  "SN025",
  "SN026",
  "SN027",
  "SN028",
] as const;

export type FbrScenarioId = (typeof FBR_SCENARIO_IDS)[number];

export type ScenarioFixture = {
  id: FbrScenarioId;
  description: string;
  saleType: string;
  itemSku: string;
  itemName: string;
  hsCode: string;
  taxRate: number;
  buyerRegistration: "Registered" | "Unregistered";
  /** PRAL `rate` string when not `${taxRate}%` (e.g. SN017 composite rate). */
  pralRateDesc?: string;
  /** PRAL `uoM` when fixed for this scenario (DI sandbox samples). */
  uomDescription?: string;
  /** Short UOM on invoice line row (maps to `uomDescription` for fiscal JSON). */
  lineUomCode?: string;
  /** Fixed Rs per UOM for FED-in-ST composite rates (added to `salesTaxApplicable`, not `fedPayable`). */
  fedStRsPerUnit?: number;
  fedPayable?: number;
  sroScheduleNo?: string;
  sroItemSerialNo?: string;
  /** Wire `extraTax` as "" (SN005). Numeric 0 is rejected with 0091 on that scenario. */
  blankExtraTax?: boolean;
  /** Sandbox buyer row. Unset keeps the legacy registered / CNIC mapping. */
  buyerKey?: "registered" | "unregistered" | "unregistered_with_cnic";
  /** SN026–SN028 apply only when registered as retailer in sales tax profile */
  retailerOnly?: boolean;
  /** PRAL `quantity` / value ex ST from successful sandbox posts (JDX SNR snapshots). */
  defaultQty?: number;
  defaultValueExSt?: number;
  /** When true, `fixedNotifiedValueOrRetailPrice` matches `defaultValueExSt` (qty 1). */
  fixedNotifiedEqualsValue?: boolean;
};

/** Implementation Guide §3 — full sandbox scenario catalogue (description + sale type). */
export const FBR_DI_SCENARIO_CATALOG: readonly {
  id: FbrScenarioId;
  description: string;
  saleType: string;
  retailerOnly?: boolean;
}[] = [
  { id: "SN001", description: "Goods at standard rate to registered buyers", saleType: "Goods at Standard Rate (default)" },
  { id: "SN002", description: "Goods at standard rate to unregistered buyers", saleType: "Goods at Standard Rate (default)" },
  { id: "SN003", description: "Sale of Steel (Melted and Re-Rolled)", saleType: "Steel Melting and re-rolling" },
  { id: "SN004", description: "Sale by Ship Breakers", saleType: "Ship breaking" },
  { id: "SN005", description: "Reduced rate sale", saleType: "Goods at Reduced Rate" },
  { id: "SN006", description: "Exempt goods sale", saleType: "Exempt Goods" },
  { id: "SN007", description: "Zero rated sale", saleType: "Goods at zero-rate" },
  { id: "SN008", description: "Sale of 3rd schedule goods", saleType: "3rd Schedule Goods" },
  { id: "SN009", description: "Cotton Spinners purchase from Cotton Ginners (Textile)", saleType: "Cotton Ginners" },
  { id: "SN010", description: "Telecom services rendered/provided", saleType: "Telecommunication services" },
  { id: "SN011", description: "Toll Manufacturing sale by Steel sector", saleType: "Toll Manufacturing" },
  { id: "SN012", description: "Sale of Petroleum products", saleType: "Petroleum Products" },
  { id: "SN013", description: "Electricity Supply to Retailers", saleType: "Electricity Supply to Retailers" },
  { id: "SN014", description: "Sale of Gas to CNG stations", saleType: "Gas to CNG stations" },
  { id: "SN015", description: "Sale of mobile phones", saleType: "Mobile Phones" },
  { id: "SN016", description: "Processing / Conversion of Goods", saleType: "Processing/Conversion of Goods" },
  { id: "SN017", description: "Sale of Goods where FED charged in ST mode", saleType: "Goods (FED in ST Mode)" },
  { id: "SN018", description: "Services where FED charged in ST mode", saleType: "Services (FED in ST Mode)" },
  { id: "SN019", description: "Services rendered or provided", saleType: "Services" },
  { id: "SN020", description: "Sale of Electric Vehicles", saleType: "Electric Vehicle" },
  { id: "SN021", description: "Sale of Cement/Concrete Block", saleType: "Cement/Concrete Block" },
  { id: "SN022", description: "Sale of Potassium Chlorate", saleType: "Potassium Chlorate" },
  { id: "SN023", description: "Sale of CNG", saleType: "CNG Sales" },
  { id: "SN024", description: "Goods sold listed in SRO 297(1)/2023", saleType: "Goods as per SRO.297(I)/2023" },
  { id: "SN025", description: "Drugs at fixed ST rate (8th Sch. Table 1, S.81)", saleType: "Non-Adjustable Supplies" },
  { id: "SN026", description: "Sale to End Consumer by retailers", saleType: "Goods at Standard Rate (default)", retailerOnly: true },
  { id: "SN027", description: "Sale to End Consumer by retailers", saleType: "3rd Schedule Goods", retailerOnly: true },
  { id: "SN028", description: "Sale to End Consumer by retailers", saleType: "Goods at Reduced Rate", retailerOnly: true },
];

/** Key FBR sale error codes to watch per scenario (`error-codes-reference.md`). */
export const FBR_SCENARIO_ERROR_HINTS: Partial<Record<FbrScenarioId, string>> = {
  SN001: "0052 HS ↔ sale type · 0104 tax = value × rate",
  SN002: "0052 · 0104 · unregistered buyer NTN optional in sandbox",
  SN005: "0077 SRO when rate ≠ 18% · 0079/0170 value > 20,000 vs 5% · 0091 no extraTax",
  SN006: "Exempt: salesTaxApplicable = 0",
  SN007: "Zero-rated ≠ exempt — rate 0%",
  SN008: "0090 fixed/notified value required · 0102 3rd Schedule tax calc",
  SN009: "0100 registered buyer · 0008/0050 ST withheld rules",
  SN011: "0056 toll manufacturing buyer sector",
  SN016: "0101 HS 8805.2100 cannot be Services sale type",
  SN017: "FED in ST mode — fedPayable vs salesTaxApplicable",
  SN018: "0061 UoM Bill of lading for 200/bill rate",
  SN019: "0052 services HS (e.g. Ch. 98) · 0060 SqY UoM for 50/100 SqY rates",
  SN022: "0103 Potassium Chlorate tax formula · 0097 UoM KG",
  SN024: "0077/0078 SRO schedule + item serial from reference APIs",
  SN025: "0093 manufacturer + Non-adjustable / Eighth Schedule gate",
  SN026: "Retailer profile only (Guide §3)",
  SN027: "Retailer profile only · 0090/0102 as 3rd Schedule",
  SN028: "Retailer profile only · reduced rate rules",
};

export function getScenarioCatalogEntry(id: string) {
  return FBR_DI_SCENARIO_CATALOG.find((row) => row.id === id);
}

/** PRAL DI API Section 9 — sandbox scenarios SN001–SN028 */
export const FBR_SCENARIOS: ScenarioFixture[] = [
  {
    id: "SN001",
    description: "Goods at Standard Rate to Registered Buyers",
    saleType: DEFAULT_SALE_TYPE,
    itemSku: "SN001-FAN",
    itemName: "Ceiling Fan 56 inch (Standard Rate)",
    hsCode: "8414.5110",
    taxRate: 18,
    buyerRegistration: "Registered",
    defaultQty: 1,
    defaultValueExSt: 5001,
    fixedNotifiedEqualsValue: true,
  },
  {
    id: "SN002",
    description: "Goods at Standard Rate to Unregistered Buyers",
    saleType: DEFAULT_SALE_TYPE,
    itemSku: "SN002-FAN",
    itemName: "Ceiling Fan 56 inch (Unregistered Buyer)",
    hsCode: "8414.5110",
    taxRate: 18,
    buyerRegistration: "Unregistered",
    defaultQty: 1,
    defaultValueExSt: 6700,
    fixedNotifiedEqualsValue: true,
  },
  {
    id: "SN003",
    description: "Sale of Steel (Melted and Re-Rolled)",
    saleType: "Steel Melting and re-rolling",
    itemSku: "SN003-STL",
    itemName: "Steel Rebar Melted & Re-Rolled",
    hsCode: "7214.2000",
    taxRate: 18,
    buyerRegistration: "Unregistered",
    uomDescription: "MT",
  },
  {
    id: "SN004",
    description: "Sale by Ship Breakers",
    saleType: "Ship breaking",
    itemSku: "SN004-SHP",
    itemName: "Ship Breaking Scrap Steel",
    hsCode: "7204.4990",
    taxRate: 18,
    buyerRegistration: "Unregistered",
    uomDescription: "MT",
  },
  {
    id: "SN005",
    description: "Reduced Rate Sale",
    saleType: "Goods at Reduced Rate",
    itemSku: "SN005-MLK",
    itemName: "Milk Powder (Reduced Rate)",
    hsCode: "0102.2930",
    taxRate: 1,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    sroScheduleNo: "EIGHTH SCHEDULE Table 1",
    sroItemSerialNo: "82",
    blankExtraTax: true,
    defaultQty: 1,
    defaultValueExSt: 8900,
  },
  {
    id: "SN006",
    description: "Exempt Goods Sale",
    saleType: "Exempt Goods",
    itemSku: "SN006-EXM",
    itemName: "Exempt Agricultural Produce",
    hsCode: "0102.2930",
    taxRate: 0,
    buyerRegistration: "Registered",
    buyerKey: "registered",
    sroScheduleNo: "6th Schd Table I",
    sroItemSerialNo: "100",
    defaultQty: 1,
    defaultValueExSt: 700,
    fixedNotifiedEqualsValue: true,
  },
  {
    id: "SN007",
    description: "Zero Rated Sale",
    saleType: "Goods at zero-rate",
    itemSku: "SN007-ZRO",
    itemName: "Zero Rated Export Goods",
    hsCode: "0101.2100",
    taxRate: 0,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    sroScheduleNo: "327(I)/2008",
    sroItemSerialNo: "1",
    defaultQty: 1,
    defaultValueExSt: 4509,
  },
  {
    id: "SN008",
    description: "Sale of 3rd schedule goods",
    saleType: "3rd Schedule Goods",
    itemSku: "SN008-3RD",
    itemName: "Ice Cream (3rd Schedule)",
    hsCode: "2105.0000",
    taxRate: 18,
    buyerRegistration: "Registered",
    buyerKey: "registered",
    uomDescription: "KG",
    lineUomCode: "kg",
    sroScheduleNo: "3rd Schedule Goods",
    sroItemSerialNo: "2",
    defaultQty: 1,
    defaultValueExSt: 1000,
    fixedNotifiedEqualsValue: true,
  },
  {
    id: "SN009",
    description: "Cotton Spinners purchase from Cotton Ginners (Textile)",
    saleType: "Cotton Ginners",
    itemSku: "SN009-CTN",
    itemName: "Raw Cotton Bales",
    hsCode: "5201.0000",
    taxRate: 18,
    buyerRegistration: "Registered",
  },
  {
    id: "SN010",
    description: "Telecom services rendered or provided",
    saleType: "Telecommunication services",
    itemSku: "SN010-TLC",
    itemName: "Telecom Monthly Package",
    hsCode: "9984.0000",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN011",
    description: "Toll Manufacturing sale by Steel sector",
    saleType: "Toll Manufacturing",
    itemSku: "SN011-TOL",
    itemName: "Toll Manufacturing Steel Job",
    hsCode: "7214.2000",
    taxRate: 18,
    buyerRegistration: "Unregistered",
    uomDescription: "MT",
  },
  {
    id: "SN012",
    description: "Sale of Petroleum products",
    saleType: "Petroleum Products",
    itemSku: "SN012-PET",
    itemName: "Premium Motor Spirit",
    hsCode: "2710.1259",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN013",
    description: "Electricity Supply to Retailers",
    saleType: "Electricity Supply to Retailers",
    itemSku: "SN013-ELC",
    itemName: "Electricity Supply (kWh)",
    hsCode: "2716.0000",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN014",
    description: "Sale of Gas to CNG stations",
    saleType: "Gas to CNG stations",
    itemSku: "SN014-GAS",
    itemName: "Natural Gas Supply",
    hsCode: "2711.2100",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN015",
    description: "Sale of mobile phones",
    saleType: "Mobile Phones",
    itemSku: "SN015-MOB",
    itemName: "Smartphone 128GB",
    hsCode: "8517.1200",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN016",
    description: "Processing / Conversion of Goods",
    saleType: "Processing/Conversion of Goods",
    itemSku: "SN016-PRC",
    itemName: "Fabric Processing / Conversion",
    hsCode: "0101.2100",
    taxRate: 18,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    sroScheduleNo: "",
    sroItemSerialNo: "",
    defaultQty: 1,
    defaultValueExSt: 8007,
  },
  {
    id: "SN017",
    description: "Sale of Goods where FED is Charged in ST Mode",
    saleType: "Goods (FED in ST Mode)",
    itemSku: "SN017-FED",
    itemName: "FED-in-ST Mode Goods",
    hsCode: "2710.1240",
    taxRate: 18,
    pralRateDesc: "18% and Rs. 80 per Liter",
    fedStRsPerUnit: 80,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    fedPayable: 0,
    uomDescription: "Liter",
    lineUomCode: "ltr",
    sroScheduleNo: "",
    sroItemSerialNo: "",
    defaultQty: 1,
    defaultValueExSt: 100,
  },
  {
    id: "SN018",
    description: "Services Rendered or Provided Where FED is Charged in ST Mode",
    saleType: "Services (FED in ST Mode)",
    itemSku: "SN018-FES",
    itemName: "FED-in-ST Mode Service",
    hsCode: "0101.2100",
    taxRate: 8,
    buyerRegistration: "Unregistered",
    fedPayable: 0,
    defaultQty: 1,
    defaultValueExSt: 7800,
  },
  {
    id: "SN019",
    description: "Services Rendered or Provided",
    saleType: "Services",
    itemSku: "SN019-SVC",
    itemName: "Professional Services",
    hsCode: "9815.5000",
    taxRate: 5,
    buyerRegistration: "Unregistered",
    sroScheduleNo: "ICTO TABLE I",
    sroItemSerialNo: "1(ii)(ii)(a)",
    defaultQty: 1,
    defaultValueExSt: 8766,
    fixedNotifiedEqualsValue: true,
  },
  {
    id: "SN020",
    description: "Sale of Electric Vehicles",
    saleType: "Electric Vehicle",
    itemSku: "SN020-EV",
    itemName: "Electric Vehicle Sedan",
    hsCode: "8703.8000",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN021",
    description: "Sale of Cement / Concrete Block",
    saleType: "Cement /Concrete Block",
    itemSku: "SN021-CEM",
    itemName: "OPC Cement Bag 50kg",
    hsCode: "2523.2900",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN022",
    description: "Sale of Potassium Chlorate",
    saleType: "Potassium Chlorate",
    itemSku: "SN022-KCL",
    itemName: "Potassium Chlorate",
    hsCode: "2829.1100",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN023",
    description: "Sale of CNG",
    saleType: "CNG Sales",
    itemSku: "SN023-CNG",
    itemName: "CNG per kg",
    hsCode: "2711.1100",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN024",
    description: "Goods Sold that are Listed in SRO 297(1)/2023",
    saleType: SN024_SALE_TYPE,
    itemSku: "SN024-SRO",
    itemName: "SRO 297 Dairy Product",
    hsCode: "0101.2100",
    taxRate: 25,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    sroScheduleNo: "297(I)/2023-Table-I",
    sroItemSerialNo: "12",
    defaultQty: 1,
    defaultValueExSt: 780,
  },
  {
    id: "SN025",
    description: "Drugs at fixed ST rate (8th Sch. Table 1, S.81)",
    saleType: "Non-Adjustable Supplies",
    itemSku: "SN025-DRG",
    itemName: "Fixed Rate Medicine",
    hsCode: "3004.9090",
    taxRate: 18,
    buyerRegistration: "Unregistered",
  },
  {
    id: "SN026",
    description: "Sale to End Consumer by retailers (standard)",
    saleType: DEFAULT_SALE_TYPE,
    itemSku: "SN026-RTL",
    itemName: "Ceiling Fan 56 inch (Retail)",
    hsCode: "8414.5110",
    taxRate: 18,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    sroScheduleNo: "",
    sroItemSerialNo: "",
    retailerOnly: true,
    defaultQty: 1,
    defaultValueExSt: 1000,
    fixedNotifiedEqualsValue: true,
  },
  {
    id: "SN027",
    description: "Sale to End Consumer by retailers (3rd schedule)",
    saleType: "3rd Schedule Goods",
    itemSku: "SN027-RTL",
    itemName: "Ice Cream (3rd Schedule)",
    hsCode: "2105.0000",
    taxRate: 18,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    uomDescription: "KG",
    lineUomCode: "kg",
    sroScheduleNo: "3rd Schedule Goods",
    sroItemSerialNo: "2",
    retailerOnly: true,
    defaultQty: 1,
    defaultValueExSt: 1000,
    fixedNotifiedEqualsValue: true,
  },
  {
    id: "SN028",
    description: "Sale to End Consumer by retailers (reduced rate)",
    saleType: "Goods at Reduced Rate",
    itemSku: "SN028-RTL",
    itemName: "Milk Powder (Reduced Rate)",
    hsCode: "0102.2930",
    taxRate: 1,
    buyerRegistration: "Unregistered",
    buyerKey: "unregistered",
    sroScheduleNo: "EIGHTH SCHEDULE Table 1",
    sroItemSerialNo: "82",
    blankExtraTax: true,
    retailerOnly: true,
    defaultQty: 1,
    defaultValueExSt: 1000,
  },
];

export const SCENARIO_SALE_TYPE: Record<FbrScenarioId, string> = Object.fromEntries(
  FBR_SCENARIOS.map((s) => [s.id, s.saleType])
) as Record<FbrScenarioId, string>;

/** Manufacturer / All Other Sectors default from PRAL Section 10 */
export const MANUFACTURER_ASSIGNED_SCENARIOS: FbrScenarioId[] = [
  "SN001",
  "SN002",
  "SN005",
  "SN006",
  "SN007",
  "SN015",
  "SN016",
  "SN017",
  "SN021",
  "SN022",
  "SN024",
];

/** Full Section 9 catalogue — all sandbox scenarios (FBR settings / reference only). */
export const ALL_FBR_SCENARIO_IDS: FbrScenarioId[] = [...FBR_SCENARIO_IDS];

/** Service-provider-only subset (legacy ERP default). */
export const SERVICES_PROVIDER_ASSIGNED_SCENARIOS: FbrScenarioId[] = ["SN018", "SN019"];

/**
 * Scenarios assigned on the PRAL sandbox portal (Scenario Details modal).
 * Invoice dropdown + default FBR config use this list only.
 */
export const PRAL_PORTAL_ASSIGNED_SCENARIOS: FbrScenarioId[] = [
  "SN001",
  "SN002",
  "SN005",
  "SN006",
  "SN007",
  "SN016",
  "SN017",
  "SN018",
  "SN019",
  "SN024",
];

/** Default sandbox scenario list for new tenants and legacy config migration. */
export const DEFAULT_ASSIGNED_SCENARIOS: FbrScenarioId[] = [...PRAL_PORTAL_ASSIGNED_SCENARIOS];

export const DEFAULT_SANDBOX_SCENARIO_ID: FbrScenarioId = DEFAULT_ASSIGNED_SCENARIOS[0];

function sameScenarioIdSet(a: string[], b: readonly string[]) {
  if (a.length !== b.length) return false;
  const left = [...a].map((s) => s.trim()).sort();
  const right = [...b].map((s) => s.trim()).sort();
  return left.every((id, index) => id === right[index]);
}

export function defaultSandboxScenarioId(assigned?: string[]): FbrScenarioId {
  const first = assigned?.find((id) => getScenarioFixture(id));
  return (first as FbrScenarioId) || DEFAULT_SANDBOX_SCENARIO_ID;
}

/** Sale invoice sandbox dropdown — tenant-selected scenarios, else PRAL portal default. */
export function invoiceSandboxScenarioIds(assigned: string[]): FbrScenarioId[] {
  const picked = assigned
    .map((id) => id.trim())
    .filter((id): id is FbrScenarioId => FBR_SCENARIO_IDS.includes(id as FbrScenarioId));
  if (picked.length) return picked;
  return [...PRAL_PORTAL_ASSIGNED_SCENARIOS];
}

/** DB migration default (manufacturer bundle without services scenarios). */
const MIGRATION_DEFAULT_ASSIGNED_SCENARIOS: FbrScenarioId[] = [
  "SN001",
  "SN002",
  "SN005",
  "SN006",
  "SN007",
  "SN015",
  "SN016",
  "SN017",
  "SN021",
  "SN022",
  "SN024",
];

export function isLegacyAssignedScenarioList(ids: string[]): boolean {
  if (sameScenarioIdSet(ids, PRAL_PORTAL_ASSIGNED_SCENARIOS)) return false;
  const legacySets: readonly (readonly FbrScenarioId[])[] = [
    SERVICES_PROVIDER_ASSIGNED_SCENARIOS,
    MANUFACTURER_ASSIGNED_SCENARIOS,
    MIGRATION_DEFAULT_ASSIGNED_SCENARIOS,
  ];
  return legacySets.some((set) => sameScenarioIdSet(ids, set));
}

export function getScenarioFixture(id: string): ScenarioFixture | undefined {
  return FBR_SCENARIOS.find((s) => s.id === id);
}

export function scenarioOptionLabel(id: string): string {
  const guide = getScenarioCatalogEntry(id);
  const row = getScenarioFixture(id);
  if (!guide && !row) return id;
  const retailer = guide?.retailerOnly || row?.retailerOnly ? " (retailer only)" : "";
  const buyerTag = row?.buyerRegistration === "Unregistered" ? " · unreg buyer" : row ? " · reg buyer" : "";
  const description = guide?.description ?? row!.description;
  const saleType = guide?.saleType ?? row!.saleType;
  return `${id} — ${description} · ${saleType}${retailer}${buyerTag}`;
}

export function scenarioHsCode(id: FbrScenarioId): string {
  return getScenarioFixture(id)?.hsCode ?? "8414.5110";
}

export function uniqueScenarioSaleTypes(): string[] {
  return [...new Set(FBR_SCENARIOS.map((s) => s.saleType))];
}
