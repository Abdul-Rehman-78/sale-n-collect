import { shortUomLabel } from "@/lib/documents";
import { DOCUMENT_META } from "@/lib/nav";
import {
  buildPrintTotals,
  linePrintMetrics,
  type PrintParty,
} from "@/lib/document-print";
import {
  amountInWordsForDocument,
  documentCopy,
  formatBilingualName,
  lineUrduSubtitle,
  printUsesRtlLayout,
} from "@/lib/document-locale-copy";
import { resolvePrintNotesLabel } from "@/lib/invoice-print-model";
import { InvoiceCompanyHeader } from "@/components/invoice-company-header";
import { NotesSuggestionInput } from "@/components/notes-suggestion-input";
import { DraggableHeaderBlock } from "@/components/print-header-drag";
import { InvoiceCompanyFooter } from "@/components/invoice-company-footer";
import { InvoiceTitleSection } from "@/components/invoice-title-section";
import type { FbrBlockAlign, HeaderOffset, HeaderOffsets, InvoiceFooter, LogoPosition, PrintFormatOptions } from "@/lib/print-format-editor";
import {
  COMPANY_SCALE_MAX,
  COMPANY_SCALE_MIN,
  DEFAULT_COMPANY_SCALE,
  blockStyleCss,
  DEFAULT_BLOCK_STYLES,
  DEFAULT_LOGO_SIZE,
  DEFAULT_NOTES_LABEL,
  DEFAULT_PRINT_FORMAT_OPTIONS,
  NO_HEADER_OFFSET,
} from "@/lib/print-format-editor";
import { fmtDecimal, formatPrintDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type PrintLine = {
  id: string;
  itemCode: string;
  showItemNumber?: boolean;
  description: string;
  descriptionUr?: string;
  hsCode: string;
  qty: number;
  rate: number;
  taxRate: number;
  amount: number;
  unitCode: string;
  saleType?: string;
  discount?: number;
  furtherTax?: number;
  extraTax?: number;
  fedPayable?: number;
  salesTaxWithheldAtSource?: number;
};

function cell({ className, ...props }: React.ComponentProps<"td">) {
  return <td className={cn(className)} {...props} />;
}

function head({ className, ...props }: React.ComponentProps<"th">) {
  return <th className={cn(className)} {...props} />;
}

function infoRow(label: string, value: React.ReactNode) {
  return (
    <tr>
      {cell({ className: "w-36 font-semibold", children: label })}
      {cell({ colSpan: 3, children: value ?? "—" })}
    </tr>
  );
}

function businessNameCell(party: PrintParty | null, printLocale: string) {
  if (!party?.name?.trim()) return "—";
  const { primary, secondary } = formatBilingualName(party.name, party.nameUr, printLocale);
  if (!secondary) return primary || "—";
  return (
    <>
      {primary}
      {" — "}
      <span className="inv-print-ur-inline">{secondary}</span>
    </>
  );
}

function PartyBlock({
  title,
  party,
  options,
  copy,
  isBuyer,
  printLocale,
}: {
  title: string;
  party: PrintParty | null;
  options: PrintFormatOptions;
  copy: ReturnType<typeof documentCopy>;
  isBuyer: boolean;
  printLocale: string;
}) {
  return (
    <table className="inv-grid">
      <tbody>
        <tr>
          <th colSpan={3} className="px-1.5 py-1 text-[10px] font-bold uppercase tracking-wide">
            {title}
          </th>
        </tr>
        {infoRow(copy.ntnCnic, party?.ntn || "—")}
        {!isBuyer && party?.strn ? infoRow(copy.strn, party.strn) : null}
        {infoRow(copy.businessName, businessNameCell(party, printLocale))}
        {infoRow(copy.province, party?.province || "—")}
        {!isBuyer && options.showSellerAddress ? infoRow(copy.address, party?.address || "—") : null}
        {isBuyer && options.showBuyerAddress ? infoRow(copy.address, party?.address || "—") : null}
      </tbody>
    </table>
  );
}

function itemCell(line: PrintLine, printLocale: string) {
  const primary = line.description || line.itemCode || "—";
  const urdu = lineUrduSubtitle(line.descriptionUr, printLocale);
  const rtl = printUsesRtlLayout(printLocale);
  if (!urdu) {
    return rtl ? <span className="inv-print-ltr-text">{primary}</span> : primary;
  }
  return (
    <div>
      <div className={rtl ? "inv-print-ltr-text" : undefined}>{primary}</div>
      <div className="inv-print-ur">{urdu}</div>
    </div>
  );
}

export function DocumentPrintView({
  doc,
  company,
  seller,
  buyer,
  locationName,
  lines,
  fbrDemo = false,
  footer,
  logoPosition = "left",
  logoSize = DEFAULT_LOGO_SIZE,
  fbrAlign = "right",
  notesLabel = DEFAULT_NOTES_LABEL,
  printOptions = DEFAULT_PRINT_FORMAT_OPTIONS,
  onHeaderOffsetChange,
  onLogoSizeChange,
  onCompanyScaleChange,
  onNotesScaleChange,
  onFooterScaleChange,
  notesEditor,
  printLocale = "en",
}: {
  doc: {
    type: string;
    number: string;
    date: string;
    createdAt: string;
    subtotal: number;
    taxAmount: number;
    discount: number;
    grandTotal: number;
    fbrIrn: string | null;
    fbrInvoiceNumber?: string | null;
    fbrQrPayload: string | null;
    fbrStatus: string;
    notes: string;
    poNo?: string;
    deliveryChallanNo?: string;
  };
  company: {
    name: string;
    ntn: string;
    strn: string;
    address: string;
    phone: string;
    email?: string;
    landline?: string;
    logoUrl?: string | null;
  } | null;
  seller: PrintParty | null;
  buyer: PrintParty | null;
  locationName: string;
  lines: PrintLine[];
  fbrDemo?: boolean;
  footer?: InvoiceFooter;
  logoPosition?: LogoPosition;
  logoSize?: number;
  fbrAlign?: FbrBlockAlign;
  notesLabel?: string;
  printOptions?: PrintFormatOptions;
  /** Set only by the Print Formats preview so the logo and company block can be dragged. */
  onHeaderOffsetChange?: (key: keyof HeaderOffsets, offset: HeaderOffset) => void;
  /** Set only by the Print Formats preview so the logo can be resized. */
  onLogoSizeChange?: (size: number) => void;
  /** Set only by the Print Formats preview so the company name block can be resized. */
  onCompanyScaleChange?: (scale: number) => void;
  /** Set only by the Print Formats preview so the notes line can be resized. */
  onNotesScaleChange?: (scale: number) => void;
  /** Set only by the Print Formats preview: the whole footer block resizes from its corner handle. */
  onFooterScaleChange?: (scale: number) => void;
  /** Set only by the Print Formats preview: the notes line is typed on the invoice, with suggestions. */
  notesEditor?: { value: string; onChange: (value: string) => void; suggestions: readonly string[] };
  printLocale?: string;
}) {
  const copy = documentCopy(printLocale);
  const heading = copy.heading(doc.type);
  const meta = DOCUMENT_META[doc.type];
  const partyKind = meta?.partyKind === "vendor" ? "vendor" : "customer";
  const totals = buildPrintTotals(lines, doc.discount);
  const amountWords = amountInWordsForDocument(totals.grandTotal, printLocale);
  const showFbrHeader = Boolean(meta?.fiscalize);
  const isSaleInvoice = doc.type === "sale_invoice" || doc.type === "sale_invoice_nontax";
  /** FBR payloads require hsCode; show on fiscal invoices (sale + return) and purchase docs. */
  const showHsCode = (Boolean(meta?.fiscalize) || !isSaleInvoice) && (printOptions.showHsCode ?? true);
  /** FBR item `rate` field is tax rate (e.g. 18%); show on fiscal invoices for print compliance. */
  const showTaxRate = showFbrHeader && (printOptions.showTaxRate ?? true);
  const showLineSalesTax = isSaleInvoice && showFbrHeader && printOptions.showLineSalesTax;
  const showLineFurtherTax = isSaleInvoice && showFbrHeader && printOptions.showLineFurtherTax;

  const invoiceNotes = doc.notes.trim();
  const fallbackNotes = footer?.notes.trim() ?? "";
  /** Invoice's own notes win; fall back to the Print Formats footer note when the invoice has none. */
  const printNotes = invoiceNotes || fallbackNotes;
  const resolvedNotesLabel = resolvePrintNotesLabel(notesLabel, copy);
  const printLang = printLocale === "ur-ar" ? "ur" : "en";
  const rtlPrint = printUsesRtlLayout(printLocale);
  const ltrValue = (className?: string) => cn(className, rtlPrint && "inv-print-ltr-nums");

  return (
    <div
      data-invoice-print
      dir={rtlPrint ? "rtl" : "ltr"}
      lang={printLang}
      className={cn(
        "bg-white p-6 print:max-w-none print:p-4",
        rtlPrint && "invoice-print--ur-ar",
      )}
    >
      <InvoiceCompanyHeader
        company={company}
        logoPosition={logoPosition}
        logoSize={logoSize}
        printOptions={printOptions}
        showFbr={showFbrHeader}
        fbrAlign={fbrAlign}
        fbrIrn={doc.fbrIrn}
        fbrInvoiceNumber={doc.fbrInvoiceNumber}
        fbrQrPayload={doc.fbrQrPayload}
        fbrDemo={fbrDemo}
        invoiceNumber={doc.number}
        onHeaderOffsetChange={onHeaderOffsetChange}
        onLogoSizeChange={onLogoSizeChange}
        onCompanyScaleChange={onCompanyScaleChange}
      />

      <InvoiceTitleSection title={heading.title} />

      <div className="mb-3 grid grid-cols-2 gap-3">
        <PartyBlock
          title={copy.sellerInformation}
          party={seller}
          options={printOptions}
          copy={copy}
          isBuyer={false}
          printLocale={printLocale}
        />
        {buyer ? (
          <PartyBlock
            title={copy.partyBlockTitle(partyKind)}
            party={buyer}
            options={printOptions}
            copy={copy}
            isBuyer
            printLocale={printLocale}
          />
        ) : (
          <div />
        )}
      </div>

      <table className="inv-grid mb-3">
        <tbody>
          <tr>
            {cell({
              className: cn("px-1.5 py-1", isSaleInvoice && "w-1/4"),
              children: (
                <>
                  <span className="font-semibold">{heading.docNo} :</span>{" "}
                  <span className={ltrValue("font-bold")}>{doc.number}</span>
                </>
              ),
            })}
            {cell({
              className: cn("px-1.5 py-1", isSaleInvoice && "w-1/4"),
              children: (
                <>
                  <span className="font-semibold">{copy.dateLabel}</span>{" "}
                  <span className={ltrValue()}>{formatPrintDate(doc.date)}</span>
                </>
              ),
            })}
            {isSaleInvoice && printOptions.showPoNo
              ? cell({
                  className: "w-1/4 px-1.5 py-1",
                  children: (
                    <>
                      <span className="font-semibold">{copy.poNoLabel}</span>{" "}
                      <span className={ltrValue()}>{doc.poNo || "—"}</span>
                    </>
                  ),
                })
              : null}
            {isSaleInvoice && printOptions.showDeliveryChallanNo
              ? cell({
                  className: "w-1/4 px-1.5 py-1",
                  children: (
                    <>
                      <span className="font-semibold">{copy.deliveryChallanNoLabel}</span>{" "}
                      <span className={ltrValue()}>{doc.deliveryChallanNo || "—"}</span>
                    </>
                  ),
                })
              : null}
          </tr>
        </tbody>
      </table>

      <div className="mb-3">
        <table className={cn("inv-grid inv-lines-table w-full")}>
          <thead>
            <tr>
              {head({ className: "whitespace-nowrap text-center", children: copy.colItemCode })}
              {head({ className: "min-w-[10rem]", children: copy.colItem })}
              {showHsCode ? head({ className: "inv-col-hs w-[9%]", children: copy.colHsCode }) : null}
              {head({ className: "w-[4.5rem]", children: copy.colUom })}
              {head({ className: "w-[3.5rem] text-right", children: copy.colQty })}
              {head({ className: "w-[4.5rem] text-right", children: copy.colUnitRate })}
              {showTaxRate ? head({ className: "w-[3.5rem] text-right", children: copy.colTaxPct }) : null}
              {showLineSalesTax ? head({ className: "w-[4.5rem] text-right", children: copy.colSalesTax }) : null}
              {showLineFurtherTax ? head({ className: "w-[4.5rem] text-right", children: copy.colFurtherTax }) : null}
              {head({ className: "w-[4.5rem] text-right", children: copy.colTotal })}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const m = linePrintMetrics(l);
              const unitLabel = shortUomLabel(l.unitCode, l.unitCode);
              const taxPct = l.taxRate > 0 ? `${fmtDecimal(l.taxRate).replace(/\.00$/, "")}%` : "0%";
              return (
                <tr key={l.id}>
                  {cell({ className: ltrValue("whitespace-nowrap text-center"), children: l.itemCode || "—" })}
                  {cell({ children: itemCell(l, printLocale) })}
                  {showHsCode
                    ? cell({
                        className: ltrValue("inv-col-hs whitespace-nowrap tabular-nums"),
                        children: l.hsCode || "—",
                      })
                    : null}
                  {cell({ className: "whitespace-nowrap", children: unitLabel })}
                  {cell({
                    className: ltrValue("text-right tabular-nums"),
                    children: fmtDecimal(l.qty).replace(/\.00$/, ""),
                  })}
                  {cell({ className: ltrValue("text-right tabular-nums"), children: fmtDecimal(l.rate) })}
                  {showTaxRate
                    ? cell({ className: ltrValue("text-right tabular-nums whitespace-nowrap"), children: taxPct })
                    : null}
                  {showLineSalesTax
                    ? cell({
                        className: ltrValue("text-right tabular-nums"),
                        children: fmtDecimal(m.salesTaxApplicable),
                      })
                    : null}
                  {showLineFurtherTax
                    ? cell({
                        className: ltrValue("text-right tabular-nums"),
                        children: fmtDecimal(m.furtherTax),
                      })
                    : null}
                  {cell({
                    className: ltrValue("text-right font-medium tabular-nums"),
                    children: fmtDecimal(m.totalValues),
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mb-3 flex flex-col gap-3">
        <table className="inv-grid ms-auto max-w-md">
          <tbody>
            <tr>
              {cell({ children: <span className="font-semibold">{copy.totalExclSt}</span> })}
              {cell({
                className: ltrValue("text-right font-semibold"),
                children: fmtDecimal(totals.subtotalExcludingST),
              })}
            </tr>
            <tr>
              {cell({ children: <span className="font-semibold">{copy.colSalesTax}</span> })}
              {cell({
                className: ltrValue("text-right font-semibold"),
                children: fmtDecimal(totals.totalSalesTax),
              })}
            </tr>
            <tr>
              {cell({ children: <span className="font-semibold">{copy.colFurtherTax}</span> })}
              {cell({
                className: ltrValue("text-right font-semibold"),
                children: fmtDecimal(totals.totalFurtherTax),
              })}
            </tr>
            <tr>
              {cell({ children: <span className="font-semibold">{copy.grandTotal}</span> })}
              {cell({
                className: ltrValue("text-right text-sm font-bold"),
                children: `PKR ${fmtDecimal(totals.grandTotal)}`,
              })}
            </tr>
          </tbody>
        </table>

        {amountWords ? (
          <table className="inv-grid">
            <tbody>
              <tr>
                {cell({
                  className: "px-1.5 py-2 align-middle font-semibold w-36 whitespace-nowrap",
                  children: copy.amountInWordsLabel,
                })}
                {cell({
                  className: "px-1.5 py-2 align-middle",
                  children: amountWords,
                })}
              </tr>
            </tbody>
          </table>
        ) : null}
      </div>

      <div className="inv-print-bottom">
        {printOptions.customBlocks?.length ? (
          <div className="mb-4 flex flex-col gap-2">
            {printOptions.customBlocks.map((block) => (
              <section
                key={block.id}
                className={cn(
                  "inv-custom-block border border-[#ccc] px-3 py-2 text-[11px] leading-[1.6]",
                  block.kind === "signature" && "ml-auto w-56 pt-6 text-center",
                )}
              >
                {block.kind === "signature" ? (
                  <div className="mb-1 border-t border-[#333] pt-1 font-semibold">{block.title}</div>
                ) : (
                  <div className="font-semibold">{block.title}</div>
                )}
                {block.body ? <div className="whitespace-pre-line">{block.body}</div> : null}
              </section>
            ))}
          </div>
        ) : null}
        {printOptions.showNotes && (printNotes || notesEditor) ? (
          <DraggableHeaderBlock
            label="Notes line"
            styleKey="notesLine"
            offset={printOptions.headerOffsets?.notes ?? NO_HEADER_OFFSET}
            onOffsetChange={onHeaderOffsetChange ? (offset) => onHeaderOffsetChange("notes", offset) : undefined}
            onResize={onNotesScaleChange}
            resizeValue={printOptions.notesScale ?? DEFAULT_COMPANY_SCALE}
            resizeMin={COMPANY_SCALE_MIN}
            resizeMax={COMPANY_SCALE_MAX}
            resizeUnitsPerPx={1}
            resizeUnitLabel="text size"
            scale={printOptions.notesScale ?? DEFAULT_COMPANY_SCALE}
            className="mx-auto mb-4 w-fit max-w-full"
          >
            <div
              className="inv-footer-notes text-center leading-[1.6]"
              style={blockStyleCss(printOptions.blockStyles?.notesLine ?? DEFAULT_BLOCK_STYLES.notesLine)}
            >
              <span className="font-semibold">{resolvedNotesLabel}</span>{" "}
              {notesEditor ? (
                <>
                  <NotesSuggestionInput
                    value={notesEditor.value}
                    onChange={notesEditor.onChange}
                    suggestions={notesEditor.suggestions}
                    maxLength={200}
                    placeholder="Type a note or pick a suggestion"
                    ariaLabel="Notes text"
                  />
                </>
              ) : (
                printNotes
              )}
            </div>
          </DraggableHeaderBlock>
        ) : null}

        <InvoiceCompanyFooter
          footer={
            footer ??
            (company
              ? { address: company.address, email: company.email || "", phone: company.phone, landline: company.landline || "", notes: "" }
              : null)
          }
          blockStyles={printOptions.blockStyles ?? DEFAULT_BLOCK_STYLES}
          offset={printOptions.headerOffsets?.footer ?? NO_HEADER_OFFSET}
          onOffsetChange={onHeaderOffsetChange ? (offset) => onHeaderOffsetChange("footer", offset) : undefined}
          footerScale={printOptions.footerScale ?? DEFAULT_COMPANY_SCALE}
          onFooterScaleChange={onFooterScaleChange}
          lineOffset={printOptions.headerOffsets?.line ?? NO_HEADER_OFFSET}
          onLineOffsetChange={onHeaderOffsetChange ? (offset) => onHeaderOffsetChange("line", offset) : undefined}
        />
      </div>
    </div>
  );
}
