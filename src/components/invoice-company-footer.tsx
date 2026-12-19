import { DraggableHeaderBlock } from "@/components/print-header-drag";
import { SelectableText } from "@/components/print-block-selection";
import {
  blockStyleCss,
  COMPANY_SCALE_MAX,
  COMPANY_SCALE_MIN,
  DEFAULT_BLOCK_STYLES,
  DEFAULT_COMPANY_SCALE,
  NO_HEADER_OFFSET,
  type BlockStyles,
  type HeaderOffset,
  type InvoiceFooter,
} from "@/lib/print-format-editor";

/**
 * Footer lines at the bottom of the invoice, plus the divider above them. In Print Formats the footer text and the
 * divider each drag on their own, and each footer line is styled; on the real invoice no handlers are set, so only
 * the saved positions and styles render.
 */
export function InvoiceCompanyFooter({
  footer,
  blockStyles = DEFAULT_BLOCK_STYLES,
  offset = NO_HEADER_OFFSET,
  onOffsetChange,
  lineOffset = NO_HEADER_OFFSET,
  onLineOffsetChange,
  footerScale = DEFAULT_COMPANY_SCALE,
  onFooterScaleChange,
}: {
  footer: InvoiceFooter | null;
  blockStyles?: BlockStyles;
  offset?: HeaderOffset;
  onOffsetChange?: (offset: HeaderOffset) => void;
  lineOffset?: HeaderOffset;
  onLineOffsetChange?: (offset: HeaderOffset) => void;
  /** Size of the whole footer block, in percent. */
  footerScale?: number;
  onFooterScaleChange?: (scale: number) => void;
}) {
  if (!footer) return null;

  const address = footer.address.trim();
  const contacts = [footer.email, footer.phone, footer.landline].map((value) => (value || "").trim()).filter(Boolean);

  if (!address && contacts.length === 0) return null;

  return (
    <footer className="inv-company-footer mt-8">
      <DraggableHeaderBlock
        label="Footer divider"
        offset={lineOffset}
        onOffsetChange={onLineOffsetChange}
        className="w-full py-1"
      >
        <div className="inv-rule" />
      </DraggableHeaderBlock>
      <DraggableHeaderBlock
        label="Footer"
        offset={offset}
        onOffsetChange={onOffsetChange}
        onResize={onFooterScaleChange}
        resizeValue={footerScale}
        resizeMin={COMPANY_SCALE_MIN}
        resizeMax={COMPANY_SCALE_MAX}
        resizeUnitsPerPx={1}
        resizeUnitLabel="footer size"
        scale={footerScale}
        className="mx-auto w-fit max-w-full pt-3 text-center leading-[1.6]"
      >
        {address ? (
          <SelectableText styleKey="footerAddress" className="m-0" style={blockStyleCss(blockStyles.footerAddress)}>
            {address}
          </SelectableText>
        ) : null}
        {contacts.length > 0 ? (
          <SelectableText styleKey="footerContacts" className="m-0 tabular-nums" style={blockStyleCss(blockStyles.footerContacts)}>
            {contacts.join(" · ")}
          </SelectableText>
        ) : null}
      </DraggableHeaderBlock>
    </footer>
  );
}
