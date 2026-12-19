import "server-only";

import { db } from "@/lib/db";
import { resolveEffectiveTemplate } from "@/lib/templates/service";
import {
  isMeterBillTemplateId,
  UTILITY_BILL_TEMPLATE_ID,
  isBackupBillTemplateId,
  isBillTemplateId,
  parseBillConfigSnapshot,
  utilityBillConfigFrom,
  type UtilityBillConfig,
} from "@/lib/invoice-templates/utility-bill/config";
import { pendingBillHistoryRows, type PendingBillHistoryRow } from "@/lib/invoice-templates/utility-bill/pending-history";
import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";
import { buildUtilityBillRenderData, renderUtilityBillHtml } from "@/lib/invoice-templates/utility-bill/render";
import { fbrInvoiceQrDataUrl, pngDimensions } from "@/lib/invoice-templates/utility-bill/qr";
import type { InvoiceInputValues } from "@/lib/invoice-templates/fields";
import type { DocumentWithRelations, Party } from "@/types/database";

/** Company config for a bill template: its effective definition, with defaults for gaps. */
export async function loadUtilityBillConfig(
  tenantId: string,
  templateId: string = UTILITY_BILL_TEMPLATE_ID,
): Promise<UtilityBillConfig> {
  const resolved = await resolveEffectiveTemplate(tenantId, templateId).catch(() => null);
  return utilityBillConfigFrom(resolved?.effectiveDefinition ?? null, templateId);
}

/**
 * Meter data from the customer's latest issued electricity bill: meter number and type, and the
 * last current reading as the next bill's previous reading. Drafts and cancelled bills never count,
 * so a customer's first bill starts with no previous reading. With no issued bill, the meter No. / Type saved on
 * the client is used as the meter number, as one value. The bill's category still comes from the client's tariff category.
 * Null when neither exists.
 */
export async function loadPartyMeterSnapshot(
  partyId: string,
  excludeDocumentId?: string,
): Promise<UtilityBillPartyData["meter"] | null> {
  const bills = await db.document.findMany({
    where: { partyId, invoiceTemplateId: UTILITY_BILL_TEMPLATE_ID },
  });
  const ordered = [...bills]
    .filter((bill) => bill.id !== excludeDocumentId && !bill.cancelled && bill.status !== "draft")
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  for (const bill of ordered) {
    const [reading] = await db.documentMeterReading.findMany({ where: { documentId: bill.id }, take: 1 });
    if (reading) {
      return {
        number: reading.meterNo,
        type: reading.meterType,
        previousReading: reading.currentReading,
      };
    }
  }
  const party = await db.party.findFirst({ where: { id: partyId } });
  const savedMeterNo = party?.meterNo?.trim() ?? "";
  return savedMeterNo ? { number: savedMeterNo, type: "", previousReading: null } : null;
}

/**
 * Billing months (YYYY-MM) this customer already has a live bill for on this template. Drafts and
 * posted bills count; cancelled ones do not, so a cancelled month can be billed again.
 */
export async function loadTakenBillingPeriods(
  partyId: string,
  templateId: string,
  excludeDocumentId?: string,
): Promise<string[]> {
  if (!partyId) return [];
  const bills = await db.document.findMany({ where: { partyId, invoiceTemplateId: templateId } });
  const taken = new Set<string>();
  for (const bill of bills) {
    if (bill.cancelled || bill.id === excludeDocumentId) continue;
    const period = (bill.billingPeriod ?? "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(period)) taken.add(period);
  }
  return [...taken].sort();
}

/**
 * Earlier bills this customer still owes on a bill template, newest first, for the history table.
 * A bill counts while its receivable (the collection record made when the bill posted) has an
 * unpaid balance. The bill being shown is left out. Only the backup generation bill has the table.
 */
export async function loadPartyPendingBillHistory(
  partyId: string,
  templateId: string,
  excludeDocumentId?: string,
): Promise<PendingBillHistoryRow[]> {
  if (!partyId || !isBackupBillTemplateId(templateId)) return [];
  const bills = (await db.document.findMany({ where: { partyId, invoiceTemplateId: templateId } })).filter(
    (bill) => !bill.cancelled && bill.id !== excludeDocumentId,
  );
  if (bills.length === 0) return [];

  const billIds = bills.map((bill) => bill.id);
  const receivables = [];
  const readings = [];
  for (let index = 0; index < billIds.length; index += 100) {
    const chunk = billIds.slice(index, index + 100);
    receivables.push(...(await db.receivable.findMany({ where: { sourceDocumentId: { in: chunk }, deletedAt: null } })));
    readings.push(...(await db.documentMeterReading.findMany({ where: { documentId: { in: chunk } } })));
  }

  const billById = new Map(bills.map((bill) => [bill.id, bill]));
  const readingByBill = new Map(readings.map((reading) => [reading.documentId, reading]));
  const candidates = [];
  for (const receivable of receivables) {
    if (!receivable.sourceDocumentId || receivable.status === "paid" || receivable.status === "written_off") continue;
    const bill = billById.get(receivable.sourceDocumentId);
    if (!bill) continue;
    candidates.push({
      billingPeriod: bill.billingPeriod || bill.date || "",
      outstanding: Number(receivable.amountTotal) - Number(receivable.amountPaid),
      consumedUnits: Number(readingByBill.get(bill.id)?.consumedUnits ?? 0),
    });
  }
  return pendingBillHistoryRows(candidates);
}

/** Customer data the bill reads, from the party record, its meter snapshot and its pending history. */
export function utilityBillPartyData(
  party: Party | null,
  meter: UtilityBillPartyData["meter"] | null,
  history: PendingBillHistoryRow[] = [],
): UtilityBillPartyData | null {
  if (!party) return null;
  return {
    history,
    name: party.name,
    cnic: party.cnic ?? "",
    ntn: party.ntn ?? "",
    address: party.address ?? "",
    houseNo: party.houseNo ?? "",
    monthlyRent:
      party.monthlyRent !== null && party.monthlyRent !== undefined && Number.isFinite(Number(party.monthlyRent))
        ? Number(party.monthlyRent)
        : null,
    tariffCategory: party.tariffCategory ?? "",
    registrationType: party.registrationType,
    meter: meter ?? { number: "", type: "", previousReading: null },
  };
}

/** Input values that reproduce a saved bill: the stored header, line and meter values. */
export function utilityBillValuesFromDocument(
  doc: DocumentWithRelations,
  reading: { meterNo: string; meterType: string; previousReading: number; currentReading: number; consumedUnits?: number } | null,
): InvoiceInputValues {
  const line = doc.lines[0];
  return {
    "doc.date": doc.date,
    "doc.dueDate": doc.dueDate ?? "",
    "doc.billingPeriod": doc.billingPeriod ?? "",
    "doc.readingDate": doc.readingDate ?? "",
    "meter.number": reading?.meterNo ?? "",
    "meter.type": reading?.meterType ?? "",
    "meter.previousReading": reading?.previousReading ?? "",
    "meter.currentReading": reading?.currentReading ?? "",
    "meter.consumedUnits": reading?.consumedUnits ?? "",
    "lines.description": line?.description ?? "",
    "lines.hsCode": line?.hsCode ?? "",
    "lines.uom": line?.uomCode ?? "",
    "lines.qty": line?.qty ?? "",
    "lines.rate": line?.rate ?? "",
    "lines.taxRate": line?.taxRate ?? "",
    "lines.valueExSt": line?.amount ?? "",
    "totals.incomeTax": doc.incomeTaxAmount ?? 0,
    "totals.extraTax": doc.extraTaxAmount ?? 0,
    // Further tax is stored on the charge line; without it the print would drop what was billed.
    ...(line?.furtherTax != null ? { "totals.furtherTax": line.furtherTax } : {}),
    "totals.arrears": doc.arrearsAmount ?? 0,
    "totals.adjustment": doc.adjustmentAmount ?? 0,
    "totals.lateSurcharge": doc.lateSurchargeAmount ?? 0,
    // The backup bill's administrative fee is stored in the late surcharge column.
    "totals.adminFee": doc.lateSurchargeAmount ?? 0,
    "outlet.number": doc.outletNo ?? "",
    "advance.bf": doc.advanceBroughtForward ?? 0,
    "advance.cf": doc.advanceCarriedForward ?? 0,
    "advance.unitsBf": doc.unitsBroughtForward ?? 0,
  };
}

/**
 * Sets each bill document's `totalPayable` in memory to the total its printed copy shows ("Payable within due
 * date"), using the same calculation as the print (saved settings, party's pending history, meter reading).
 * Lists, the dashboard, Insights and sends then read the printed figure. Nothing is written to the database.
 * Non-bill documents are left as they are.
 */
export async function applyPrintedBillTotals(
  docs: Array<{ id: string; invoiceTemplateId?: string | null; totalPayable?: number | null }>,
): Promise<void> {
  const billDocs = docs.filter((doc) => isBillTemplateId(doc.invoiceTemplateId ?? null));
  if (!billDocs.length) return;
  const ids = [...new Set(billDocs.map((doc) => doc.id))];
  const full = (await db.document.findMany({
    where: { id: { in: ids } },
    include: { lines: true },
  })) as DocumentWithRelations[];
  const partyIds = [...new Set(full.map((doc) => doc.partyId).filter((id): id is string => Boolean(id)))];
  const parties = partyIds.length ? await db.party.findMany({ where: { id: { in: partyIds } } }) : [];
  const partyById = new Map(parties.map((party) => [party.id, party]));
  const readings = await db.documentMeterReading.findMany({ where: { documentId: { in: ids } } });
  const readingByDoc = new Map<string, (typeof readings)[number]>();
  for (const reading of readings) {
    if (!readingByDoc.has(reading.documentId)) readingByDoc.set(reading.documentId, reading);
  }
  const configByTemplate = new Map<string, UtilityBillConfig>();
  const printed = new Map<string, number>();
  for (const doc of full) {
    const templateId = doc.invoiceTemplateId as string;
    let config = parseBillConfigSnapshot(doc.billConfigSnapshot, templateId);
    if (!config) {
      if (!configByTemplate.has(templateId)) {
        configByTemplate.set(templateId, await loadUtilityBillConfig(doc.tenantId, templateId));
      }
      config = configByTemplate.get(templateId)!;
    }
    const party = doc.partyId ? (partyById.get(doc.partyId) ?? null) : null;
    const history = await loadPartyPendingBillHistory(doc.partyId ?? "", templateId, doc.id);
    const resolution = resolveUtilityBill({
      templateId,
      values: utilityBillValuesFromDocument(doc, readingByDoc.get(doc.id) ?? null),
      openedKeys: new Set<string>(),
      creationDate: (doc.createdAt ?? "").slice(0, 10),
      party: utilityBillPartyData(party, null, history),
      config,
    });
    printed.set(doc.id, resolution.calc.totalPayable);
  }
  for (const doc of billDocs) {
    const value = printed.get(doc.id);
    if (value !== undefined) doc.totalPayable = value;
  }
}

export type UtilityBillHtmlResult =
  | { ok: true; html: string }
  | { ok: false; status: number; message: string };

/**
 * HTML of a saved electricity bill. Rejects bills the printed copy would get wrong: a fiscalized
 * bill without its FBR number, a posted bill with missing required fields, or a QR that is not
 * the 660 px PNG the template is sized for.
 */
export async function renderUtilityBillForDocument(
  doc: DocumentWithRelations,
  company: { name: string; ntn: string; strn: string; address: string; province: string } | null,
): Promise<UtilityBillHtmlResult> {
  if (!isBillTemplateId(doc.invoiceTemplateId)) {
    return { ok: false, status: 404, message: "This document does not use a bill template." };
  }
  const templateId = doc.invoiceTemplateId as string;
  if (doc.fbrStatus === "fiscalized" && !doc.fbrInvoiceNumber?.trim()) {
    return { ok: false, status: 422, message: "The FBR invoice number is missing, so the bill cannot be printed." };
  }

  // An issued bill prints the settings frozen when it was posted; a draft uses the current ones.
  const config =
    parseBillConfigSnapshot(doc.billConfigSnapshot, templateId) ?? (await loadUtilityBillConfig(doc.tenantId, templateId));
  const party = doc.partyId ? await db.party.findFirst({ where: { id: doc.partyId } }) : null;
  const [reading] = await db.documentMeterReading.findMany({ where: { documentId: doc.id }, take: 1 });
  const creationDate = (doc.createdAt ?? "").slice(0, 10);
  const history = await loadPartyPendingBillHistory(doc.partyId ?? "", templateId, doc.id);

  const resolution = resolveUtilityBill({
    templateId,
    values: utilityBillValuesFromDocument(doc, reading ?? null),
    openedKeys: new Set<string>(),
    creationDate,
    party: utilityBillPartyData(party, null, history),
    config,
  });

  if (doc.status !== "draft" && resolution.missing.length) {
    return { ok: false, status: 422, message: `The bill is incomplete: ${resolution.missing.join(", ")}.` };
  }

  let fbrQrDataUrl = "";
  if (doc.fbrInvoiceNumber?.trim()) {
    fbrQrDataUrl = await fbrInvoiceQrDataUrl(doc.fbrInvoiceNumber);
    const dims = pngDimensions(fbrQrDataUrl);
    if (!dims || dims.width !== 660 || dims.height !== 660) {
      return { ok: false, status: 500, message: "The FBR QR code could not be generated at the required size." };
    }
  }

  const html = renderUtilityBillHtml(
    buildUtilityBillRenderData({
      templateId,
      number: doc.number,
      fbrInvoiceNumber: doc.fbrInvoiceNumber ?? "",
      fbrQrDataUrl,
      seller: {
        name: company?.name ?? "",
        ntn: company?.ntn ?? "",
        strn: company?.strn ?? "",
        address: company?.address ?? "",
        province: company?.province ?? "",
      },
      buyer: {
        name: party?.name ?? "",
        cnicOrNtn: party?.cnic || party?.ntn || "",
        address: party?.address ?? "",
        tenantName: party?.contactName ?? "",
        houseNo: party?.houseNo ?? "",
        tariffCategory: party?.tariffCategory ?? "",
      },
      resolution,
      config,
    }),
    templateId,
  );
  return { ok: true, html };
}


/**
 * HTML of an unsaved bill, for the editor's print preview. Uses the same resolution as save, so
 * the preview shows the numbers a save would store. No QR (nothing is issued yet).
 */
export async function renderUtilityBillDraftHtml(args: {
  /** Bill template being edited. Defaults to the electricity bill. */
  templateId?: string;
  tenantId: string;
  number: string;
  partyId: string | undefined;
  values: InvoiceInputValues;
  openedKeys: readonly string[];
  date: string;
  /** The saved bill being edited, so its own receivable is not listed as history. */
  documentId?: string;
  company: { name: string; ntn: string; strn: string; address: string; province: string } | null;
}): Promise<string> {
  const templateId = args.templateId ?? UTILITY_BILL_TEMPLATE_ID;
  const config = await loadUtilityBillConfig(args.tenantId, templateId);
  const partyRow = args.partyId?.trim() ? await db.party.findFirst({ where: { id: args.partyId } }) : null;
  // The meter snapshot only feeds the electricity bill; the rental bill has no meter.
  const meter = partyRow && isMeterBillTemplateId(templateId) ? await loadPartyMeterSnapshot(partyRow.id) : null;
  const history = partyRow ? await loadPartyPendingBillHistory(partyRow.id, templateId, args.documentId) : [];
  const resolution = resolveUtilityBill({
    templateId,
    values: { ...args.values, "doc.date": args.date || undefined },
    openedKeys: new Set(args.openedKeys),
    creationDate: new Date().toISOString().slice(0, 10),
    party: utilityBillPartyData(partyRow, meter, history),
    config,
  });
  return renderUtilityBillHtml(
    buildUtilityBillRenderData({
      templateId,
      number: args.number || "Draft",
      fbrInvoiceNumber: "",
      fbrQrDataUrl: "",
      seller: {
        name: args.company?.name ?? "",
        ntn: args.company?.ntn ?? "",
        strn: args.company?.strn ?? "",
        address: args.company?.address ?? "",
        province: args.company?.province ?? "",
      },
      buyer: {
        name: partyRow?.name ?? "",
        cnicOrNtn: partyRow?.cnic || partyRow?.ntn || "",
        address: partyRow?.address ?? "",
        tenantName: partyRow?.contactName ?? "",
        houseNo: partyRow?.houseNo ?? "",
        tariffCategory: partyRow?.tariffCategory ?? "",
      },
      resolution,
      config,
    }),
    templateId,
  );
}
