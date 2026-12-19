import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ read: vi.fn(), update: vi.fn(), log: vi.fn(), validate: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { document: { findUnique: m.read, update: m.update }, fbrSubmissionLog: { count: vi.fn(async () => 0), create: m.log } } }));
vi.mock("@/lib/fbr-api", () => ({ getFbrAdapter: vi.fn(), buildDemoFbrQrPayload: vi.fn(), callFbrValidate: m.validate, callFbrPostOnly: m.post, FbrSimulator: class {}, FbrApiAdapter: class {} }));
vi.mock("@/lib/fbr-config", () => ({
  getFbrConfig: vi.fn(async () => ({ environment: "production", useSimulator: false })),
  getActiveFbrToken: vi.fn(async () => "test"),
  shouldUseLiveFbrApi: () => true,
  isSandboxEnvironment: () => false,
  parseAssignedScenarios: () => [],
}));
vi.mock("@/lib/fbr-refdata", () => ({ listFbrUoms: vi.fn(async () => []) }));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForSession: vi.fn(async () => ({ name: "Seller", ntn: "2248264", address: "Lahore", province: "Punjab" })) }));
vi.mock("@/lib/fbr-scenario-buyer-sync", () => ({ syncDocumentScenarioBuyer: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(async () => null) }));
vi.mock("@/lib/fbr-validation", () => ({ validateFbrDocument: () => [], validateFbrPayload: () => [], formatValidationErrors: () => "invalid" }));
vi.mock("@/lib/fbr-payload", () => ({ assembleFbrInvoicePayload: vi.fn(async () => ({ items: [] })), serializeFbrPayload: JSON.stringify, fbrBuyerRegNo: () => "", fbrInvoiceType: () => "Sale Invoice", normalizeFbrRegNo: (value: string) => value }));
import { fiscalizeInvoice } from "@/lib/fbr";

beforeEach(() => {
  vi.clearAllMocks();
  m.read.mockResolvedValue({ id: "invoice", number: "SI-1", type: "sale_invoice", status: "posted", fbrStatus: "draft", cancelled: false, lines: [], partyId: null });
  m.validate.mockResolvedValue({ valid: true, body: { validationResponse: { statusCode: "00" } }, httpStatus: 200 });
  m.post.mockResolvedValue({ ok: true, invoiceNumber: "FBR-1", body: {}, httpStatus: 200 });
});

describe("FBR transport recovery", () => {
  it("records a validation transport failure as retryable because no post was sent", async () => {
    m.validate.mockRejectedValue(new Error("Gateway unavailable"));
    expect(await fiscalizeInvoice("invoice")).toMatchObject({ status: "failed", message: expect.stringContaining("Gateway unavailable") });
    expect(m.validate).toHaveBeenCalledWith(expect.anything(), "production");
    expect(m.post).not.toHaveBeenCalled();
    expect(m.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ fbrStatus: "failed" }) }));
    expect(m.log).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ httpStatus: 0, responsePayload: expect.stringContaining("validate") }) }));
  });
  it("keeps uncertain post outcomes pending and records reconciliation guidance", async () => {
    m.post.mockRejectedValue(new Error("Connection lost"));
    expect(await fiscalizeInvoice("invoice")).toMatchObject({ status: "failed", message: expect.stringMatching(/portal/i) });
    expect(m.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ fbrStatus: "pending" }) }));
    expect(m.log).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ httpStatus: 0, responsePayload: expect.stringContaining("unknown") }) }));
  });
  it("rejects pending submissions at the service boundary to prevent duplicate posting", async () => {
    m.read.mockResolvedValue({ id: "invoice", fbrStatus: "pending", cancelled: false });
    await expect(fiscalizeInvoice("invoice", "retry")).rejects.toThrow(/pending/i);
    expect(m.validate).not.toHaveBeenCalled();
    expect(m.post).not.toHaveBeenCalled();
  });

  it("clears stale sandbox metadata and uses production PRAL when tenant is production", async () => {
    m.read.mockResolvedValue({
      id: "invoice",
      number: "SI-1",
      type: "sale_invoice",
      status: "posted",
      fbrStatus: "draft",
      cancelled: false,
      fbrEnvironment: "sandbox",
      scenarioId: "SN018",
      lines: [],
      partyId: null,
    });
    await fiscalizeInvoice("invoice");
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ fbrEnvironment: "production", scenarioId: "" }),
      }),
    );
    expect(m.validate).toHaveBeenCalledWith(expect.anything(), "production");
  });
});
