import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T>(fn: T) => fn }));
vi.mock("@/lib/app-settings", () => ({
  COMPANY_LANDLINE_KEY: "company_landline",
  INVOICE_DEFAULT_PRINT_TEMPLATE_KEY: "invoice_default_print_template_id",
  INVOICE_DOC_PRINT_TEMPLATES_KEY: "invoice_doc_print_templates",
  INVOICE_FBR_PLACEMENT_KEY: "invoice_fbr_placement",
  INVOICE_FOOTER_KEY: "invoice_footer",
  INVOICE_LOGO_KEY: "invoice_logo_url",
  INVOICE_LOGO_POSITION_KEY: "invoice_logo_position",
  INVOICE_LOGO_SIZE_KEY: "invoice_logo_size",
  INVOICE_PRINT_OPTIONS_KEY: "invoice_print_options",
  getAppSettingValues: vi.fn(),
}));

import { printTemplateIdFromValues } from "@/lib/invoice-print-setting-values";
import { resolveInvoiceFooter } from "@/lib/resolve-invoice-footer";

const values = (map: string | null, fallback: string | null) => ({
  invoice_doc_print_templates: map,
  invoice_default_print_template_id: fallback,
});

describe("printTemplateIdFromValues", () => {
  it("uses the document's own template over the company default", () => {
    expect(printTemplateIdFromValues("doc-1", values(JSON.stringify({ "doc-1": " tpl-own " }), "tpl-default"))).toBe("tpl-own");
  });

  it("falls back to the company default when the document has no entry", () => {
    expect(printTemplateIdFromValues("doc-2", values(JSON.stringify({ "doc-1": "tpl-own" }), " tpl-default "))).toBe("tpl-default");
  });

  it("falls back to the default when the map is damaged or missing", () => {
    expect(printTemplateIdFromValues("doc-1", values("{not json", "tpl-default"))).toBe("tpl-default");
    expect(printTemplateIdFromValues("doc-1", values(null, "tpl-default"))).toBe("tpl-default");
  });

  it("returns null when neither is set, or there is no document", () => {
    expect(printTemplateIdFromValues("doc-1", values(null, null))).toBeNull();
    expect(printTemplateIdFromValues(null, values(JSON.stringify({ "doc-1": "tpl-own" }), null))).toBeNull();
  });
});

describe("resolveInvoiceFooter with batched values", () => {
  it("uses the saved footer and landline without reading settings again", async () => {
    const footer = await resolveInvoiceFooter(
      { address: "Company St", email: "co@example.com", phone: "0300" },
      { invoice_footer: null, company_landline: " 042-111 " },
    );
    expect(footer.landline).toBe("042-111");
    expect(footer.address).toBe("Company St");
  });
});
