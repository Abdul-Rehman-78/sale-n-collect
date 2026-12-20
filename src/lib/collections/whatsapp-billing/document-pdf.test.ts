import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ html: "" }));

const memory = vi.hoisted(() => ({
  invoices: [] as Record<string, unknown>[],
  lines: [] as Record<string, unknown>[],
  receivables: [] as Record<string, unknown>[],
  templates: [] as Record<string, unknown>[],
  settings: [] as { tenantId: string; key: string; value: string }[],
}));

function matches(row: Record<string, unknown>, where?: Record<string, unknown>): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (value && typeof value === "object" && "in" in value) {
      return (value as { in: unknown[] }).in.includes(row[key]);
    }
    return row[key] === value;
  });
}

vi.mock("@/lib/invoice-pdf-chromium", () => ({
  renderHtmlToPdf: async (html: string) => {
    captured.html = html;
    return Buffer.from("%PDF-collection-template");
  },
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForTenant: async () => ({
    name: "Amekit Sales and Collect",
    address: "Company profile address",
    phone: "03000000000",
    email: "profile@example.com",
  }),
}));

vi.mock("@/lib/db", () => ({
  db: {
    collectionInvoice: {
      findFirst: async (opts?: { where?: Record<string, unknown> }) =>
        memory.invoices.find((row) => matches(row, opts?.where)) ?? null,
      findMany: async (opts?: { where?: Record<string, unknown> }) =>
        memory.invoices.filter((row) => matches(row, opts?.where)),
    },
    collectionInvoiceLine: {
      findMany: async (opts?: { where?: Record<string, unknown> }) =>
        memory.lines.filter((row) => matches(row, opts?.where)),
    },
    collectionTemplate: {
      findFirst: async (opts?: { where?: Record<string, unknown> }) =>
        memory.templates.find((row) => matches(row, opts?.where)) ?? null,
      findMany: async (opts?: { where?: Record<string, unknown> }) =>
        memory.templates.filter((row) => matches(row, opts?.where)),
    },
    receivable: {
      findFirst: async (opts?: { where?: Record<string, unknown> }) =>
        memory.receivables.find((row) => matches(row, opts?.where)) ?? null,
    },
    appSetting: {
      findFirst: async (opts?: { where?: { tenantId?: string; key?: string } }) =>
        memory.settings.find((row) => row.tenantId === opts?.where?.tenantId && row.key === opts?.where?.key) ?? null,
    },
  },
}));

import { listSendableInvoiceTemplates } from "@/lib/collections/print-data";
import { SYSTEM_COLLECTION_TEMPLATES } from "@/lib/collections/templates";
import { loadBillingDocumentPdf } from "./document-pdf";

const document = {
  invoiceId: null as string | null,
  documentNumber: "RCV-2026-000339",
  documentLabel: "Payment request",
  filename: "RCV-2026-000339_Noor_Solutions_Pvt_Ltd.pdf",
};

beforeEach(() => {
  captured.html = "";
  memory.invoices = [];
  memory.lines = [];
  memory.templates = [];
  memory.receivables = [{
    id: "rcv",
    tenantId: "tenant-a",
    referenceNo: "RCV-2026-000339",
    partyName: "Noor Solutions (Pvt) Ltd",
    contactName: "",
    description: "Consulting",
    invoiceDate: null,
    dueDate: "2026-09-25",
    taxId: "",
    amountTotal: 5000,
    amountPaid: 0,
    deletedAt: null,
  }];
  memory.settings = [{
    tenantId: "tenant-a",
    key: "collections_template_custom_v1",
    value: JSON.stringify({
      v: 2,
      branding: {
        logoDataUrl: "data:image/png;base64,AAAA",
        address: "Customization address",
        phone: "03335556677",
        secondaryPhone: "03334445566",
        footerText: "Shared footer",
      },
      titles: { standard: "STANDARD TITLE", claim: "CLAIM TITLE" },
    }),
  }];
});

describe("WhatsApp billing collection invoice PDF", () => {
  it("does not send a stand-in PDF when the receivable has no collection invoice", async () => {
    const result = await loadBillingDocumentPdf({
      tenantId: "tenant-a",
      receivableId: "rcv",
      partyName: "Noor Solutions (Pvt) Ltd",
      documentNumber: document.documentNumber,
      documentDate: "Not available",
      companyName: "Amekit Sales and Collect",
      totalAmount: "Rs 5,000",
      dueDate: "25 Sept 2026",
      balanceAmount: "Rs 5,000",
      document,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("Generate the collection invoice on Pending Cash List first.");
  });

  it("refuses a PDF when the company default exists but the receivable has no invoice", async () => {
    memory.templates.push({
      id: "tpl-claim",
      tenantId: "tenant-a",
      type: "claim",
      layoutConfig: JSON.stringify({ showQtyRate: false, footerText: "ignored until branding" }),
      isDefault: true,
      isActive: true,
    });
    memory.settings[0]!.value = JSON.stringify({
      v: 2,
      branding: {
        logoDataUrl: "",
        address: "Claim address",
        phone: "",
        secondaryPhone: "",
        footerText: "Claim footer",
      },
      titles: { "tpl-claim": "EMPLOYEE CLAIM" },
    });

    const result = await loadBillingDocumentPdf({
      tenantId: "tenant-a",
      receivableId: "rcv",
      partyName: "Noor Solutions (Pvt) Ltd",
      documentNumber: document.documentNumber,
      documentDate: "Not available",
      companyName: "Amekit Sales and Collect",
      totalAmount: "Rs 5,000",
      dueDate: "25 Sept 2026",
      balanceAmount: "Rs 5,000",
      document,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("Generate the collection invoice on Pending Cash List first.");
  });

  it("prints the stored collection invoice instead of a receivable stand-in", async () => {
    memory.invoices.push({
      id: "inv-1",
      tenantId: "tenant-a",
      invoiceNo: "COL-77",
      receivableId: "rcv",
      templateId: "payment_request",
      type: "payment_request",
      partyName: "Noor Solutions (Pvt) Ltd",
      issueDate: "2026-09-01",
      dueDate: "2026-09-25",
      subtotal: 5000,
      tax: 0,
      total: 5000,
      version: 1,
      status: "final",
    });
    memory.lines.push({
      invoiceId: "inv-1",
      receivableId: "rcv",
      description: "Stored line",
      qty: 1,
      rate: 5000,
      amount: 5000,
    });

    const result = await loadBillingDocumentPdf({
      tenantId: "tenant-a",
      receivableId: "rcv",
      partyName: "Noor Solutions (Pvt) Ltd",
      documentNumber: "COL-77",
      documentDate: "01 Sept 2026",
      companyName: "Amekit Sales and Collect",
      totalAmount: "Rs 5,000",
      dueDate: "25 Sept 2026",
      balanceAmount: "Rs 5,000",
      document: { ...document, invoiceId: "inv-1", documentNumber: "COL-77", documentLabel: "Collection invoice" },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.documentLabel).toBe("Collection invoice");
    expect(captured.html).toContain("COL-77");
    expect(captured.html).toContain("Stored line");
    expect(captured.html).toContain("PAYMENT REQUEST");
    expect(captured.html).not.toContain("<th>Party</th>");
  });

  it("does not render a chosen structure when the receivable has no collection invoice", async () => {
    const result = await loadBillingDocumentPdf({
      tenantId: "tenant-a",
      receivableId: "rcv",
      partyName: "Noor Solutions (Pvt) Ltd",
      documentNumber: document.documentNumber,
      documentDate: "Not available",
      companyName: "Amekit Sales and Collect",
      totalAmount: "Rs 5,000",
      dueDate: "25 Sept 2026",
      balanceAmount: "Rs 5,000",
      document,
      invoiceTemplateId: "claim",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("Generate the collection invoice on Pending Cash List first.");
  });

  it("uses the chosen structure even when a stored invoice used another one", async () => {
    memory.invoices.push({
      id: "inv-1",
      tenantId: "tenant-a",
      invoiceNo: "COL-77",
      receivableId: "rcv",
      templateId: "payment_request",
      type: "payment_request",
      partyName: "Noor Solutions (Pvt) Ltd",
      issueDate: "2026-09-01",
      dueDate: "2026-09-25",
      subtotal: 5000,
      tax: 0,
      total: 5000,
      version: 1,
      status: "final",
    });
    memory.lines.push({
      invoiceId: "inv-1",
      receivableId: "rcv",
      description: "Stored line",
      qty: 1,
      rate: 5000,
      amount: 5000,
    });

    const result = await loadBillingDocumentPdf({
      tenantId: "tenant-a",
      receivableId: "rcv",
      partyName: "Noor Solutions (Pvt) Ltd",
      documentNumber: "COL-77",
      documentDate: "01 Sept 2026",
      companyName: "Amekit Sales and Collect",
      totalAmount: "Rs 5,000",
      dueDate: "25 Sept 2026",
      balanceAmount: "Rs 5,000",
      document: { ...document, invoiceId: "inv-1", documentNumber: "COL-77", documentLabel: "Collection invoice" },
      invoiceTemplateId: "proforma",
    });

    expect(result.ok).toBe(true);
    expect(captured.html).toContain("COL-77");
    expect(captured.html).toContain("Stored line");
    expect(captured.html).toContain("PROFORMA INVOICE");
    expect(captured.html).not.toContain("PAYMENT REQUEST");
  });

  it("rejects an invoice template that is not in the collection module", async () => {
    const result = await loadBillingDocumentPdf({
      tenantId: "tenant-a",
      receivableId: "rcv",
      partyName: "Noor Solutions (Pvt) Ltd",
      documentNumber: document.documentNumber,
      documentDate: "Not available",
      companyName: "Amekit Sales and Collect",
      totalAmount: "Rs 5,000",
      dueDate: "25 Sept 2026",
      balanceAmount: "Rs 5,000",
      document,
      invoiceTemplateId: "not-a-template",
    });
    expect(result).toEqual({ ok: false, error: "Choose an invoice template." });
  });

  it("offers every collection invoice structure plus active company templates", async () => {
    memory.templates.push(
      { id: "custom-1", tenantId: "tenant-a", name: "Site claim", type: "claim", isActive: true, isDefault: false },
      { id: "custom-off", tenantId: "tenant-a", name: "Retired", type: "standard", isActive: false, isDefault: false },
    );
    const rows = await listSendableInvoiceTemplates("tenant-a");
    // Sales structures appear only when their Sales template is selected for the company (this fixture grants
    // only the standard sales invoice), so the electricity, rental and backup bills are not offered here.
    const notSelectedAtSales = new Set(["Electricity Bill", "Monthly Rental Bill", "Backup Generation Bill"]);
    expect(rows.map((row) => row.name)).toEqual([
      ...SYSTEM_COLLECTION_TEMPLATES.map((template) => template.name).filter((name) => !notSelectedAtSales.has(name)),
      "Site claim",
    ]);
    expect(rows.some((row) => row.name === "Retired")).toBe(false);
  });

  it("returns the collection invoice error when rendering fails", async () => {
    memory.invoices.push({
      id: "inv-1",
      tenantId: "tenant-a",
      invoiceNo: "COL-77",
      receivableId: "rcv",
      templateId: "payment_request",
      type: "payment_request",
      partyName: "Noor Solutions (Pvt) Ltd",
      issueDate: "2026-09-01",
      dueDate: "2026-09-25",
      subtotal: 5000,
      tax: 0,
      total: 5000,
      version: 1,
      status: "final",
    });
    memory.lines.push({ invoiceId: "inv-1", receivableId: "rcv", description: "Stored line", qty: 1, rate: 5000, amount: 5000 });
    const pdf = await import("@/lib/invoice-pdf-chromium");
    vi.spyOn(pdf, "renderHtmlToPdf").mockRejectedValueOnce(new Error("chromium down"));
    const result = await loadBillingDocumentPdf({
      tenantId: "tenant-a",
      receivableId: "rcv",
      partyName: "Noor Solutions (Pvt) Ltd",
      documentNumber: document.documentNumber,
      documentDate: "Not available",
      companyName: "Amekit Sales and Collect",
      totalAmount: "Rs 5,000",
      dueDate: "25 Sept 2026",
      balanceAmount: "Rs 5,000",
      document: { ...document, invoiceId: "inv-1", documentNumber: "COL-77", documentLabel: "Collection invoice" },
    });
    expect(result).toEqual({ ok: false, error: "Could not generate the collection invoice PDF. Please retry. (Ref: Error)" });
  });
});
