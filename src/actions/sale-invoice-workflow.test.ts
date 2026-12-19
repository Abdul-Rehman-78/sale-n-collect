import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  document: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() }, financialYear: vi.fn(), miscItem: vi.fn(async () => ({ id: "misc" })),
  deleteLines: vi.fn(), party: vi.fn(), fiscalize: vi.fn(), revalidate: vi.fn(), ensureCatalog: vi.fn(), buyer: vi.fn(), audit: vi.fn(), config: vi.fn(), guard: vi.fn(), printTemplate: vi.fn(),
  nextNumber: vi.fn(async () => "PO-0016"),
  importType: "purchase_invoice",
}));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("@/lib/db", () => ({ db: { document: m.document, purchaseDocumentImport: { findFirst: vi.fn(async () => ({ id: "import-a", tenantId: "tenant-a", documentType: m.importType, extractionStatus: "needs_review", documentId: null })) }, documentLine: { deleteMany: m.deleteLines }, party: { findFirst: m.party, findUnique: m.party }, item: { findFirst: m.miscItem, findMany: vi.fn(async ({ where }: { where?: { id?: { in?: string[] } } }) => (where?.id?.in ?? []).map((id) => ({ id }))) }, location: { findFirst: vi.fn(async () => ({ id: "loc-a" })) }, financialYear: { findFirst: m.financialYear }, fiscalizeApproval: { findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []), updateManyReturning: vi.fn(async () => []) } } }));
vi.mock("@/lib/permissions/session-guard", () => ({ requireSessionPermissions: vi.fn(async () => ({ user: { id: "user-a", role: "admin" }, permissions: { keys: new Set(), isSuperadminBypass: true } })), guardPermission: m.guard }));
vi.mock("@/lib/permissions", async () => ({ ...(await import("@/lib/permissions/document-actions")), PermissionDeniedError: class extends Error {} }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: vi.fn(async () => "tenant-a") }));
// New standard invoices now need the company's template grant; these tests run as a granted company.
vi.mock("@/lib/templates/service", async () => ({
  ...(await vi.importActual<typeof import("@/lib/templates/service")>("@/lib/templates/service")),
  isTemplateGrantedForTenant: vi.fn(async () => true),
}));
vi.mock("@/lib/posting", () => ({
  nextNumber: m.nextNumber,
  applyStock: vi.fn(),
  postLedger: vi.fn(),
  repostDocument: vi.fn(),
  commitDocumentPost: vi.fn(async () => {
    if (stored) stored.status = "posted";
  }),
  replaceDocumentPost: vi.fn(async () => {
    if (stored) stored.status = "posted";
  }),
  audit: m.audit,
  lineTotals: (lines: { amount: number; taxRate: number }[]) => ({ subtotal: lines.reduce((n, l) => n + l.amount, 0), taxAmount: 0, grandTotal: lines.reduce((n, l) => n + l.amount, 0) }),
}));
vi.mock("@/lib/fbr", () => ({ fiscalizeInvoice: m.fiscalize, processFbrQueue: vi.fn() }));
vi.mock("@/lib/fbr-config", () => ({ getFbrConfig: m.config, isSandboxEnvironment: (config: { environment: string }) => config.environment !== "production" }));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForSession: vi.fn(async () => ({ name: "Seller", ntn: "2248264", address: "Lahore", province: "Punjab" })) }));
vi.mock("@/actions/fbr-scenario-buyers", () => ({ ensureFbrScenarioBuyer: m.buyer }));
vi.mock("@/lib/catalog-items", () => ({ ensureCatalogItem: m.ensureCatalog, findCatalogItemByName: vi.fn(), resolveExistingCatalogItemId: vi.fn() }));
vi.mock("@/lib/invoice-catalog-sync", () => ({ isInvoiceCatalogSyncPaused: vi.fn(async () => false), queuePendingInvoiceCatalogItem: vi.fn() }));
vi.mock("@/lib/invoice-print-template-store", () => ({ setDocumentPrintTemplateId: m.printTemplate, setDefaultPrintTemplateId: vi.fn() }));

import { cancelSaleInvoice, reviewSaleInvoice, saveDocument, submitSaleInvoiceToFbr } from "@/actions/documents";

const line = { itemId: "item-a", itemCode: "SKU", description: "Fan", uomCode: "pcs", qty: 1, rate: 100, taxRate: 18, hsCode: "8414.5110", saleType: "Goods at Standard Rate (default)", rateDesc: "18%" };
const input = { type: "sale_invoice", partyId: "party-a", date: "2026-10-06", lines: [line], action: "fiscalize" as const };
let stored: Record<string, unknown> | null;

beforeEach(() => {
  vi.clearAllMocks();
  stored = null;
  m.importType = "purchase_invoice";
  m.nextNumber.mockResolvedValue("SI-0099");
  // saveDocument reads `.id` from ensureCatalogItem for typed lines; the real call always returns an item.
  m.ensureCatalog.mockResolvedValue({ id: "item-a" });
  m.financialYear.mockResolvedValue({ id: "new-current-year" });
  m.config.mockResolvedValue({ environment: "production" });
  m.party.mockImplementation(async (args?: { where?: { kind?: string } }) => ({
    id: "party-a",
    tenantId: "tenant-a",
    kind: args?.where?.kind || "customer",
    name: "Customer",
    ntn: "2046004",
    cnic: "",
    registrationType: "Registered",
    address: "Karachi",
    province: "Sindh",
  }));
  m.document.findFirst.mockImplementation(async () => stored);
  m.document.findUnique.mockImplementation(async () => stored);
  m.document.create.mockImplementation(async ({ data }) => { stored = { ...data, id: "saved-id", tenantId: "tenant-a", cancelled: false, lines: data.lines.create }; return stored; });
  m.document.update.mockImplementation(async ({ data }) => { stored = { ...stored, ...data, ...(data.lines ? { lines: data.lines.create } : {}) }; return stored; });
  m.fiscalize.mockImplementation(async () => { if (stored) stored.fbrStatus = "failed"; return { status: "failed", message: "HS rejected" }; });
});

describe("sale invoice server workflow", () => {
  it.each(["historical-year", null])("preserves an existing document's financial-year assignment (%s) after current selection changes", async (fyId) => {
    stored = { id: "saved-id", tenantId: "tenant-a", type: "sale_invoice", number: "SI-0099", status: "draft", fbrStatus: "draft", fyId, cancelled: false };
    expect(await saveDocument({ ...input, id: "saved-id", action: "draft" })).toMatchObject({ ok: true });
    expect(stored?.fyId).toBe(fyId);
  });
  it("assigns the current year only to a newly created document", async () => {
    expect(await saveDocument({ ...input, action: "draft" })).toMatchObject({ ok: true });
    expect(stored?.fyId).toBe("new-current-year");
  });
  it("updates a posted invoice without reloading its financial year or the miscellaneous catalog item", async () => {
    stored = { id: "saved-id", tenantId: "tenant-a", type: "sale_invoice", number: "SI-0099", status: "posted", fbrStatus: "draft", fyId: "historical-year", cancelled: false };
    expect(await saveDocument({ ...input, id: "saved-id", action: "update" })).toMatchObject({ ok: true });
    expect(stored?.fyId).toBe("historical-year");
    expect(m.financialYear).not.toHaveBeenCalled();
    expect(m.miscItem).not.toHaveBeenCalled();
    expect(m.audit).toHaveBeenCalled();
  });
  it("validates a posted invoice update before changing the document", async () => {
    stored = { id: "saved-id", tenantId: "tenant-a", type: "sale_invoice", number: "SI-0099", status: "posted", fbrStatus: "draft", cancelled: false };
    expect(await saveDocument({ ...input, id: "saved-id", action: "update", partyId: "" })).toMatchObject({ ok: false });
    expect(m.document.update).not.toHaveBeenCalled();
  });
  it("reviews without saving, creating catalog items, syncing buyers, or calling PRAL", async () => {
    expect(await reviewSaleInvoice(input)).toMatchObject({ ok: true, issues: [] });
    expect(m.document.create).not.toHaveBeenCalled();
    expect(m.document.update).not.toHaveBeenCalled();
    expect(m.ensureCatalog).not.toHaveBeenCalled();
    expect(m.buyer).not.toHaveBeenCalled();
    expect(m.fiscalize).not.toHaveBeenCalled();
  });
  it("requires FBR fields for FBR completion, but permits Post only without HS", async () => {
    const noHs = { ...input, lines: [{ ...line, hsCode: "" }] };
    expect(await reviewSaleInvoice(noHs)).toMatchObject({ ok: false, issues: [expect.objectContaining({ field: "hsCode", lineIndex: 0 })] });
    expect(await reviewSaleInvoice({ ...noHs, action: "post" })).toMatchObject({ ok: true, issues: [] });
    expect(await saveDocument(noHs)).toMatchObject({ ok: false, issues: [expect.objectContaining({ field: "hsCode" })] });
    expect(m.document.create).not.toHaveBeenCalled();
  });
  it("returns persisted invoice identity and refreshes affected paths after FBR rejection", async () => {
    expect(await saveDocument(input)).toMatchObject({ ok: false, message: "HS rejected", document: { id: "saved-id", number: "SI-0099", status: "posted", fbrStatus: "failed" } });
    expect(m.document.create).toHaveBeenCalledTimes(1);
    expect(m.revalidate).toHaveBeenCalledWith("/docs/sale_invoice/SI-0099");
    expect(m.revalidate).toHaveBeenCalledWith("/docs/sale_invoice");
  });
  it("allows a draft without a customer and blocks locked updates before line deletion", async () => {
    expect(await saveDocument({ ...input, partyId: "", action: "draft" })).toMatchObject({ ok: true });
    stored = { ...stored, status: "posted", fbrStatus: "fiscalized" };
    expect(await saveDocument({ ...input, id: "saved-id", action: "update" })).toMatchObject({ ok: false });
    expect(m.deleteLines).not.toHaveBeenCalled();
  });
  it("cancels by ID without replacing lines and rejects fiscalized cancellation", async () => {
    stored = { id: "saved-id", type: "sale_invoice", number: "SI-0099", status: "posted", fbrStatus: "draft", cancelled: false, lines: [line] };
    expect(await cancelSaleInvoice("saved-id")).toMatchObject({ ok: true });
    expect(m.deleteLines).not.toHaveBeenCalled();
    expect(m.document.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ cancelled: true }) }));
    m.document.update.mockClear();
    stored = { ...stored, cancelled: false, status: "posted", fbrStatus: "fiscalized" };
    expect(await cancelSaleInvoice("saved-id")).toMatchObject({ ok: false });
    expect(m.document.update).not.toHaveBeenCalled();
  });
  it("submits the saved invoice without serializing editor lines and never re-submits fiscalized invoices", async () => {
    stored = { id: "saved-id", type: "sale_invoice", number: "SI-0099", status: "posted", fbrStatus: "draft", cancelled: false, lines: [line] };
    expect(await submitSaleInvoiceToFbr("saved-id")).toMatchObject({ ok: false, document: { id: "saved-id" } });
    expect(m.deleteLines).not.toHaveBeenCalled();
    m.fiscalize.mockClear();
    stored = { ...stored, fbrStatus: "fiscalized" };
    expect(await submitSaleInvoiceToFbr("saved-id")).toMatchObject({ ok: false });
    expect(m.fiscalize).not.toHaveBeenCalled();
  });
  it("ignores stale sandbox identifiers in production and authorizes review actions", async () => {
    expect(await reviewSaleInvoice({ ...input, scenarioId: "SN002" })).toMatchObject({ ok: true });
    expect(m.buyer).not.toHaveBeenCalled();
    expect(m.guard).toHaveBeenCalledWith("sales.sale_invoice.fiscalize", expect.anything());
  });
  it("clears a production scenario by storing null scenarioId", async () => {
    expect(await saveDocument({ ...input, scenarioId: "SN002", partyId: "", action: "draft" })).toMatchObject({ ok: true });
    expect(m.document.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ scenarioId: "" }) }));
  });
  it("rejects stale completion of a posted invoice before replacing lines", async () => {
    stored = { id: "saved-id", type: "sale_invoice", number: "SI-0099", status: "posted", fbrStatus: "draft", cancelled: false };
    for (const action of ["post", "fiscalize", "offline"] as const) {
      expect(await saveDocument({ ...input, id: "saved-id", action })).toMatchObject({ ok: false });
      expect(await reviewSaleInvoice({ ...input, id: "saved-id", action })).toMatchObject({ ok: false });
    }
    expect(m.deleteLines).not.toHaveBeenCalled();
    expect(m.document.update).not.toHaveBeenCalled();
  });
  it("requires an existing customer even for Post only", async () => {
    m.party.mockResolvedValue(null);
    expect(await saveDocument({ ...input, action: "post" })).toMatchObject({ ok: false, issues: [expect.objectContaining({ field: "partyId" })] });
    expect(m.document.create).not.toHaveBeenCalled();
  });
  it("revalidates post requests after review and rejects an invalid customer before saving", async () => {
    const post = { ...input, action: "post" as const };
    expect(await reviewSaleInvoice(post)).toMatchObject({ ok: true });
    m.party.mockResolvedValue(null);
    expect(await saveDocument(post)).toMatchObject({ ok: false, issues: [expect.objectContaining({ field: "partyId" })] });
    expect(m.document.create).not.toHaveBeenCalled();
    expect(m.fiscalize).not.toHaveBeenCalled();
  });
  it("posts without sending to FBR and retains the selected print template and audit event", async () => {
    expect(await saveDocument({ ...input, action: "post", printFormatId: "template-a" })).toMatchObject({ ok: true, id: "saved-id" });
    expect(stored?.status).toBe("posted");
    expect(m.printTemplate).toHaveBeenCalledWith("saved-id", "template-a");
    expect(m.audit).toHaveBeenCalledWith("document", "saved-id", "post");
    expect(m.fiscalize).not.toHaveBeenCalled();
  });
  it("preserves the selected print template when posting succeeds but FBR rejects", async () => {
    expect(await saveDocument({ ...input, printFormatId: "template-a" })).toMatchObject({ ok: false, document: { status: "posted" } });
    expect(m.printTemplate).toHaveBeenCalledWith("saved-id", "template-a");
    expect(m.audit).toHaveBeenCalledWith("document", "saved-id", "fiscalize");
  });
  it("returns the allocated invoice identity when child insertion fails after its header is saved", async () => {
    m.document.create.mockImplementationOnce(async ({ data }) => { stored = { ...data, id: data.id, tenantId: "tenant-a", cancelled: false, lines: [] }; throw new Error("Line insert failed"); });
    const result = await saveDocument({ ...input, action: "draft" });
    expect(result).toMatchObject({ ok: false, message: "Line insert failed", inputsSaved: false, document: { id: expect.any(String), number: "SI-0099", status: "draft" } });
  });
  it("retains edited HS, sale type, and exempt zero tax when saving a sandbox invoice", async () => {
    m.config.mockResolvedValue({ environment: "sandbox" });
    const edited = { ...line, hsCode: "0101.2100", saleType: "Exempt Goods", taxRate: 0, rateDesc: "Exempt" };
    expect(await saveDocument({ ...input, scenarioId: "SN001", lines: [edited], action: "draft" })).toMatchObject({ ok: true });
    expect(stored?.lines).toMatchObject([edited]);
  });
  it("stores zero tax for non-tax invoices even with a taxable sandbox fixture", async () => {
    m.config.mockResolvedValue({ environment: "sandbox" });
    expect(await saveDocument({ ...input, type: "sale_invoice_nontax", scenarioId: "SN001", action: "draft" })).toMatchObject({ ok: true });
    expect(stored?.lines).toMatchObject([{ taxRate: 0, rateDesc: "0%" }]);
  });
  it("persists descriptionUr on draft line rows", async () => {
    const urduLine = { ...line, descriptionUr: "پنکھا" };
    expect(await saveDocument({ ...input, lines: [urduLine], action: "draft" })).toMatchObject({ ok: true });
    expect(stored?.lines).toMatchObject([expect.objectContaining({ description: "Fan", descriptionUr: "پنکھا" })]);
  });
});

describe("Purchase Order draft validation", () => {
  beforeEach(() => {
    m.nextNumber.mockResolvedValue("PO-0016");
  });

  const orderLine = { itemId: "item-a", itemCode: "SKU", description: "Steel bolt", uomCode: "pcs", qty: 2, rate: 100, taxRate: 18, hsCode: "" };
  const order = { type: "purchase_order", partyId: "party-a", lines: [orderLine], discount: 0, taxOn: true, action: "draft" as const };

  it.each([
    ["missing vendor", { partyId: "" }, "po_draft_vendor"],
    ["initial blank line", { lines: [{ ...orderLine, description: "", rate: 0 }] }, "po_draft_description"],
    ["additional blank line", { lines: [orderLine, { ...orderLine, description: "", rate: 0 }] }, "po_draft_description"],
    ["invalid quantity", { lines: [{ ...orderLine, qty: 0 }] }, "po_draft_qty"],
    ["invalid rate", { lines: [{ ...orderLine, rate: Number.NaN }] }, "po_draft_rate"],
    ["zero total", { lines: [{ ...orderLine, rate: 0, taxRate: 0 }] }, "po_draft_total"],
    ["discount reduces total to zero", { discount: 236 }, "po_draft_total"],
  ])("rejects %s without creating or updating a document or allocating a number", async (_label, patch, code) => {
    const result = await saveDocument({ ...order, ...patch } as typeof order);
    expect(result).toMatchObject({ ok: false, issues: [expect.objectContaining({ code })] });
    expect(m.document.create).not.toHaveBeenCalled();
    expect(m.document.update).not.toHaveBeenCalled();
    expect(m.nextNumber).not.toHaveBeenCalled();
  });

  it("saves a positive order that has an additional zero-rate line", async () => {
    const result = await saveDocument({
      ...order,
      lines: [orderLine, { ...orderLine, description: "Free sample", qty: 1, rate: 0 }],
    });
    expect(result).toMatchObject({ ok: true, type: "purchase_order", number: "PO-0016" });
    expect(m.document.create).toHaveBeenCalledTimes(1);
    expect(m.nextNumber).toHaveBeenCalledTimes(1);
  });

  it("allows an existing empty draft to be corrected and saved", async () => {
    stored = { id: "po-a", tenantId: "tenant-a", type: "purchase_order", number: "PO-0015", status: "draft", fbrStatus: "draft", cancelled: false, lines: [] };
    const result = await saveDocument({ ...order, id: "po-a" });
    expect(result).toMatchObject({ ok: true, id: "po-a", number: "PO-0015" });
    expect(m.document.create).not.toHaveBeenCalled();
    expect(m.document.update).toHaveBeenCalledTimes(1);
  });

  it("keeps zero-total purchase invoice drafts outside the Purchase Order rule", async () => {
    const result = await saveDocument({
      ...order,
      type: "purchase_invoice",
      partyId: "",
      lines: [{ ...orderLine, rate: 0, taxRate: 0 }],
    });
    expect(result).toMatchObject({ ok: true, type: "purchase_invoice" });
  });
});


describe("purchase import creation identity", () => {
  const purchase = { ...input, type: "purchase_invoice", action: "draft" as const, sourceImportId: "import-a" };
  it("reuses the existing draft after an import link failure", async () => {
    m.document.create.mockImplementation(async ({ data }) => { stored = { ...data, id: data.id, tenantId: "tenant-a", lines: data.lines.create }; return stored; });
    const first = await saveDocument(purchase);
    expect(first).toMatchObject({ ok: true });
    expect(await saveDocument(purchase)).toEqual(first);
    expect(m.document.create).toHaveBeenCalledTimes(1);
    expect(m.document.update).not.toHaveBeenCalled();
  });
  it("uses one database identity for overlapping creation attempts", async () => {
    m.document.create.mockImplementation(async ({ data }) => {
      if (stored) throw new Error("duplicate key");
      stored = { ...data, id: data.id, tenantId: "tenant-a", lines: data.lines.create };
      return stored;
    });
    const results = await Promise.all([saveDocument(purchase), saveDocument(purchase)]);
    expect(results[0]).toMatchObject({ ok: true });
    expect(results[1]).toEqual(results[0]);
    expect(new Set(m.document.create.mock.calls.map(([args]) => args.data.id)).size).toBe(1);
  });
  it("creates a sale invoice draft from a sales import with the sales permission", async () => {
    m.importType = "sale_invoice";
    const sale = { ...input, type: "sale_invoice" as const, action: "draft" as const, sourceImportId: "import-a" };
    expect(await saveDocument(sale)).toMatchObject({ ok: true });
    expect(m.guard).toHaveBeenCalledWith("sales.import.create", expect.anything());
    expect(m.guard).not.toHaveBeenCalledWith("purchases.import.create", expect.anything());
  });
  it("creates quotation, order, and challan drafts from a sales import", async () => {
    for (const type of ["sale_quotation", "sale_order", "delivery_challan"] as const) {
      stored = null;
      m.importType = type;
      // Sales quotations need a WhatsApp contact, a described service and a positive amount (validateReceivableForm).
      const quotationConfig = type === "sale_quotation"
        ? JSON.stringify({ contactPhone: "03001234567", dueDate: "2026-12-31", table: { columns: [{ name: "Item", bold: true }, { name: "Description", bold: true }, { name: "Amount", bold: true }], rows: [["Fan", "Ceiling fan", "1000"]] } })
        : undefined;
      expect(await saveDocument({ ...input, type, action: "draft", sourceImportId: "import-a", quotationConfig })).toMatchObject({ ok: true });
    }
  });
  it("rejects a sales draft when the import row is a purchase invoice", async () => {
    expect(await saveDocument({ ...input, action: "draft", sourceImportId: "import-a" })).toMatchObject({ ok: false, message: "Import record not found" });
    expect(m.document.create).not.toHaveBeenCalled();
  });
  it("retains the same identity when child persistence fails", async () => {
    m.document.create.mockImplementationOnce(async ({ data }) => { stored = { ...data, id: data.id, tenantId: "tenant-a", lines: [] }; throw new Error("Line insert failed"); });
    expect(await saveDocument(purchase)).toMatchObject({ ok: false, document: { id: expect.any(String) } });
    expect(await saveDocument(purchase)).toMatchObject({ ok: false, message: expect.stringMatching(/progress|draft/i) });
    expect(m.document.create).toHaveBeenCalledTimes(1);
  });
});
