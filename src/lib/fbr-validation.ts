import { isSro297SaleType, normalizeFbrSaleType } from "@/lib/fbr-constants";
import { buyerRegistrationType } from "@/lib/document-print";
import { scenarioFbrUomDescription } from "@/lib/fbr-scenario-uom";
import {
  documentLineMatchesScenario,
  mergeSandboxFbrAlignment,
} from "@/lib/fbr-scenario-line";
import { getScenarioFixture } from "@/lib/fbr-scenarios";
import { normalizeFbrRegNo, sanitizeFbrText, type FbrInvoicePayload } from "@/lib/fbr-payload";
import { validateCnic, validateNtn } from "@/lib/format";
import type { Company, DocumentLine, DocumentWithRelations, Party } from "@/types/database";
import { isSaleInvoiceType } from "@/lib/sale-invoice-workflow";

export type FbrValidationIssue = { code: string; message: string; field?: string; lineIndex?: number };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateInvoiceDate(date: string): FbrValidationIssue | null {
  if (!DATE_RE.test(date)) {
    return { code: "0005", message: "Invoice date must be YYYY-MM-DD.", field: "date" };
  }
  return null;
}

function validateFbrRegNo(value: string, label: string, field: string, required = true): FbrValidationIssue | null {
  const normalized = normalizeFbrRegNo(value);
  if (!normalized) {
    return required ? { code: "0002", message: `${label} NTN/CNIC is required.`, field } : null;
  }
  // Letter-containing registration numbers are sent as entered, so skip the digit-length check.
  if (!/[A-Za-z]/.test(normalized) && normalized.length !== 7 && normalized.length !== 13) {
    return {
      code: "0156",
      message: `${label} registration must be 7-digit NTN or 13-digit CNIC.`,
      field,
    };
  }
  return null;
}

export function validateSellerProfile(company: Company | null): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  const sellerNtnIssue = validateFbrRegNo(company?.ntn || "", "Seller", "sellerNTNCNIC");
  if (sellerNtnIssue) issues.push(sellerNtnIssue);

  if (!company?.name?.trim()) {
    issues.push({
      code: "0401",
      message: "Company name is required. Update it under Settings → My Company.",
      field: "sellerBusinessName",
    });
  }
  if (!company?.address?.trim()) {
    issues.push({
      code: "0401",
      message: "Company address is required for FBR. Update it under Settings → My Company.",
      field: "sellerAddress",
    });
  }
  return issues;
}

export function validateBuyerProfile(party: Party | null): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  if (!party) {
    issues.push({ code: "0002", message: "Customer is required before posting to FBR.", field: "buyerBusinessName" });
    return issues;
  }
  if (!party.name?.trim()) {
    issues.push({ code: "0002", message: "Buyer business name is required.", field: "buyerBusinessName" });
  }
  if (!party.address?.trim()) {
    issues.push({ code: "0002", message: "Buyer address is required for FBR.", field: "buyerAddress" });
  }
  return issues;
}

export function validateBuyerRegNo(party: Party | null, registrationType?: string): FbrValidationIssue | null {
  const regType = registrationType || party?.registrationType || "Registered";
  if (regType === "Unregistered") return null;

  const ntn = party?.ntn?.trim() || "";
  const cnic = party?.cnic?.trim() || "";
  if (!ntn && !cnic) {
    return { code: "0002", message: "Registered buyer requires NTN or CNIC.", field: "buyerNTNCNIC" };
  }
  if (ntn && !validateNtn(ntn)) {
    return { code: "0002", message: "Invalid buyer NTN format.", field: "buyerNTNCNIC" };
  }
  if (cnic && !validateCnic(cnic)) {
    return { code: "0156", message: "Invalid buyer CNIC format (13 digits).", field: "buyerNTNCNIC" };
  }
  return null;
}

export function validateLineTaxRules(line: DocumentLine, index: number): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  const description = sanitizeFbrText(line.description || "");
  if (!description) {
    issues.push({
      code: "0019",
      message: `Line ${index + 1}: Item description is required.`,
      field: "productDescription",
      lineIndex: index,
    });
  }

  const hs = line.hsCode?.trim();
  if (!hs) {
    issues.push({ code: "0019", message: `Line ${index + 1}: HS Code is required.`, field: "hsCode", lineIndex: index });
  }

  const rateDesc = line.rateDesc?.trim() || (line.taxRate ? `${line.taxRate}%` : "");
  if (!rateDesc && line.saleType !== "Exempt Goods" && line.saleType !== "Goods at zero-rate") {
    issues.push({ code: "0046", message: `Line ${index + 1}: Tax rate is required.`, field: "rate", lineIndex: index });
  }

  const valueExTax = Math.max(0, line.amount - (line.discount || 0));
  const salesTax = line.amount * (line.taxRate / 100);
  const withheld = line.salesTaxWithheldAtSource || 0;
  if (withheld !== 0 && withheld !== salesTax) {
    issues.push({
      code: "0008",
      message: `Line ${index + 1}: ST withheld must be 0 or equal to sales tax.`,
      field: "salesTaxWithheldAtSource",
      lineIndex: index,
    });
  }

  const ratePct = line.taxRate;
  if (Math.abs(ratePct - 5) < 0.001 && valueExTax > 20000) {
    issues.push({
      code: "0079",
      message: `Line ${index + 1}: 5% rate not allowed when value exceeds PKR 20,000.`,
      field: "rate",
      lineIndex: index,
    });
  }

  if (line.saleType === "Potassium Chlorate") {
    const uom = (line as DocumentLine & { uomCode?: string }).uomCode || "";
    if (uom && !/^kg$/i.test(uom.trim())) {
      issues.push({
        code: "0097",
        message: `Line ${index + 1}: Potassium Chlorate requires UOM KG.`,
        field: "uoM",
        lineIndex: index,
      });
    }
  }

  if (
    line.saleType === "Goods at Reduced Rate" &&
    (line.extraTax || 0) > 0
  ) {
    issues.push({
      code: "0091",
      message: `Line ${index + 1}: Extra tax is not allowed for reduced-rate goods.`,
      field: "extraTax",
      lineIndex: index,
    });
  }

  if (
    line.saleType === "Goods at Reduced Rate" &&
    Math.abs(line.taxRate - 18) > 0.001 &&
    !line.sroScheduleNo?.trim()
  ) {
    issues.push({
      code: "0077",
      message: `Line ${index + 1}: SRO schedule is required when tax rate is not 18%.`,
      field: "sroScheduleNo",
      lineIndex: index,
    });
  }

  if (isSro297SaleType(line.saleType || "")) {
    if (!line.sroScheduleNo?.trim()) {
      issues.push({
        code: "0052",
        message: `Line ${index + 1}: SRO schedule number required for SRO 297 sale type.`,
        field: "sroScheduleNo",
        lineIndex: index,
      });
    }
    if (!line.sroItemSerialNo?.trim()) {
      issues.push({
        code: "0052",
        message: `Line ${index + 1}: SRO item serial number required.`,
        field: "sroItemSerialNo",
        lineIndex: index,
      });
    }
  }

  return issues;
}

export function validateDebitNote(
  doc: DocumentWithRelations,
  original?: DocumentWithRelations | null
): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  if (!doc.invoiceRefNo?.trim()) {
    issues.push({ code: "0029", message: "Debit note requires original FBR invoice number.", field: "invoiceRefNo" });
  }
  if (original) {
    if (doc.date < original.date) {
      issues.push({ code: "0034", message: "Debit note date cannot be before original invoice.", field: "date" });
    }
    if (doc.grandTotal > original.grandTotal) {
      issues.push({ code: "0037", message: "Debit note value cannot exceed original invoice.", field: "grandTotal" });
    }
  }
  return issues;
}

export function validateFbrPayload(payload: FbrInvoicePayload): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  const dateIssue = validateInvoiceDate(payload.invoiceDate);
  if (dateIssue) issues.push(dateIssue);

  const sellerNtnIssue = validateFbrRegNo(payload.sellerNTNCNIC, "Seller", "sellerNTNCNIC");
  if (sellerNtnIssue) issues.push(sellerNtnIssue);
  if (!payload.sellerBusinessName.trim()) {
    issues.push({ code: "0401", message: "Seller business name is required.", field: "sellerBusinessName" });
  }
  if (!payload.sellerProvince.trim()) {
    issues.push({ code: "0401", message: "Seller province is required.", field: "sellerProvince" });
  }
  if (!payload.sellerAddress.trim()) {
    issues.push({
      code: "0401",
      message: "Seller address is required for FBR. Update it under Settings → My Company.",
      field: "sellerAddress",
    });
  }
  if (!payload.buyerBusinessName.trim()) {
    issues.push({ code: "0002", message: "Buyer business name is required.", field: "buyerBusinessName" });
  }
  if (!payload.buyerProvince.trim()) {
    issues.push({ code: "0002", message: "Buyer province is required.", field: "buyerProvince" });
  }
  if (!payload.buyerAddress.trim()) {
    issues.push({ code: "0002", message: "Buyer address is required.", field: "buyerAddress" });
  }

  const buyerIssue = validateFbrRegNo(
    payload.buyerNTNCNIC,
    "Buyer",
    "buyerNTNCNIC",
    payload.buyerRegistrationType === "Registered"
  );
  if (buyerIssue) issues.push(buyerIssue);

  if (!payload.items.length) {
    issues.push({ code: "0019", message: "At least one invoice line is required." });
  }

  payload.items.forEach((item, index) => {
    if (!item.productDescription.trim()) {
      issues.push({
        code: "0019",
        message: `Line ${index + 1}: Item description is required.`,
        field: "productDescription",
        lineIndex: index,
      });
    }
    if (!item.hsCode.trim()) {
      issues.push({
        code: "0044",
        message: `Line ${index + 1}: HS Code is required.`,
        field: "hsCode",
        lineIndex: index,
      });
    }
    if (!item.uoM.trim()) {
      issues.push({
        code: "0046",
        message: `Line ${index + 1}: Unit of measure is required.`,
        field: "uoM",
        lineIndex: index,
      });
    }
  });

  if (payload.scenarioId?.trim()) {
    const expectedUom = scenarioFbrUomDescription(payload.scenarioId);
    payload.items.forEach((item, index) => {
      if (item.uoM.trim() !== expectedUom) {
        issues.push({
          code: "0099",
          message: `Line ${index + 1}: UoM must be "${expectedUom}" for scenario ${payload.scenarioId}.`,
          field: "uoM",
          lineIndex: index,
        });
      }
    });
  }

  return issues;
}

export function validateSandboxScenario(
  scenarioId: string | null | undefined,
  party: Party | null,
  sellerNtn?: string | null
): FbrValidationIssue[] {
  if (!scenarioId?.trim()) return [];
  const fixture = getScenarioFixture(scenarioId);
  if (!fixture) {
    return [{ code: "0205", message: "Provided scenario is not valid.", field: "scenarioId" }];
  }

  const actual =
    party?.registrationType === "Registered" || party?.registrationType === "Unregistered"
      ? party.registrationType
      : buyerRegistrationType(party);

  const seller = normalizeFbrRegNo(sellerNtn || "");
  const buyer = actual === "Registered" ? normalizeFbrRegNo(party?.ntn || party?.cnic || "") : "";
  if (seller && buyer && seller === buyer) {
    return [
      {
        code: "0058",
        message: "Buyer and Seller registration number cannot be the same.",
        field: "buyerNTNCNIC",
      },
    ];
  }

  return [];
}

export function validateScenarioLineItems(
  scenarioId: string | null | undefined,
  lines: DocumentLine[]
): FbrValidationIssue[] {
  if (!scenarioId?.trim()) return [];
  const fixture = getScenarioFixture(scenarioId);
  if (!fixture) return [];

  const issues: FbrValidationIssue[] = [];
  lines.forEach((line, index) => {
    if (documentLineMatchesScenario(line, scenarioId)) return;
    issues.push({
      code: "0204",
      message:
        `Line ${index + 1}: For ${scenarioId} use sale type "${fixture.saleType}"` +
        (normalizeFbrSaleType(line.saleType || "") !== normalizeFbrSaleType(fixture.saleType)
          ? ` (not "${line.saleType || ""}")`
          : "") +
        ".",
      field: "saleType",
      lineIndex: index,
    });
  });
  return issues;
}

export function validateFbrDocument(
  doc: DocumentWithRelations,
  party: Party | null,
  opts?: { company?: Company | null; originalDoc?: DocumentWithRelations | null; isDebitNote?: boolean }
): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  const dateIssue = validateInvoiceDate(doc.date);
  if (dateIssue) issues.push(dateIssue);

  issues.push(...validateSellerProfile(opts?.company ?? null));
  issues.push(...validateBuyerProfile(party));

  const buyerIssue = validateBuyerRegNo(
    party,
    party?.registrationType === "Registered" || party?.registrationType === "Unregistered"
      ? party.registrationType
      : undefined
  );
  if (buyerIssue) issues.push(buyerIssue);

  const lines =
    doc.scenarioId?.trim() && !isSaleInvoiceType(doc.type)
      ? doc.lines.map((line) => mergeSandboxFbrAlignment(line, doc.scenarioId))
      : doc.lines;

  issues.push(...validateSandboxScenario(doc.scenarioId, party, opts?.company?.ntn));
  if (!isSaleInvoiceType(doc.type)) issues.push(...validateScenarioLineItems(doc.scenarioId, lines));

  if (!lines.length) {
    issues.push({ code: "0019", message: "Add at least one line item before posting to FBR." });
  }

  lines.forEach((line, i) => {
    issues.push(...validateLineTaxRules(line, i));
  });

  if (opts?.isDebitNote) {
    issues.push(...validateDebitNote(doc, opts.originalDoc));
  }

  return issues;
}

export function formatValidationErrors(issues: FbrValidationIssue[]) {
  return issues.map((i) => i.message).join("; ");
}
