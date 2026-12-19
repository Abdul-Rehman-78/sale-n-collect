import { describe, expect, it } from "vitest";
import {
  applyGlobalColumnFlags,
  BLOCK_FONT_SIZE_MAX,
  blockStyleCss,
  DEFAULT_BLOCK_STYLES,
  DEFAULT_PRINT_FORMAT_OPTIONS,
  MAX_CUSTOM_BLOCKS,
  parseBlockStyle,
  parseBlockStyles,
  parseCustomBlocks,
  parseHeaderOffsets,
  parsePrintFormatSettings,
} from "@/lib/print-format-editor";

describe("applyGlobalColumnFlags", () => {
  it("takes the line-table column toggles from the global settings, not the template", () => {
    const templateOptions = {
      ...DEFAULT_PRINT_FORMAT_OPTIONS,
      showHsCode: true,
      showTaxRate: true,
      showLineSalesTax: true,
      showLineFurtherTax: true,
      showNotes: false,
    };
    const globalOptions = {
      ...DEFAULT_PRINT_FORMAT_OPTIONS,
      showHsCode: false,
      showTaxRate: false,
      showLineSalesTax: false,
      showLineFurtherTax: false,
    };
    const result = applyGlobalColumnFlags(templateOptions, globalOptions);
    expect(result).toMatchObject({
      showHsCode: false,
      showTaxRate: false,
      showLineSalesTax: false,
      showLineFurtherTax: false,
    });
    // Non-column settings keep the template's value.
    expect(result.showNotes).toBe(false);
  });

  it("treats a missing global HS or Tax % flag as on", () => {
    const globalOptions = { ...DEFAULT_PRINT_FORMAT_OPTIONS, showHsCode: undefined, showTaxRate: undefined };
    const result = applyGlobalColumnFlags({ ...DEFAULT_PRINT_FORMAT_OPTIONS, showHsCode: false, showTaxRate: false }, globalOptions);
    expect(result.showHsCode).toBe(true);
    expect(result.showTaxRate).toBe(true);
  });
});

describe("custom print blocks", () => {
  it("keeps well-formed blocks and drops unknown kinds", () => {
    const blocks = parseCustomBlocks([
      { id: "a", kind: "bank", title: "Bank details", body: "MCB 0000" },
      { id: "b", kind: "unknown", title: "Nope", body: "" },
      "not an object",
    ]);
    expect(blocks).toEqual([{ id: "a", kind: "bank", title: "Bank details", body: "MCB 0000" }]);
  });

  it("fills a default heading and caps the number of blocks", () => {
    const many = Array.from({ length: MAX_CUSTOM_BLOCKS + 5 }, (_, index) => ({ kind: "text", id: `t${index}` }));
    const blocks = parseCustomBlocks(many);
    expect(blocks).toHaveLength(MAX_CUSTOM_BLOCKS);
    expect(blocks[0]?.title).toBe("Note");
    expect(blocks[0]?.body).toBe("");
  });

  it("returns no blocks for invalid input", () => {
    expect(parseCustomBlocks(null)).toEqual([]);
    expect(parseCustomBlocks("text")).toEqual([]);
  });

  it("round-trips blocks through the saved print settings", () => {
    const raw = JSON.stringify({
      showPoNo: true,
      customBlocks: [{ id: "s1", kind: "signature", title: "Authorised signature", body: "Manager" }],
      notesLabel: "Notes:",
    });
    const settings = parsePrintFormatSettings(raw);
    expect(settings.options.customBlocks).toEqual([
      { id: "s1", kind: "signature", title: "Authorised signature", body: "Manager" },
    ]);
  });
});

describe("header offsets", () => {
  it("clamps dragged offsets to the allowed range", () => {
    const offsets = parseHeaderOffsets({ logo: { x: 9999, y: -9999 }, company: { x: 12.4, y: "bad" }, footer: { x: -40, y: 30 } });
    expect(offsets.logo).toEqual({ x: 600, y: -500 });
    expect(offsets.company).toEqual({ x: 12, y: 0 });
    expect(offsets.footer).toEqual({ x: -40, y: 30 });
  });

  it("defaults to no offset when nothing is saved", () => {
    expect(parseHeaderOffsets(null)).toEqual({
      logo: { x: 0, y: 0 },
      company: { x: 0, y: 0 },
      notes: { x: 0, y: 0 },
      footer: { x: 0, y: 0 },
      line: { x: 0, y: 0 },
    });
  });
});

describe("block text styles", () => {
  it("falls back to the defaults for missing or invalid values", () => {
    const styles = parseBlockStyles({ companyName: { font: "comic-sans", size: 500, color: "red", bold: "yes" } });
    expect(styles.companyName).toEqual({ ...DEFAULT_BLOCK_STYLES.companyName, size: BLOCK_FONT_SIZE_MAX });
    expect(styles.footerAddress).toEqual(DEFAULT_BLOCK_STYLES.footerAddress);
  });

  it("keeps a valid saved style and builds matching CSS", () => {
    const style = parseBlockStyle({ bold: false, italic: true, font: "lora", size: 14, color: "#1f4a3d" }, DEFAULT_BLOCK_STYLES.notesLine);
    expect(style).toEqual({ bold: false, italic: true, font: "lora", size: 14, color: "#1f4a3d" });
    expect(blockStyleCss(style)).toMatchObject({ fontStyle: "italic", fontWeight: 400, fontSize: "14px", color: "#1f4a3d" });
  });
});
