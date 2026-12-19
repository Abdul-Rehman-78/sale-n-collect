import { ErpImage } from "@/components/erp-image";
import { InvoiceFbrBlock } from "@/components/invoice-fbr-block";
import type { FbrBlockAlign, HeaderOffset, HeaderOffsets, LogoPosition, PrintFormatOptions } from "@/lib/print-format-editor";
import {
  blockStyleCss,
  COMPANY_SCALE_MAX,
  COMPANY_SCALE_MIN,
  DEFAULT_BLOCK_STYLES,
  DEFAULT_COMPANY_SCALE,
  DEFAULT_HEADER_OFFSETS,
  DEFAULT_PRINT_FORMAT_OPTIONS,
  MAX_LOGO_SIZE,
  MIN_LOGO_SIZE,
  NO_HEADER_OFFSET,
} from "@/lib/print-format-editor";
import { DraggableHeaderBlock } from "@/components/print-header-drag";
import { SelectableText } from "@/components/print-block-selection";
import { cn } from "@/lib/utils";

type HeaderCompany = { name: string; ntn: string; strn: string; address: string; phone: string; logoUrl?: string | null } | null;

function CompanyDetails({
  company,
  logoPosition = "left",
  logoSize = 64,
  align = "left",
  printOptions = DEFAULT_PRINT_FORMAT_OPTIONS,
  headerOffsets = DEFAULT_HEADER_OFFSETS,
  onHeaderOffsetChange,
  onLogoSizeChange,
  companyScale = DEFAULT_COMPANY_SCALE,
  onCompanyScaleChange,
}: {
  company: { name: string; ntn: string; strn: string; address: string; phone: string; logoUrl?: string | null } | null;
  logoPosition?: LogoPosition;
  logoSize?: number;
  align?: "left" | "right" | "center";
  companyScale?: number;
  onCompanyScaleChange?: (scale: number) => void;
  printOptions?: PrintFormatOptions;
  headerOffsets?: HeaderOffsets;
  onHeaderOffsetChange?: (key: keyof HeaderOffsets, offset: HeaderOffset) => void;
  onLogoSizeChange?: (size: number) => void;
}) {
  const showLogo = Boolean(company?.logoUrl);
  const blockStyles = printOptions.blockStyles ?? DEFAULT_BLOCK_STYLES;

  return (
    <div
      className={cn(
        "flex min-w-0 items-start gap-4",
        align === "right" && "justify-end text-right",
        align === "center" && "justify-center text-center",
        logoPosition === "right" && showLogo && align !== "center" && "flex-row-reverse",
        logoPosition === "right" && showLogo && align === "center" && "flex-row-reverse justify-center"
      )}
    >
      {showLogo ? (
        <DraggableHeaderBlock
          label="Company logo"
          offset={headerOffsets.logo ?? NO_HEADER_OFFSET}
          onOffsetChange={onHeaderOffsetChange ? (offset) => onHeaderOffsetChange("logo", offset) : undefined}
          onResize={onLogoSizeChange}
          resizeValue={logoSize}
          resizeMin={MIN_LOGO_SIZE}
          resizeMax={MAX_LOGO_SIZE}
          resizeUnitLabel="logo size"
          className="relative shrink-0"
        >
          <ErpImage
            src={company!.logoUrl!}
            alt={`${company!.name} logo`}
            width={Math.round(logoSize * 2.5)}
            height={logoSize}
            style={{ height: logoSize, maxWidth: Math.round(logoSize * 2.5) }}
            className="inv-company-logo object-contain"
          />
        </DraggableHeaderBlock>
      ) : null}
      <DraggableHeaderBlock
        label="Company name and tax numbers"
        styleKey="companyName"
        offset={headerOffsets.company ?? NO_HEADER_OFFSET}
        onOffsetChange={onHeaderOffsetChange ? (offset) => onHeaderOffsetChange("company", offset) : undefined}
        onResize={onCompanyScaleChange}
        resizeValue={companyScale}
        resizeMin={COMPANY_SCALE_MIN}
        resizeMax={COMPANY_SCALE_MAX}
        resizeUnitsPerPx={0.5}
        resizeUnitLabel="text size"
        scale={companyScale}
        className="inv-company-details min-w-0 flex flex-col gap-1.5"
      >
        <h1
          className="leading-tight"
          style={{ ...blockStyleCss(blockStyles.companyName), letterSpacing: "0.02em" }}
        >
          {company?.name}
        </h1>
        <SelectableText
          styleKey="companyMeta"
          className="inv-company-meta flex flex-col gap-1 leading-[1.5]"
          style={blockStyleCss(blockStyles.companyMeta)}
        >
          {printOptions.showNtn && company?.ntn ? <span className="block">NTN {company.ntn}</span> : null}
          {printOptions.showStrn && company?.strn ? <span className="block">STRN {company.strn}</span> : null}
        </SelectableText>
      </DraggableHeaderBlock>
    </div>
  );
}

export function InvoiceCompanyHeader({
  company,
  logoPosition = "left",
  logoSize = 64,
  showFbr = false,
  fbrAlign = "right",
  fbrIrn,
  fbrInvoiceNumber,
  fbrQrPayload,
  fbrDemo,
  invoiceNumber,
  printOptions = DEFAULT_PRINT_FORMAT_OPTIONS,
  onHeaderOffsetChange,
  onLogoSizeChange,
  onCompanyScaleChange,
}: {
  company: { name: string; ntn: string; strn: string; address: string; phone: string; logoUrl?: string | null } | null;
  logoPosition?: LogoPosition;
  logoSize?: number;
  showFbr?: boolean;
  fbrAlign?: FbrBlockAlign;
  fbrIrn?: string | null;
  fbrInvoiceNumber?: string | null;
  fbrQrPayload?: string | null;
  fbrDemo?: boolean;
  invoiceNumber?: string;
  printOptions?: PrintFormatOptions;
  /** Set only on the Print Formats preview, where the logo and company block can be dragged. */
  onHeaderOffsetChange?: (key: keyof HeaderOffsets, offset: HeaderOffset) => void;
  onCompanyScaleChange?: (scale: number) => void;
  /** Set only on the Print Formats preview: the logo size handle writes the new height here. */
  onLogoSizeChange?: (size: number) => void;
}) {
  const headerOffsets = printOptions.headerOffsets ?? DEFAULT_HEADER_OFFSETS;

  /** Logo + company details block; NTN/STRN render under the company title. */
  const companyBlock = (align: "left" | "right" | "center") => (
    <div
      className={cn(
        "min-w-0 flex flex-col gap-2",
        align === "right" ? "items-end" : align === "center" ? "items-center" : "items-start"
      )}
    >
      <CompanyDetails
        company={company}
        logoPosition={logoPosition}
        logoSize={logoSize}
        align={align}
        printOptions={printOptions}
        headerOffsets={headerOffsets}
        onHeaderOffsetChange={onHeaderOffsetChange}
        onLogoSizeChange={onLogoSizeChange}
        companyScale={printOptions.companyScale ?? DEFAULT_COMPANY_SCALE}
        onCompanyScaleChange={onCompanyScaleChange}
      />
    </div>
  );

  if (!showFbr) {
    return <div className="inv-company-header mb-3">{companyBlock("left")}</div>;
  }

  const fbrBlock = (
    <InvoiceFbrBlock
      fbrIrn={fbrIrn ?? null}
      fbrInvoiceNumber={fbrInvoiceNumber ?? null}
      fbrQrPayload={fbrQrPayload ?? null}
      fbrDemo={fbrDemo}
      invoiceNumber={invoiceNumber || "—"}
    />
  );

  if (fbrAlign === "left") {
    return (
      <div className="inv-company-header mb-3 flex items-start justify-between gap-4">
        <div className="shrink-0">{fbrBlock}</div>
        <div className="min-w-0 flex-1">{companyBlock("right")}</div>
      </div>
    );
  }

  if (fbrAlign === "right") {
    return (
      <div className="inv-company-header mb-3 flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">{companyBlock("left")}</div>
        <div className="shrink-0">{fbrBlock}</div>
      </div>
    );
  }

  return (
    <div className="inv-company-header mb-3 flex flex-col items-center gap-4 sm:flex-row sm:justify-center sm:gap-8">
      {companyBlock("center")}
      {fbrBlock}
    </div>
  );
}
