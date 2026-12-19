import { escapeHtml } from "@/lib/document-email/escape";
import {
  buildPrintTotals,
  FBR_DIGITAL_INVOICING_LOGO,
  FBR_QR_PRINT_PX,
  linePrintMetrics,
  type PrintParty,
} from "@/lib/document-print";
import { amountInWordsForDocument, documentCopy } from "@/lib/document-locale-copy";
import { shortUomLabel } from "@/lib/documents";
import { fmtDecimal, formatPrintDate } from "@/lib/format";
import {
  DEFAULT_LOGO_SIZE,
  DEFAULT_NOTES_LABEL,
  DEFAULT_PRINT_FORMAT_OPTIONS,
  type FbrBlockAlign,
  type InvoiceFooter,
  type LogoPosition,
  type PrintFormatOptions,
} from "@/lib/print-format-editor";
import { buildDemoInvoicePreview } from "@/lib/print-format-demo";
import type { Company } from "@/types/database";

export type FbrInvoiceHtmlPreviewInput = {
  company?: Company | null;
  landline?: string;
  documentNumber?: string;
  partyName?: string;
  headingOverride?: string;
  logoUrl?: string | null;
  logoPosition?: LogoPosition;
  logoSize?: number;
  fbrAlign?: FbrBlockAlign;
  notesLabel?: string;
  printOptions?: PrintFormatOptions;
  footer?: InvoiceFooter | null;
};

function renderPartyTable(
  title: string,
  party: PrintParty | null,
  options: PrintFormatOptions,
  copy: ReturnType<typeof documentCopy>,
  isBuyer: boolean,
): string {
  const ntnRow = `<tr><td class="w-36 font-semibold">${escapeHtml(copy.ntnCnic)}</td><td colspan="3">${escapeHtml(party?.ntn || "—")}</td></tr>`;
  const strnRow =
    !isBuyer && party?.strn
      ? `<tr><td class="w-36 font-semibold">${escapeHtml(copy.strn)}</td><td colspan="3">${escapeHtml(party.strn)}</td></tr>`
      : "";
  const bizRow = `<tr><td class="w-36 font-semibold">${escapeHtml(copy.businessName)}</td><td colspan="3">${escapeHtml(party?.name || "—")}</td></tr>`;
  const provRow = `<tr><td class="w-36 font-semibold">${escapeHtml(copy.province)}</td><td colspan="3">${escapeHtml(party?.province || "—")}</td></tr>`;
  const showAddr = isBuyer ? options.showBuyerAddress : options.showSellerAddress;
  const addrRow = showAddr
    ? `<tr><td class="w-36 font-semibold">${escapeHtml(copy.address)}</td><td colspan="3">${escapeHtml(party?.address || "—")}</td></tr>`
    : "";

  return `<table class="inv-grid">
    <tbody>
      <tr>
        <th colspan="3" style="padding:4px 6px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">
          ${escapeHtml(title)}
        </th>
      </tr>
      ${ntnRow}
      ${strnRow}
      ${bizRow}
      ${provRow}
      ${addrRow}
    </tbody>
  </table>`;
}

/**
 * Builds the exact production FBR Tax Invoice print HTML (matching DocumentPrintView + invoice-print.css)
 * for accurate rendering in Superadmin Template Management and Organization Template Previews.
 */
export async function renderFbrTaxInvoicePreviewHtml(
  input: FbrInvoiceHtmlPreviewInput = {},
): Promise<string> {
  const demo = await buildDemoInvoicePreview(input.company ?? null);
  const copy = documentCopy("en");
  const printOptions = input.printOptions ?? DEFAULT_PRINT_FORMAT_OPTIONS;
  const logoPosition = input.logoPosition ?? "left";
  const logoSize = input.logoSize ?? DEFAULT_LOGO_SIZE;
  const fbrAlign = input.fbrAlign ?? "right";
  const notesLabel = (input.notesLabel ?? DEFAULT_NOTES_LABEL).trim() || "Notes:";

  const seller: PrintParty = demo.seller;
  const buyer: PrintParty = demo.buyer
    ? {
        ...demo.buyer,
        name: input.partyName?.trim() || demo.buyer.name,
      }
    : {
        name: input.partyName?.trim() || "Karachi Retail Mart (Pvt.) Ltd.",
        ntn: "7812345-1",
        strn: "3277876987654",
        phone: "021-35880011",
        address: "Plot 22, Clifton Block 5, Karachi",
        province: "Sindh",
        registrationType: "Registered",
      };

  const docNumber = input.documentNumber?.trim() || demo.doc.number;
  const headingTitle = input.headingOverride?.trim() || copy.heading("sale_invoice").title;
  const docNoLabel = copy.heading("sale_invoice").docNo;

  const companyInfo = input.company
    ? {
        name: input.company.name,
        ntn: input.company.ntn,
        strn: input.company.strn,
        address: input.company.address,
        phone: input.company.phone,
        email: input.company.email || "",
        landline: input.landline || "",
        logoUrl: input.logoUrl ?? null,
      }
    : {
        name: seller.name,
        ntn: seller.ntn,
        strn: seller.strn,
        address: seller.address,
        phone: seller.phone,
        email: "accounts@noortraders.pk",
        landline: "",
        logoUrl: input.logoUrl ?? null,
      };

  const totals = buildPrintTotals(demo.lines, demo.doc.discount);
  const amountWords = amountInWordsForDocument(totals.grandTotal, "en");
  const showLineSalesTax = printOptions.showLineSalesTax;
  const showLineFurtherTax = printOptions.showLineFurtherTax;

  const logoHtml = companyInfo.logoUrl
    ? `<div style="flex-shrink:0;">
        <img src="${escapeHtml(companyInfo.logoUrl)}" alt="${escapeHtml(companyInfo.name)} logo" style="height:${logoSize}px;max-width:${Math.round(logoSize * 2.5)}px;width:auto;object-fit:contain;" class="inv-company-logo" />
      </div>`
    : "";

  const companyDetailsAlignStyle =
    fbrAlign === "left"
      ? "justify-content:flex-end;text-align:right;"
      : fbrAlign === "center"
        ? "justify-content:center;text-align:center;"
        : "justify-content:flex-start;text-align:left;";

  const companyFlexDir =
    logoPosition === "right" && companyInfo.logoUrl ? "flex-direction:row-reverse;" : "flex-direction:row;";

  const companyBlockHtml = `<div style="display:flex;align-items:flex-start;gap:16px;min-width:0;${companyDetailsAlignStyle}${companyFlexDir}">
    ${logoHtml}
    <div class="inv-company-details" style="min-width:0;display:flex;flex-direction:column;gap:6px;">
      <h1 style="font-size:20px;font-weight:700;line-height:1.25;letter-spacing:0.025em;margin:0;">${escapeHtml(companyInfo.name)}</h1>
      <div class="inv-company-meta" style="display:flex;flex-direction:column;gap:2px;font-size:11px;line-height:1.5;">
        ${printOptions.showNtn && companyInfo.ntn ? `<span>NTN ${escapeHtml(companyInfo.ntn)}</span>` : ""}
        ${printOptions.showStrn && companyInfo.strn ? `<span>STRN ${escapeHtml(companyInfo.strn)}</span>` : ""}
      </div>
    </div>
  </div>`;

  const fbrBlockHtml = `<div class="inv-fbr-header" style="flex-shrink:0;text-align:center;">
    <div class="inv-fbr-row">
      <img src="${FBR_DIGITAL_INVOICING_LOGO}" alt="FBR Digital Invoicing System" width="${FBR_QR_PRINT_PX}" height="${FBR_QR_PRINT_PX}" class="inv-fbr-logo" style="object-fit:contain;" />
      ${demo.doc.fbrQrPayload ? `<img src="${escapeHtml(demo.doc.fbrQrPayload)}" alt="FBR QR code" width="${FBR_QR_PRINT_PX}" height="${FBR_QR_PRINT_PX}" class="inv-fbr-qr" />` : ""}
    </div>
    <p class="inv-fbr-invoice-no" style="font-weight:700;word-break:break-all;">${escapeHtml(demo.doc.fbrIrn)}</p>
    <p style="font-size:8px;color:#6b7280;margin:0;">(Demo)</p>
  </div>`;

  const headerLayoutHtml =
    fbrAlign === "left"
      ? `<div class="inv-company-header" style="margin-bottom:12px;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;">
          <div style="flex-shrink:0;">${fbrBlockHtml}</div>
          <div style="min-width:0;flex:1;">${companyBlockHtml}</div>
        </div>`
      : fbrAlign === "center"
        ? `<div class="inv-company-header" style="margin-bottom:12px;display:flex;flex-direction: row;align-items:center;justify-content:center;gap:32px;">
            ${companyBlockHtml}
            ${fbrBlockHtml}
          </div>`
        : `<div class="inv-company-header" style="margin-bottom:12px;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;">
            <div style="min-width:0;flex:1;">${companyBlockHtml}</div>
            <div style="flex-shrink:0;">${fbrBlockHtml}</div>
          </div>`;

  const linesRowsHtml = demo.lines
    .map((l) => {
      const m = linePrintMetrics(l);
      const unitLabel = shortUomLabel(l.unitCode, l.unitCode);
      const taxPct = l.taxRate > 0 ? `${fmtDecimal(l.taxRate).replace(/\.00$/, "")}%` : "0%";
      return `<tr>
        <td style="text-align:center;white-space:nowrap;">${escapeHtml(l.itemCode || "—")}</td>
        <td>${escapeHtml(l.description)}</td>
        <td class="inv-col-hs" style="white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(l.hsCode || "—")}</td>
        <td style="white-space:nowrap;">${escapeHtml(unitLabel)}</td>
        <td class="text-right" style="font-variant-numeric:tabular-nums;">${escapeHtml(fmtDecimal(l.qty).replace(/\.00$/, ""))}</td>
        <td class="text-right" style="font-variant-numeric:tabular-nums;">${escapeHtml(fmtDecimal(l.rate))}</td>
        <td class="text-right" style="white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(taxPct)}</td>
        ${showLineSalesTax ? `<td class="text-right" style="font-variant-numeric:tabular-nums;">${escapeHtml(fmtDecimal(m.salesTaxApplicable))}</td>` : ""}
        ${showLineFurtherTax ? `<td class="text-right" style="font-variant-numeric:tabular-nums;">${escapeHtml(fmtDecimal(m.furtherTax))}</td>` : ""}
        <td class="text-right" style="font-weight:600;font-variant-numeric:tabular-nums;">${escapeHtml(fmtDecimal(m.totalValues))}</td>
      </tr>`;
    })
    .join("");

  const footerData: InvoiceFooter = input.footer ?? {
    address: companyInfo.address,
    email: companyInfo.email,
    phone: companyInfo.phone,
    landline: companyInfo.landline,
    notes: "",
  };

  const footerContacts = [footerData.email, footerData.phone, footerData.landline]
    .map((v) => (v || "").trim())
    .filter(Boolean);

  const printNotes = demo.doc.notes.trim() || footerData.notes.trim();

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(headingTitle)} — ${escapeHtml(docNumber)}</title>
  <style>
    @page { margin: 10mm; size: A4; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      color-scheme: light;
    }
    .sheet-wrap {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      padding: 10mm;
      background: #fff;
    }
    [data-invoice-print] {
      color: #000;
      color-scheme: light;
      display: flex;
      flex-direction: column;
      min-height: 276mm;
    }
    [data-invoice-print] .inv-print-bottom {
      margin-top: auto;
      break-inside: avoid;
    }
    [data-invoice-print] .inv-rule {
      border: 0;
      border-top: 1px solid #cccccc;
      margin: 0 0 0.75rem;
    }
    [data-invoice-print] table.inv-grid {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cccccc;
    }
    [data-invoice-print] table.inv-grid th,
    [data-invoice-print] table.inv-grid td {
      border: 1px solid #cccccc !important;
      padding: 3px 5px;
      vertical-align: top;
      font-size: 10px;
    }
    [data-invoice-print] table.inv-grid th {
      text-align: left;
      font-size: 9px;
      font-weight: 600;
      background: #f5f5f5;
    }
    [data-invoice-print] table.inv-grid th.text-right,
    [data-invoice-print] table.inv-grid td.text-right {
      text-align: right;
    }
    [data-invoice-print] .inv-col-hs {
      font-variant-numeric: tabular-nums;
    }
    [data-invoice-print] .inv-fbr-qr {
      width: 1in;
      height: 1in;
    }
    [data-invoice-print] .inv-fbr-logo {
      height: 0.75in;
      width: auto;
      max-width: 1.1in;
    }
    [data-invoice-print] .inv-fbr-header {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.2rem;
    }
    [data-invoice-print] .inv-fbr-row {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
    }
    [data-invoice-print] .inv-fbr-invoice-no {
      display: block;
      max-width: 2.4in;
      margin: 0.2rem 0 0;
      padding: 0;
      font-size: 12px;
      line-height: 1.4;
    }
    .w-36 { width: 9rem; }
    .font-semibold { font-weight: 600; }
    .font-bold { font-weight: 700; }
  </style>
</head>
<body>
  <div class="sheet-wrap">
    <div data-invoice-print dir="ltr" lang="en">
      ${headerLayoutHtml}

      <div class="inv-title-section" style="margin-bottom:12px;text-align:center;">
        <h2 style="font-size:18px;font-weight:700;letter-spacing:0.03em;margin:0;">${escapeHtml(headingTitle)}</h2>
      </div>

      <div style="margin-bottom:12px;display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        ${renderPartyTable(copy.sellerInformation, seller, printOptions, copy, false)}
        ${renderPartyTable(copy.partyBlockTitle("customer"), buyer, printOptions, copy, true)}
      </div>

      <table class="inv-grid" style="margin-bottom:12px;">
        <tbody>
          <tr>
            <td style="width:25%;padding:4px 6px;"><span class="font-semibold">${escapeHtml(docNoLabel)} :</span> <span class="font-bold">${escapeHtml(docNumber)}</span></td>
            <td style="width:25%;padding:4px 6px;"><span class="font-semibold">${escapeHtml(copy.dateLabel)}</span> <span>${escapeHtml(formatPrintDate(demo.doc.date))}</span></td>
            ${printOptions.showPoNo ? `<td style="width:25%;padding:4px 6px;"><span class="font-semibold">${escapeHtml(copy.poNoLabel)}</span> <span>${escapeHtml(demo.doc.poNo || "—")}</span></td>` : ""}
            ${printOptions.showDeliveryChallanNo ? `<td style="width:25%;padding:4px 6px;"><span class="font-semibold">${escapeHtml(copy.deliveryChallanNoLabel)}</span> <span>${escapeHtml(demo.doc.deliveryChallanNo || "—")}</span></td>` : ""}
          </tr>
        </tbody>
      </table>

      <div style="margin-bottom:12px;">
        <table class="inv-grid inv-lines-table">
          <thead>
            <tr>
              <th style="white-space:nowrap;text-align:center;">${escapeHtml(copy.colItemCode)}</th>
              <th style="min-width:10rem;">${escapeHtml(copy.colItem)}</th>
              <th class="inv-col-hs" style="width:9%;">${escapeHtml(copy.colHsCode)}</th>
              <th style="width:4.5rem;">${escapeHtml(copy.colUom)}</th>
              <th class="text-right" style="width:3.5rem;">${escapeHtml(copy.colQty)}</th>
              <th class="text-right" style="width:4.5rem;">${escapeHtml(copy.colUnitRate)}</th>
              <th class="text-right" style="width:3.5rem;">${escapeHtml(copy.colTaxPct)}</th>
              ${showLineSalesTax ? `<th class="text-right" style="width:4.5rem;">${escapeHtml(copy.colSalesTax)}</th>` : ""}
              ${showLineFurtherTax ? `<th class="text-right" style="width:4.5rem;">${escapeHtml(copy.colFurtherTax)}</th>` : ""}
              <th class="text-right" style="width:4.5rem;">${escapeHtml(copy.colTotal)}</th>
            </tr>
          </thead>
          <tbody>
            ${linesRowsHtml}
          </tbody>
        </table>
      </div>

      <div style="margin-bottom:12px;display:flex;flex-direction:column;gap:12px;">
        <table class="inv-grid" style="margin-left:auto;max-width:24rem;">
          <tbody>
            <tr>
              <td><span class="font-semibold">${escapeHtml(copy.totalExclSt)}</span></td>
              <td class="text-right font-semibold">${escapeHtml(fmtDecimal(totals.subtotalExcludingST))}</td>
            </tr>
            <tr>
              <td><span class="font-semibold">${escapeHtml(copy.colSalesTax)}</span></td>
              <td class="text-right font-semibold">${escapeHtml(fmtDecimal(totals.totalSalesTax))}</td>
            </tr>
            <tr>
              <td><span class="font-semibold">${escapeHtml(copy.colFurtherTax)}</span></td>
              <td class="text-right font-semibold">${escapeHtml(fmtDecimal(totals.totalFurtherTax))}</td>
            </tr>
            <tr>
              <td><span class="font-semibold">${escapeHtml(copy.grandTotal)}</span></td>
              <td class="text-right font-bold" style="font-size:12px;">PKR ${escapeHtml(fmtDecimal(totals.grandTotal))}</td>
            </tr>
          </tbody>
        </table>

        ${
          amountWords
            ? `<table class="inv-grid">
                <tbody>
                  <tr>
                    <td class="w-36 font-semibold" style="padding:6px;white-space:nowrap;">${escapeHtml(copy.amountInWordsLabel)}</td>
                    <td style="padding:6px;">${escapeHtml(amountWords)}</td>
                  </tr>
                </tbody>
              </table>`
            : ""
        }
      </div>

      <div class="inv-print-bottom">
        ${
          printOptions.showNotes && printNotes
            ? `<p class="inv-footer-notes" style="margin:0 0 16px;text-align:center;font-size:11px;line-height:1.6;">
                <span class="font-semibold">${escapeHtml(notesLabel)}</span> ${escapeHtml(printNotes)}
              </p>`
            : ""
        }
        ${
          footerData.address.trim() || footerContacts.length > 0
            ? `<footer class="inv-company-footer" style="margin-top:24px;">
                <div class="inv-rule"></div>
                <div style="padding-top:10px;text-align:center;font-size:11px;line-height:1.6;">
                  ${footerData.address.trim() ? `<p style="margin:0;">${escapeHtml(footerData.address.trim())}</p>` : ""}
                  ${footerContacts.length > 0 ? `<p style="margin:0;font-variant-numeric:tabular-nums;">${escapeHtml(footerContacts.join(" · "))}</p>` : ""}
                </div>
              </footer>`
            : ""
        }
      </div>
    </div>
  </div>
</body>
</html>`;
}
