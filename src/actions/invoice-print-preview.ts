"use server";
import { isBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { renderUtilityBillDraftHtml } from "@/lib/invoice-templates/utility-bill/server";

import type { ComponentProps } from "react";
import type { SaveDocumentInput } from "@/actions/documents";
import type { PrintPreviewData } from "@/components/print/print-preview-page";
import { buildPrintPreviewData } from "@/lib/print-preview-data";
import { ensurePrintedLineUrdu } from "@/actions/invoice-urdu";
import { DocumentPrintView } from "@/components/document-print-view";
import { db } from "@/lib/db";
import { resolveCompanyForSession } from "@/lib/company-context";
import { resolveInvoiceFooter } from "@/lib/resolve-invoice-footer";
import {
  buildBuyerParty,
  buildDemoFbrIrn,
  buildPrintFileName,
  buildSellerParty,
} from "@/lib/document-print";
import { buildDemoFbrQrPayload } from "@/lib/fbr";
import { DOCUMENT_META } from "@/lib/nav";
import { lineTotals } from "@/lib/posting";
import { requireTenantId } from "@/lib/tenant-scope";
import { resolveInvoicePrintSettings } from "@/lib/resolve-invoice-print-settings";
import { normalizeInvoiceLine } from "@/lib/sale-invoice-input";
import { documentActionKey } from "@/lib/permissions/document-actions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { isSaleInvoiceType } from "@/lib/sale-invoice-workflow";
import { getRequestLocale } from "@/lib/i18n/server";
import { blankUrdu } from "@/lib/document-line-urdu";
import { resolveDisplayUrdu } from "@/lib/llm/resolve-display-urdu";

/** `printData` drives the same header and side cards as the saved print page (see `PrintPreviewPage`). */
export type SaleInvoicePrintPreview = ComponentProps<typeof DocumentPrintView> & { printData: PrintPreviewData };

const SALE_PREVIEW_DOCUMENT_TYPES = new Set(["sale_order", "delivery_challan"]);

/** Print preview of an electricity bill: its rendered HTML page (the bill has its own layout). */
export type UtilityBillPrintPreview = {
  fileName: string;
  templateHtml: string;
  doc: { number: string };
  printData: PrintPreviewData;
};

/** Preview state the editors hold: the React print layout, or a bill's rendered HTML. */
export type SaleInvoicePreviewState = (SaleInvoicePrintPreview & { fileName: string }) | UtilityBillPrintPreview;

export async function buildSaleInvoicePrintPreview(
  form: SaveDocumentInput,
): Promise<SaleInvoicePreviewState> {
  // Sale invoices plus the non-fiscal sales documents that have a print layout (quotations use their own table layout).
  if (!isSaleInvoiceType(form.type) && !SALE_PREVIEW_DOCUMENT_TYPES.has(form.type)) {
    throw new Error("Print preview is not available for this document.");
  }

  const { permissions } = await requireSessionPermissions();
  guardPermission(documentActionKey(form.type, "print"), permissions);

  const tenantId = await requireTenantId("Document");
  const location = form.locationId
    ? await db.location.findFirst({ where: { id: form.locationId, tenantId } })
    : await db.location.findFirst({ where: { tenantId, isDefault: true } });
  if (form.type === "sale_invoice" && isBillTemplateId(form.invoiceTemplateId)) {
    const billCompany = await resolveCompanyForSession().catch(() => null);
    const party = form.partyId?.trim() ? await db.party.findFirst({ where: { id: form.partyId, tenantId } }) : null;
    const templateHtml = await renderUtilityBillDraftHtml({
      templateId: form.invoiceTemplateId ?? undefined,
      tenantId,
      number: form.number ?? "",
      partyId: form.partyId,
      values: form.templateInputs ?? {},
      openedKeys: form.openedTemplateInputs ?? [],
      date: form.date || "",
      documentId: form.id || undefined,
      company: billCompany
        ? { name: billCompany.name, ntn: billCompany.ntn, strn: billCompany.strn, address: billCompany.address, province: billCompany.province }
        : null,
    });
    // The bill's total is worked out by the template when saved, so the draft shows no total card.
    return {
      fileName: buildPrintFileName(form.number || "Draft", party?.name),
      templateHtml,
      doc: { number: form.number || "" },
      printData: buildPrintPreviewData(
        {
          type: form.type,
          number: form.number || "Draft",
          date: form.date || new Date().toISOString().slice(0, 10),
          status: "draft",
        },
        party,
        { locationName: location?.name },
      ),
    };
  }
  const printLocale = await getRequestLocale();
  const taxOn = form.taxOn !== false;
  const meta = DOCUMENT_META[form.type];

  const party = form.partyId
    ? await db.party.findFirst({
        where: { id: form.partyId, tenantId, kind: "customer" },
      })
    : null;

  const company = await resolveCompanyForSession();
  const footer = await resolveInvoiceFooter(company);
  const printSettings = await resolveInvoicePrintSettings(null, form.printFormatId?.trim() || null);

  let printUrduFill: Awaited<ReturnType<typeof ensurePrintedLineUrdu>> | null = null;
  let persistedLineUrdu: string[] | null = null;
  if (printLocale === "ur-ar" && form.id?.trim()) {
    printUrduFill = await ensurePrintedLineUrdu(form.id.trim());
    const persisted = (await db.document.findUnique({
      where: { id: form.id.trim() },
      include: { lines: true },
    })) as import("@/types/database").DocumentWithRelations | null;
    persistedLineUrdu =
      persisted?.tenantId === tenantId
        ? persisted.lines.map((line) => blankUrdu(line.descriptionUr))
        : null;
  }

  const lines = await Promise.all(
    form.lines.map(async (raw, index) => {
    const line = normalizeInvoiceLine(raw, taxOn);
    let description = line.description;
    let itemCode = line.itemCode || "";
    if (!line.itemCode && description.includes(" · ")) {
      const [code, ...rest] = description.split(" · ");
      itemCode = code.trim();
      description = rest.join(" · ").trim();
    }
    let descriptionUr =
      typeof raw === "object" && raw && "descriptionUr" in raw
        ? String((raw as { descriptionUr?: string }).descriptionUr ?? "").trim() || undefined
        : undefined;
    if (printLocale === "ur-ar") {
      const fromDb = persistedLineUrdu?.[index]?.trim();
      if (fromDb) descriptionUr = fromDb;
      else if (!descriptionUr && description) {
        const resolved = await resolveDisplayUrdu(tenantId, description, "item");
        if (resolved.text) descriptionUr = resolved.text;
      }
    }
    return {
      id: String(index),
      itemCode,
      showItemNumber: Boolean(line.showItemNumber),
      description,
      descriptionUr,
      hsCode: line.hsCode,
      qty: line.qty,
      rate: line.rate,
      taxRate: line.taxRate,
      amount: line.qty * line.rate,
      unitCode: (line.uomCode || "pcs").toUpperCase(),
      saleType: line.saleType,
      discount: line.discount ?? 0,
      furtherTax: line.furtherTax ?? 0,
      extraTax: line.extraTax ?? 0,
      fedPayable: line.fedPayable ?? 0,
      salesTaxWithheldAtSource: line.salesTaxWithheldAtSource ?? 0,
    };
    }),
  );

  const discount = form.discount ?? 0;
  const totals = lineTotals(lines, taxOn, discount);
  const grandTotal = totals.grandTotal;
  const previewNumber = "Draft preview";
  const date = form.date || new Date().toISOString().slice(0, 10);
  const createdAt = new Date().toISOString();

  const seller = company ? buildSellerParty(company) : null;
  const region = party?.regionId ? await db.region.findUnique({ where: { id: party.regionId } }) : null;
  let buyer = buildBuyerParty(party, region?.name || "");
  if (printLocale === "ur-ar" && buyer && party) {
    if (printUrduFill?.buyerDisplayUrdu) {
      buyer = { ...buyer, nameUr: printUrduFill.buyerDisplayUrdu };
    } else if (!blankUrdu(party.nameUr) && party.name?.trim()) {
      const resolved = await resolveDisplayUrdu(tenantId, party.name, "party");
      if (resolved.text) buyer = { ...buyer, nameUr: resolved.text };
    }
  }

  let fbrDemo = false;
  let fbrIrn: string | null = null;
  let fbrQrPayload: string | null = null;
  let fbrStatus = "draft";

  if (meta?.fiscalize) {
    fbrDemo = true;
    fbrIrn = buildDemoFbrIrn(previewNumber, date);
    fbrQrPayload = await buildDemoFbrQrPayload(
      { number: previewNumber, date, grandTotal, fbrIrn },
      company?.ntn,
    );
    fbrStatus = "fiscalized";
  }

  const fileName = buildPrintFileName(previewNumber, buyer?.name || party?.name);

  return {
    fileName,
    doc: {
      type: form.type,
      number: previewNumber,
      date,
      createdAt,
      subtotal: totals.subtotal,
      taxAmount: totals.taxAmount,
      discount,
      grandTotal,
      fbrIrn,
      fbrInvoiceNumber: null,
      fbrQrPayload,
      fbrStatus,
      notes: form.notes || "",
      poNo: form.poNo || "",
      deliveryChallanNo: form.deliveryChallanNo || "",
    },
    company: company ? { ...company, logoUrl: printSettings.logoUrl } : null,
    footer,
    seller,
    buyer,
    locationName: location?.name || "—",
    lines,
    fbrDemo,
    logoPosition: printSettings.logoPosition,
    logoSize: printSettings.logoSize,
    fbrAlign: printSettings.fbrAlign,
    notesLabel: printSettings.notesLabel,
    printOptions: printSettings.printOptions,
    printLocale,
    printData: buildPrintPreviewData(
      { type: form.type, number: previewNumber, date, status: "draft", grandTotal },
      party,
      { locationName: location?.name },
    ),
  };
}
