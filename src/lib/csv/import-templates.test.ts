import { describe, expect, it } from "vitest";
import { autoMapHeaders } from "@/lib/collections/csv";
import { autoMapRecurringHeaders } from "@/lib/collections/recurring/import-csv";
import { parseCsv } from "@/lib/csv/tabular-file";
import {
  buildImportTemplateCsv,
  importTemplateFilename,
  importTemplateHeaders,
} from "@/lib/csv/import-templates";
import { headersMatchItemCsv } from "@/lib/item-csv";
import { headersMatchPartyCsv } from "@/lib/party-csv";
import { validateImportHeaders } from "@/lib/document-csv/import";

describe("import templates", () => {
  it("builds a valid customer CSV template", () => {
    const csv = buildImportTemplateCsv({ mode: "party", kind: "customer" });
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(headersMatchPartyCsv(parsed.headers)).toBe(true);
    expect(parsed.rows).toHaveLength(3);
    expect(importTemplateFilename({ mode: "party", kind: "customer" })).toBe(
      "customers-import-template.csv",
    );
  });

  it("builds a valid item CSV template", () => {
    const headers = importTemplateHeaders({ mode: "item" });
    const csv = buildImportTemplateCsv({ mode: "item" });
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(headersMatchItemCsv(parsed.headers)).toBe(true);
    expect(headers).toHaveLength(3);
  });

  it("builds a collections template with an optional blank tax id", () => {
    const headers = importTemplateHeaders({ mode: "collections" });
    const csv = buildImportTemplateCsv({ mode: "collections" });
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(headers).toContain("CNIC or NTN");
    expect(autoMapHeaders(parsed.headers).filter(Boolean)).toHaveLength(headers.length);
    const taxIndex = parsed.headers.indexOf("CNIC or NTN");
    expect(parsed.rows[0]?.[taxIndex]).toBe("");
    expect(importTemplateFilename({ mode: "collections" })).toBe("collections-import-template.csv");
  });

  it("builds a valid sale invoice import template", () => {
    const csv = buildImportTemplateCsv({ mode: "document", type: "sale_invoice" });
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(validateImportHeaders(parsed.headers, "sale_invoice")).toBe(true);
    expect(importTemplateFilename({ mode: "document", type: "sale_invoice" })).toBe(
      "sale-invoice-import-template.csv",
    );
  });

  it("builds a valid recurring plans template with required and optional columns", () => {
    const headers = importTemplateHeaders({ mode: "recurring_plans" });
    const csv = buildImportTemplateCsv({ mode: "recurring_plans" });
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(headers).toContain("Customer name");
    expect(headers).toContain("Start date");
    expect(headers).toContain("Billing day");
    expect(autoMapRecurringHeaders(parsed.headers).filter(Boolean)).toHaveLength(headers.length);
    const endDateIndex = parsed.headers.indexOf("End date");
    expect(parsed.rows[0]?.[endDateIndex]).toBe("");
    expect(importTemplateFilename({ mode: "recurring_plans" })).toBe(
      "recurring-plans-import-template.csv",
    );
  });
});
