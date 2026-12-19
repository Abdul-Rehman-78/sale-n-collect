import { describe, expect, it } from "vitest";
import {
  omitEmptyLines,
  renderTemplateBodyText,
  renderTemplateString,
} from "@/lib/document-email/placeholders";

describe("document email placeholders", () => {
  it("renders known keys", () => {
    const out = renderTemplateString("Hello {{party_name}}", { party_name: "Acme" });
    expect(out).toBe("Hello Acme");
  });

  it("uses plain items in body text", () => {
    const out = renderTemplateBodyText("Items:\n{{items_table}}", {
      items_table: "<table><tr><td>x</td></tr></table>",
      items_table_text: "pump | 1 pcs",
    });
    expect(out).toContain("pump");
    expect(out).not.toContain("<table");
  });

  it("omits empty optional reference lines", () => {
    const text = omitEmptyLines(
      "Line one\nagainst Purchase Order , and Delivery Challan ,\nLine three"
    );
    expect(text).not.toMatch(/Purchase Order/);
    expect(text).toContain("Line one");
    expect(text).toContain("Line three");
  });
});
