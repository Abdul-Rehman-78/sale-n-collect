import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { fillPrintedUrdu, type PrintedUrduFill } from "@/lib/invoice-print-urdu";
import { documentActionKey } from "@/lib/permissions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import { loadDocumentForPrint, loadDocumentPrintBundle, type DocumentPrintBundle } from "@/lib/document-detail-load";
import { cache } from "react";
import { db } from "@/lib/db";
import { meterCpu } from "@/lib/cpu-meter";
import { loadInvoicePrintSettingValues } from "@/lib/invoice-print-setting-values";
import { resolveCompanyForSession } from "@/lib/company-context";
import { resolveInvoiceFooter } from "@/lib/resolve-invoice-footer";
import { documentHref, documentInvoiceHtmlHref, documentInvoicePdfApiHref, usesInvoiceTemplateBundle } from "@/lib/document-routes";
import { UtilityBillPrintFrame } from "@/components/invoice-templates/utility-bill-print-frame";
import { nowIso } from "@/lib/format";
import { buildBuyerParty, buildDemoFbrIrn, buildPrintFileName, buildSellerParty } from "@/lib/document-print";
import { resolveInvoicePrintSettings } from "@/lib/resolve-invoice-print-settings";
import { buildDemoFbrQrPayload } from "@/lib/fbr";
import { DOCUMENT_META } from "@/lib/nav";
import { nextNumber } from "@/lib/posting";
import type { DocumentWithRelations } from "@/types/database";
import { DocumentPrintView } from "@/components/document-print-view";
import { StandardPrintPage } from "@/components/print/standard-print-page";
import type { PrintPreviewData } from "@/components/print/print-preview-page";
import {
  buildPrintPreviewData as sharedBuildPrintPreviewData,
  type PrintPreviewParty,
} from "@/lib/print-preview-data";
import { getRequestLocale } from "@/lib/i18n/server";
import "@/styles/invoice-print.css";

/** One narrow party read per request, shared by the tab title and the page body. */
const loadPartyForPrint = cache((partyId: string) =>
  db.party.findFirst({
    where: { id: partyId },
    select: "id,name,nameUr,ntn,strn,cnic,phone,address,registrationType,province,regionId",
  }),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}): Promise<Metadata> {
  const { type, id } = await params;
  const doc = await loadDocumentForPrint(type, id);
  if (!doc) return {};

  const bundle = await loadDocumentPrintBundle(type, id);
  const party = bundle ? bundle.party : doc.partyId ? await loadPartyForPrint(doc.partyId) : null;

  return {
    title: buildPrintFileName(doc.number || "Invoice", party?.name),
  };
}


/** Saved-document print data: the shared builder, with this document's back and PDF links. */
function buildPrintPreviewData(
  type: string,
  doc: DocumentWithRelations,
  party: PrintPreviewParty | null,
  locationName?: string
): PrintPreviewData {
  return sharedBuildPrintPreviewData(doc, party, {
    backHref: documentHref(type, doc),
    pdfHref: documentInvoicePdfApiHref(type, doc),
    locationName,
  });
}

export default function PrintDocumentPage(props: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ embed?: string }>;
}) {
  // The print route skips the ERP shell (see the layout), so this row is the whole page cost in CPU audits.
  return meterCpu("page:print-document", () => renderPrintDocumentPage(props));
}

/** Print settings and footer from the bundle's own rows: no further database calls. */
async function resolveFromBundle(bundle: DocumentPrintBundle, documentId: string) {
  const [printSettings, footer] = await Promise.all([
    resolveInvoicePrintSettings(documentId, null, bundle.settings, {
      templateId: bundle.printFormatId,
      row: bundle.printFormat,
    }),
    resolveInvoiceFooter(bundle.company, bundle.settings),
  ]);
  return {
    company: bundle.company,
    party: bundle.party,
    items: bundle.items,
    uoms: bundle.uoms,
    location: bundle.location,
    printSettings,
    footer,
    region: bundle.regionName ? { name: bundle.regionName } : null,
  };
}

/** Fallback when `load_document_print_bundle` is not installed: the separate reads, run in parallel. */
async function loadPrintDetailSeparately(doc: DocumentWithRelations) {
  const companyPromise = resolveCompanyForSession();
  const settingValuesPromise = loadInvoicePrintSettingValues();
  const partyPromise = doc.partyId ? loadPartyForPrint(doc.partyId) : Promise.resolve(null);
  const itemIds = [...new Set(doc.lines.map((l) => l.itemId).filter(Boolean))];
  const [company, party, items, uoms, location, printSettings, footer, region] = await Promise.all([
    companyPromise,
    partyPromise,
    itemIds.length
      ? db.item.findMany({ where: { id: { in: itemIds } }, select: "id,sku,uomId" })
      : Promise.resolve([]),
    db.uom.findMany({ select: "id,code" }),
    doc.locationId
      ? db.location.findFirst({ where: { id: doc.locationId }, select: "id,name" })
      : db.location.findFirst({ where: { isDefault: true }, select: "id,name" }),
    settingValuesPromise.then((values) => resolveInvoicePrintSettings(doc.id, null, values)),
    Promise.all([companyPromise, settingValuesPromise]).then(([c, values]) => resolveInvoiceFooter(c, values)),
    partyPromise.then((p) =>
      p?.regionId ? db.region.findFirst({ where: { id: p.regionId }, select: "id,name" }) : null,
    ),
  ]);
  return { company, party, items, uoms, location, printSettings, footer, region };
}

async function renderPrintDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ embed?: string }>;
}) {
  const { id, type } = await params;
  const { embed } = await searchParams;
  const embedded = embed === "1";
  const printLocale = await getRequestLocale();
  const printHtmlLang = printLocale === "ur-ar" ? "ur" : "en";
  // One database call returns the document and everything the print view needs. It is `undefined` only when
  // that function is missing, and the page then reads each piece separately below.
  const bundle = await loadDocumentPrintBundle(type, id);
  let doc = (await loadDocumentForPrint(type, id)) as DocumentWithRelations | null;
  if (!doc) notFound();

  let printUrduFill: PrintedUrduFill | null = null;
  if (printLocale === "ur-ar") {
    try {
      // The document and party are already loaded, so only the print permission is checked again.
      const { permissions } = await requireSessionPermissions();
      guardPermission(documentActionKey(doc.type, "print"), permissions);
      const urduParty = bundle ? bundle.party : doc.partyId ? await loadPartyForPrint(doc.partyId) : null;
      printUrduFill = await fillPrintedUrdu({
        tenantId: await requireTenantId("Document"),
        lines: doc.lines,
        party: urduParty,
      });
    } catch (err) {
      console.warn("[print] Urdu fill failed; rendering with English names:", err);
    }
  }

  if (!doc.number?.trim()) {
    const number = await nextNumber(doc.type);
    await db.document.update({
      where: { id: doc.id },
      data: { number, updatedAt: nowIso() },
    });
    doc = { ...doc, number };
  }

  // Invoices built from a template bundle (the electricity bill) print their own HTML page.
  if (!embedded && usesInvoiceTemplateBundle(doc)) {
    const utilityParty = bundle
      ? bundle.party
      : doc.partyId
        ? await db.party.findUnique({ where: { id: doc.partyId } })
        : null;
    return (
      <UtilityBillPrintFrame
        src={documentInvoiceHtmlHref(type, doc)}
        title={doc.number}
        data={buildPrintPreviewData(type, doc, utilityParty)}
      />
    );
  }

  const detail = bundle
    ? await resolveFromBundle(bundle, doc.id)
    : await loadPrintDetailSeparately(doc);
  const { company, party, items, uoms, location, printSettings, footer, region } = detail;
  const { logoUrl, logoPosition, logoSize, fbrAlign, printOptions, notesLabel } = printSettings;

  const uomMap = new Map(uoms.map((u) => [u.id, u.code]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  const itemUom = new Map(items.map((i) => [i.id, uomMap.get(i.uomId) || "PCS"]));

  const lines = doc.lines.map((l) => {
    const item = itemById.get(l.itemId);
    let description = l.description;
    let itemCode = l.itemCode || item?.sku || "";
    if (!l.itemCode && description.includes(" · ")) {
      const [code, ...rest] = description.split(" · ");
      itemCode = code.trim();
      description = rest.join(" · ").trim();
    }
    return {
      id: l.id,
      itemCode,
      description,
      descriptionUr:
        printUrduFill?.lineUrduById[l.id] ||
        l.descriptionUr?.trim() ||
        undefined,
      hsCode: l.hsCode,
      qty: l.qty,
      rate: l.rate,
      taxRate: l.taxRate,
      amount: l.amount,
      unitCode: (l.uomCode || itemUom.get(l.itemId) || "pcs").toUpperCase(),
    };
  });

  const seller = company ? buildSellerParty(company) : null;
  const buyerBase = buildBuyerParty(party, region?.name || "");
  const buyer =
    buyerBase && printUrduFill?.buyerDisplayUrdu
      ? { ...buyerBase, nameUr: printUrduFill.buyerDisplayUrdu }
      : buyerBase;
  const printFileName = buildPrintFileName(doc.number, buyer?.name || party?.name);

  const meta = DOCUMENT_META[doc.type];
  let fbrDemo = false;
  let fbrIrn = doc.fbrIrn;
  let fbrQrPayload = doc.fbrQrPayload;
  let fbrStatus = doc.fbrStatus;

  if (meta?.fiscalize) {
    const needsDemo = doc.fbrStatus !== "fiscalized" || !fbrIrn || !fbrQrPayload;
    if (needsDemo) {
      fbrDemo = true;
      fbrIrn = fbrIrn || buildDemoFbrIrn(doc.number, doc.date);
      fbrQrPayload =
        fbrQrPayload ||
        (await buildDemoFbrQrPayload(
          { number: doc.number, date: doc.date, grandTotal: doc.grandTotal, fbrIrn },
          company?.ntn
        ));
      fbrStatus = "fiscalized";
    }
  }

  const printView = (
    <DocumentPrintView
      doc={{
        type: doc.type,
        number: doc.number,
        date: doc.date,
        createdAt: doc.createdAt,
        subtotal: doc.subtotal,
        taxAmount: doc.taxAmount,
        discount: doc.discount,
        grandTotal: doc.grandTotal,
        fbrIrn,
        fbrInvoiceNumber: doc.fbrInvoiceNumber,
        fbrQrPayload,
        fbrStatus,
        notes: doc.notes,
        poNo: doc.poNo,
        deliveryChallanNo: doc.deliveryChallanNo,
      }}
      company={company ? { ...company, logoUrl } : null}
      footer={footer}
      seller={seller}
      buyer={buyer}
      locationName={location?.name || "—"}
      lines={lines}
      fbrDemo={fbrDemo}
      logoPosition={logoPosition}
      logoSize={logoSize}
      fbrAlign={fbrAlign}
      notesLabel={notesLabel}
      printOptions={printOptions}
      printLocale={printLocale}
    />
  );

  if (embedded) {
    return (
      <div
        data-print-embed
        dir="ltr"
        lang={printHtmlLang}
        className="bg-white text-black"
        style={{ width: 820, maxWidth: "100%", margin: "0 auto" }}
      >
        {printView}
      </div>
    );
  }

  return (
    <div dir="ltr" lang={printHtmlLang}>
      <Suspense fallback={null}>
        <StandardPrintPage data={buildPrintPreviewData(type, doc, party, location?.name)} fileName={printFileName}>
          {printView}
        </StandardPrintPage>
      </Suspense>
    </div>
  );
}
