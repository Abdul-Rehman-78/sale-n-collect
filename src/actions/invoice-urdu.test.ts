import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  documentFind: vi.fn(),
  partyFind: vi.fn(),
  lineUpdate: vi.fn(),
  partyUpdate: vi.fn(),
  permissions: { keys: new Set<string>(), isSuperadminBypass: false },
}));

vi.mock("@/lib/llm/resolve-display-urdu", () => ({
  resolveDisplayUrdu: mocks.resolve,
}));

vi.mock("@/lib/llm/urdu-phrase-cache", () => ({
  getCachedUrduPhrase: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({ permissions: mocks.permissions, user: { id: "u1" } }),
  guardPermission: () => undefined,
}));

vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: async () => "tenant-a",
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    document: { findUnique: mocks.documentFind },
    party: { findFirst: mocks.partyFind, update: mocks.partyUpdate },
    documentLine: { update: mocks.lineUpdate },
  },
}));

import { ensurePrintedLineUrdu, translateInvoiceUrdu } from "@/actions/invoice-urdu";

const baseDoc = {
  id: "doc-1",
  tenantId: "tenant-a",
  type: "sale_invoice",
  status: "posted",
  partyId: "party-1",
  lines: [
    {
      id: "line-1",
      description: "Steel pipe",
      descriptionUr: "",
      itemCode: "",
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.permissions.keys = new Set(["sales.sale_invoice.update", "sales.sale_invoice.print"]);
  mocks.documentFind.mockResolvedValue(baseDoc);
  mocks.partyFind.mockResolvedValue({
    id: "party-1",
    tenantId: "tenant-a",
    name: "Zain Traders",
    nameUr: "",
  });
  mocks.resolve.mockImplementation(async (_tenant: string, english: string, kind: string) => {
    if (kind === "party") return { text: "زین ٹریڈرز", source: "llm" };
    if (english === "Steel pipe") return { text: "سٹیل پائپ", source: "llm" };
    return { text: "", source: "none" };
  });
  mocks.lineUpdate.mockResolvedValue({});
  mocks.partyUpdate.mockResolvedValue({});
});

describe("ensurePrintedLineUrdu", () => {
  it("writes line descriptionUr and does not update the party", async () => {
    const result = await ensurePrintedLineUrdu("doc-1");
    expect(result.lineUrduById).toEqual({ "line-1": "سٹیل پائپ" });
    expect(result.buyerDisplayUrdu).toBe("زین ٹریڈرز");
    expect(mocks.lineUpdate).toHaveBeenCalledWith({
      where: { id: "line-1" },
      data: { descriptionUr: "سٹیل پائپ" },
    });
    expect(mocks.partyUpdate).not.toHaveBeenCalled();
  });

  it("soft-fails when the LLM returns provider error (English print still allowed)", async () => {
    mocks.resolve.mockResolvedValue({ text: "", source: "none", code: "PROVIDER_ERROR" });
    const result = await ensurePrintedLineUrdu("doc-1");
    expect(result.lineUrduById).toEqual({});
    expect(result.buyerDisplayUrdu).toBeUndefined();
    expect(mocks.lineUpdate).not.toHaveBeenCalled();
  });

  it("skips further LLM calls after provider error on the first line", async () => {
    mocks.documentFind.mockResolvedValue({
      ...baseDoc,
      lines: [
        { id: "line-1", description: "Steel pipe", descriptionUr: "", itemCode: "" },
        { id: "line-2", description: "Ceiling fan", descriptionUr: "", itemCode: "" },
      ],
    });
    mocks.partyFind.mockResolvedValue({
      id: "party-1",
      tenantId: "tenant-a",
      name: "Zain Traders",
      nameUr: "زین ٹریڈرز",
    });
    mocks.resolve.mockResolvedValueOnce({ text: "", source: "none", code: "PROVIDER_ERROR" });

    const result = await ensurePrintedLineUrdu("doc-1");
    expect(result.lineUrduById).toEqual({});
    expect(mocks.resolve).toHaveBeenCalledTimes(1);
    expect(mocks.resolve).toHaveBeenCalledWith("tenant-a", "Steel pipe", "item");
  });
});

describe("translateInvoiceUrdu", () => {
  it("writes line Urdu and party nameUr", async () => {
    const result = await translateInvoiceUrdu("doc-1");
    expect(result).toMatchObject({ ok: true, linesFilled: 1, partyFilled: true });
    expect(mocks.partyUpdate).toHaveBeenCalledWith({
      where: { id: "party-1" },
      data: { nameUr: "زین ٹریڈرز" },
    });
  });

  it("returns a soft error when nothing could be filled and the limit is hit", async () => {
    mocks.resolve.mockResolvedValue({ text: "", source: "none", code: "LIMIT" });
    const result = await translateInvoiceUrdu("doc-1");
    expect(result).toMatchObject({ ok: false, code: "INVALID" });
    expect(mocks.lineUpdate).not.toHaveBeenCalled();
    expect(mocks.partyUpdate).not.toHaveBeenCalled();
  });
});
