/** FBR DI API constants — PRAL v1.12 */

export const FBR_GW_BASE = "https://gw.fbr.gov.pk";

export const FBR_ENDPOINTS = {
  validateSandbox: `${FBR_GW_BASE}/di_data/v1/di/validateinvoicedata_sb`,
  validateProduction: `${FBR_GW_BASE}/di_data/v1/di/validateinvoicedata`,
  postSandbox: `${FBR_GW_BASE}/di_data/v1/di/postinvoicedata_sb`,
  postProduction: `${FBR_GW_BASE}/di_data/v1/di/postinvoicedata`,
  provinces: `${FBR_GW_BASE}/pdi/v1/provinces`,
  doctypecode: `${FBR_GW_BASE}/pdi/v1/doctypecode`,
  itemdesccode: `${FBR_GW_BASE}/pdi/v1/itemdesccode`,
  sroitemcode: `${FBR_GW_BASE}/pdi/v1/sroitemcode`,
  transtypecode: `${FBR_GW_BASE}/pdi/v1/transtypecode`,
  uom: `${FBR_GW_BASE}/pdi/v1/uom`,
  sroSchedule: `${FBR_GW_BASE}/pdi/v1/SroSchedule`,
  saleTypeToRate: `${FBR_GW_BASE}/pdi/v2/SaleTypeToRate`,
  hsUom: `${FBR_GW_BASE}/pdi/v2/HS_UOM`,
  sroItem: `${FBR_GW_BASE}/pdi/v2/SROItem`,
  statl: `${FBR_GW_BASE}/dist/v1/statl`,
  getRegType: `${FBR_GW_BASE}/dist/v1/Get_Reg_Type`,
} as const;

/** PRAL portal “Environment Details” — sandbox validate + post (same security token for both). */
export const FBR_SANDBOX_ENVIRONMENT = {
  validateLabel: "API for Sandbox Invoices Detail (Validating Invoice Data)",
  validateUrl: FBR_ENDPOINTS.validateSandbox,
  postLabel: "API for Sandbox (Posting Invoice Data)",
  postUrl: FBR_ENDPOINTS.postSandbox,
  tokenHint:
    "Copy from PRAL → Environment Details. Paste the sandbox security token or the API link in each box (same token for both). Validate runs first, then post.",
} as const;

export const DEFAULT_SALE_TYPE = "Goods at Standard Rate (default)";

export const SRO_297_SALE_TYPE = "Goods as per SRO.297(I)/2023";

/** Exact `saleType` in DI_Scenarios_Sandbox_Testing.md SN024 sample JSON (PRAL sandbox scenario match). */
export const PRAL_SN024_SALE_TYPE = "Goods as per SRO.297(|)/2023";

export function isSro297SaleType(saleType: string) {
  const t = saleType.trim();
  return (
    t === SRO_297_SALE_TYPE ||
    t === PRAL_SN024_SALE_TYPE ||
    t === "Goods as per SRO.297(1)/2023"
  );
}

/** PRAL SN016 / SaleTypeToRate canonical string (no space after slash). */
export function normalizeFbrSaleType(saleType: string) {
  const trimmed = saleType.trim();
  if (trimmed === "Processing/ Conversion of Goods") {
    return "Processing/Conversion of Goods";
  }
  return trimmed;
}

/** Sale type string for validate/post JSON (scenario table + DI samples). */
export function saleTypeForPralPayload(scenarioId: string | undefined, saleType: string) {
  if (scenarioId === "SN024") return PRAL_SN024_SALE_TYPE;
  return normalizeFbrSaleType(saleType);
}

export function scenarioFixtureRateDesc(saleType: string, taxRate: number, pralRateDesc?: string) {
  if (pralRateDesc?.trim()) return pralRateDesc.trim();
  if (saleType === "Exempt Goods") return "Exempt";
  if (saleType === "Goods at zero-rate" || taxRate === 0) return "0%";
  return `${taxRate}%`;
}

export const FBR_SALE_TYPES = [
  DEFAULT_SALE_TYPE,
  "Goods at Reduced Rate",
  "Exempt Goods",
  "Goods at zero-rate",
  "3rd Schedule Goods",
  "Mobile Phones",
  "Processing/Conversion of Goods",
  "Goods (FED in ST Mode)",
  "Services (FED in ST Mode)",
  "Services",
  "Cement /Concrete Block",
  "Potassium Chlorate",
  SRO_297_SALE_TYPE,
  PRAL_SN024_SALE_TYPE,
  "Steel Melting and re-rolling",
  "Ship breaking",
  "Cotton Ginners",
  "Telecommunication services",
  "Toll Manufacturing",
  "Petroleum Products",
  "Electricity Supply to Retailers",
  "Gas to CNG stations",
  "Electric Vehicle",
  "CNG Sales",
  "Non-Adjustable Supplies",
] as const;

export type { FbrScenarioId } from "@/lib/fbr-scenarios";
export {
  ALL_FBR_SCENARIO_IDS,
  DEFAULT_ASSIGNED_SCENARIOS,
  DEFAULT_SANDBOX_SCENARIO_ID,
  FBR_SCENARIO_IDS,
  FBR_SCENARIOS,
  MANUFACTURER_ASSIGNED_SCENARIOS,
  PRAL_PORTAL_ASSIGNED_SCENARIOS,
  SERVICES_PROVIDER_ASSIGNED_SCENARIOS,
  SCENARIO_SALE_TYPE,
  defaultSandboxScenarioId,
  getScenarioFixture,
  scenarioHsCode,
  scenarioOptionLabel,
} from "@/lib/fbr-scenarios";

export const FBR_ERROR_MESSAGES: Record<string, string> = {
  "03": "FBR rejected the request body — check NTN is 7 digits (not 8), date is YYYY-MM-DD, and payload matches the official schema.",
  "0002": "Invalid buyer NTN/CNIC format (7 digits for NTN or 13 for CNIC).",
  "0005": "Invoice date must be YYYY-MM-DD.",
  "0008": "Sales tax withheld must be 0 or equal to sales tax.",
  "0019": "HS Code is required on every line.",
  "0029": "Debit note requires a valid original FBR invoice reference.",
  "0034": "Debit note date cannot be before the original invoice date.",
  "0037": "Debit note value cannot exceed the original invoice value.",
  "0043": "Date format must be YYYY-MM-DD.",
  "0044": "HS Code is required.",
  "0046": "Tax rate is required — select from FBR sale type rates.",
  "0050": "Sales tax withheld must match sales tax when applied.",
  "0052": "HS Code is not valid for the selected sale type.",
  "0097": "Provide UOM in KG for this HS Code.",
  "0099": "UoM is not allowed for the provided HS Code — use HS_UOM reference values.",
  "0079": "5% rate is not allowed when line value exceeds PKR 20,000.",
  "0088": "Invoice number format is invalid.",
  "0103": "Potassium Chlorate tax calculation does not match FBR formula.",
  "0113": "Date must be formatted as YYYY-MM-DD.",
  "0156": "Invalid NTN/CNIC format.",
  "0170": "5% rate disallowed above PKR 20,000 threshold.",
  "0173": "Invoice number format is invalid.",
  "0401": "Seller NTN/CNIC does not match the bearer token registration.",
  "0402": "Buyer NTN/CNIC does not match token registration.",
  "0053": "Buyer registration type does not match FBR's profile for that NTN/CNIC.",
  "0058": "Buyer and seller registration numbers cannot be the same.",
  "0205": "Sandbox scenario is not valid for this buyer registration profile.",
  "0204": "Line sale type does not match the selected sandbox scenario.",
  "0300": "Invalid numeric value on an invoice line (check qty, rate, and amounts).",
};

export function fbrErrorMessage(code: string, fallback?: string) {
  return FBR_ERROR_MESSAGES[code] || fallback || `FBR error ${code}`;
}
