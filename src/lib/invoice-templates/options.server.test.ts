import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: vi.fn(async () => "tenant-a") }));
const matrixMock = vi.fn();
vi.mock("@/lib/templates/service", () => ({ getTenantTemplateMatrix: (...args: unknown[]) => matrixMock(...args) }));

import { loadSaleInvoiceTemplateOptions } from "@/lib/invoice-templates/options.server";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";

function entry(id: string, name: string, granted: boolean) {
  return {
    granted,
    template: { id, name, description: "", isActive: true, channel: "invoice", module: "sales" },
    effectiveDefinition: {},
  };
}

describe("loadSaleInvoiceTemplateOptions grants", () => {
  beforeEach(() => matrixMock.mockReset());

  it("hides the standard invoice when the company's grant is off, and makes the first granted type the default", async () => {
    matrixMock.mockResolvedValue([
      entry(STANDARD_INVOICE_TEMPLATE_ID, "Standard FBR Tax Invoice", false),
      entry(UTILITY_BILL_TEMPLATE_ID, "Electricity Backup Generation Bill", true),
      entry(RENTAL_BILL_TEMPLATE_ID, "Monthly Rental Bill", true),
    ]);
    const options = await loadSaleInvoiceTemplateOptions();
    expect(options.map((o) => o.id)).toEqual([UTILITY_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID]);
    expect(options[0].isDefault).toBe(true);
    expect(options[1].isDefault).toBe(false);
  });

  it("lists the standard invoice first and as default when it is granted", async () => {
    matrixMock.mockResolvedValue([
      entry(STANDARD_INVOICE_TEMPLATE_ID, "Standard FBR Tax Invoice", true),
      entry(UTILITY_BILL_TEMPLATE_ID, "Electricity Backup Generation Bill", true),
    ]);
    const options = await loadSaleInvoiceTemplateOptions();
    expect(options.map((o) => o.id)).toEqual([STANDARD_INVOICE_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID]);
    expect(options[0].isDefault).toBe(true);
    expect(options[1].isDefault).toBe(false);
  });
});
