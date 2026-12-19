import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "@/lib/permissions/catalog";

const {
  requireSessionPermissionsMock,
  currentTenantIdMock,
  documentFindManyMock,
  partyFindManyMock,
  itemFindManyMock,
  receivableFindManyMock,
  companyFindManyMock,
  whatsappAccessMock,
  whatsappSbMock,
  loadFbrHsReferenceRowsMock,
} = vi.hoisted(() => ({
  requireSessionPermissionsMock: vi.fn(),
  currentTenantIdMock: vi.fn(),
  documentFindManyMock: vi.fn(),
  partyFindManyMock: vi.fn(),
  itemFindManyMock: vi.fn(),
  receivableFindManyMock: vi.fn(),
  companyFindManyMock: vi.fn(),
  whatsappAccessMock: vi.fn(),
  whatsappSbMock: vi.fn(),
  loadFbrHsReferenceRowsMock: vi.fn(),
}));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: requireSessionPermissionsMock,
}));

vi.mock("@/lib/tenant-scope", () => ({
  PLATFORM_TENANT: "platform",
  currentTenantId: currentTenantIdMock,
  runUnscoped: <T>(fn: () => Promise<T>) => fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    document: { findMany: documentFindManyMock },
    party: { findMany: partyFindManyMock },
    item: { findMany: itemFindManyMock },
    receivable: { findMany: receivableFindManyMock },
    company: { findMany: companyFindManyMock },
  },
}));

vi.mock("@/lib/whatsapp/inbox/server", () => ({
  access: whatsappAccessMock,
  sb: whatsappSbMock,
}));

vi.mock("@/lib/fbr-hs-reference", () => ({
  loadFbrHsReferenceRows: loadFbrHsReferenceRowsMock,
}));

import { GET } from "@/app/api/workspace/command-search/route";

function makePerms(keys: string[], isSuperadminBypass = false) {
  return {
    keys: new Set(keys as PermissionKey[]),
    isSuperadminBypass,
  };
}

describe("GET /api/workspace/command-search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentTenantIdMock.mockResolvedValue("t1");
    documentFindManyMock.mockResolvedValue([]);
    partyFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    receivableFindManyMock.mockResolvedValue([]);
    companyFindManyMock.mockResolvedValue([]);
    whatsappAccessMock.mockRejectedValue(new Error("not configured"));
    loadFbrHsReferenceRowsMock.mockResolvedValue([]);
  });

  it("returns 401 when session is unauthenticated", async () => {
    requireSessionPermissionsMock.mockRejectedValue(new Error("Unauthorized"));
    const res = await GET(new Request("http://localhost/api/workspace/command-search?q=acme"));
    expect(res.status).toBe(401);
  });

  it("short-circuits queries under 2 characters and page-only scopes without hitting DB", async () => {
    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u1", role: "admin", tenantId: "t1" },
      permissions: makePerms(["sales.sale_invoice.view"]),
    });

    const shortRes = await GET(new Request("http://localhost/api/workspace/command-search?q=a"));
    expect(shortRes.status).toBe(200);
    expect(await shortRes.json()).toMatchObject({ documents: [], parties: [], items: [] });

    const pageScopeRes = await GET(new Request("http://localhost/api/workspace/command-search?q=invoice&scope=pages"));
    expect(pageScopeRes.status).toBe(200);
    expect(documentFindManyMock).not.toHaveBeenCalled();
    expect(partyFindManyMock).not.toHaveBeenCalled();
  });

  it("enforces module permissions before querying entity tables", async () => {
    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u1", role: "staff", tenantId: "t1" },
      permissions: makePerms(["sales.sale_invoice.view"]),
    });

    documentFindManyMock.mockResolvedValue([
      {
        id: "doc1",
        type: "sale_invoice",
        number: "SI-0042",
        date: "2026-11-20",
        partyId: null,
        status: "posted",
        fbrStatus: "fiscalized",
        fbrEnvironment: "production",
        grandTotal: 177000,
        cancelled: false,
      },
    ]);

    const res = await GET(new Request("http://localhost/api/workspace/command-search?q=SI-0042"));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.documents).toHaveLength(1);
    expect(body.documents[0]).toMatchObject({ number: "SI-0042", canPrint: false });
    expect(itemFindManyMock).not.toHaveBeenCalled();
    expect(receivableFindManyMock).not.toHaveBeenCalled();
    expect(partyFindManyMock).not.toHaveBeenCalled();
  });

  it("hides sandbox documents and FBR sandbox buyers from company admin/staff, while showing them to superadmin", async () => {
    const docs = [
      {
        id: "prod-doc",
        type: "sale_invoice",
        number: "SI-0100",
        date: "2026-11-20",
        partyId: null,
        status: "posted",
        fbrStatus: "fiscalized",
        fbrEnvironment: "production",
        grandTotal: 50000,
        cancelled: false,
      },
      {
        id: "sb-doc",
        type: "sale_invoice",
        number: "SI-0101",
        date: "2026-11-20",
        partyId: null,
        status: "posted",
        fbrStatus: "fiscalized",
        fbrEnvironment: "sandbox",
        grandTotal: 10000,
        cancelled: false,
      },
    ];
    const parties = [
      {
        id: "p-real",
        kind: "customer",
        name: "Acme Trading Co.",
        ntn: "1234567",
        phone: "03001234567",
        email: "acme@example.com",
        cnic: "",
        registrationType: "Registered",
      },
      {
        id: "p-sb",
        kind: "customer",
        name: "FBR Sandbox Unregistered Buyer",
        ntn: "",
        phone: "0300-1234567",
        email: "",
        cnic: "",
        registrationType: "Unregistered",
      },
    ];

    documentFindManyMock.mockResolvedValue(docs);
    partyFindManyMock.mockResolvedValue(parties);

    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u-admin", role: "admin", tenantId: "t1" },
      permissions: makePerms(["sales.sale_invoice.view", "maintain.customers.view"]),
    });

    const adminRes = await GET(new Request("http://localhost/api/workspace/command-search?q=01"));
    const adminBody = await adminRes.json();
    expect(adminBody.documents.map((d: { id: string }) => d.id)).toEqual(["prod-doc"]);
    expect(adminBody.parties.map((p: { id: string }) => p.id)).toEqual(["p-real"]);

    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u-super", role: "superadmin", tenantId: "t1" },
      permissions: makePerms([], true),
    });

    const superRes = await GET(new Request("http://localhost/api/workspace/command-search?q=01"));
    const superBody = await superRes.json();
    expect(superBody.documents.map((d: { id: string }) => d.id)).toEqual(["prod-doc", "sb-doc"]);
    expect(superBody.parties.map((p: { id: string }) => p.id)).toEqual(["p-real", "p-sb"]);
  });

  it("enforces superadmin role in platform mode and excludes the platform tenant", async () => {
    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u-admin", role: "admin", tenantId: "t1" },
      permissions: makePerms([], false),
    });
    const forbidden = await GET(new Request("http://localhost/api/workspace/command-search?q=jadeed&mode=platform"));
    expect(forbidden.status).toBe(403);

    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u-super", role: "superadmin", tenantId: "platform" },
      permissions: makePerms([], true),
    });
    companyFindManyMock.mockResolvedValue([
      { id: "c0", tenantId: "platform", name: "Platform", ntn: "", email: "", active: true },
      { id: "c1", tenantId: "acme-co", name: "Acme Corp", ntn: "1122334", email: "hi@acme.pk", active: true },
    ]);

    const ok = await GET(new Request("http://localhost/api/workspace/command-search?q=acme&mode=platform"));
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.companies).toHaveLength(1);
    expect(body.companies[0]).toMatchObject({
      tenantId: "acme-co",
      href: "/superadmin/companies/acme-co",
    });
  });

  it("returns matching FBR HS tariff codes for hs queries", async () => {
    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u1", role: "admin", tenantId: "t1" },
      permissions: makePerms(["maintain.items.view"]),
    });
    loadFbrHsReferenceRowsMock.mockResolvedValue([
      { hsCode: "8504.4090", description: "Static converters and inverters" },
      { hsCode: "8504.2100", description: "Liquid dielectric transformers" },
      { hsCode: "3923.1000", description: "Plastic boxes and cases" },
    ]);

    const res = await GET(new Request("http://localhost/api/workspace/command-search?q=hs%208504"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.hsCodes).toHaveLength(2);
    expect(body.hsCodes[0].hsCode).toMatch(/^8504/);
  });

  it("short-circuits ERP searches when no acting tenant is selected", async () => {
    currentTenantIdMock.mockResolvedValue(null);
    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u-super", role: "superadmin", tenantId: "platform" },
      permissions: makePerms([], true),
    });

    const res = await GET(new Request("http://localhost/api/workspace/command-search?q=acme"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ documents: [], parties: [], items: [] });
    expect(documentFindManyMock).not.toHaveBeenCalled();
    expect(partyFindManyMock).not.toHaveBeenCalled();
  });

  it("short-circuits platform mode when scope is not companies or all", async () => {
    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u-super", role: "superadmin", tenantId: "platform" },
      permissions: makePerms([], true),
    });

    const res = await GET(new Request("http://localhost/api/workspace/command-search?q=acme&mode=platform&scope=documents"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ companies: [] });
    expect(companyFindManyMock).not.toHaveBeenCalled();
  });

  it("uses higher take headroom for non-superadmins, excludes opening_balance, and searches duplicate party rows", async () => {
    requireSessionPermissionsMock.mockResolvedValue({
      user: { id: "u1", role: "admin", tenantId: "t1" },
      permissions: makePerms(["sales.sale_invoice.view", "maintain.opening_balance.view", "maintain.customers.view"]),
    });

    partyFindManyMock.mockResolvedValue([
      {
        id: "p1",
        kind: "customer",
        name: "Acme Trading Co.",
        ntn: "1234567",
        phone: "",
        email: "",
        cnic: "",
        registrationType: "Registered",
      },
      {
        id: "p2",
        kind: "customer",
        name: "Acme Trading Co.",
        ntn: "1234567",
        phone: "",
        email: "",
        cnic: "",
        registrationType: "Registered",
      },
    ]);

    documentFindManyMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "doc-from-dup",
          type: "sale_invoice",
          number: "SI-0200",
          date: "2026-11-21",
          partyId: "p2",
          status: "posted",
          fbrStatus: "fiscalized",
          fbrEnvironment: "production",
          grandTotal: 45000,
          cancelled: false,
        },
      ]);

    const res = await GET(new Request("http://localhost/api/workspace/command-search?q=acme"));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.parties).toHaveLength(1);
    expect(body.documents).toHaveLength(1);
    expect(body.documents[0]).toMatchObject({ id: "doc-from-dup", partyName: "Acme Trading Co." });

    const directCall = documentFindManyMock.mock.calls[0]?.[0];
    expect(directCall.take).toBeGreaterThanOrEqual(25);
    expect(directCall.where.type.in).not.toContain("opening_balance");

    const partyDocCall = documentFindManyMock.mock.calls[1]?.[0];
    expect(partyDocCall.where.partyId.in).toEqual(["p1", "p2"]);
  });
});
