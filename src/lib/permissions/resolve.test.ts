import { describe, expect, it, vi, beforeEach } from "vitest";
import { resolvePermissions, type PermissionUser } from "@/lib/permissions/resolve";
import { companyPackagePolicies } from "@/lib/permissions/company-packages";

vi.mock("server-only", () => ({}));

const policySelect = vi.fn();
const assignmentSelect = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  getSupabase: () => ({
    from: (table: string) => {
      if (table === "OrgPermissionPolicy") {
        return { select: () => ({ eq: () => policySelect() }) };
      }
      if (table === "UserPermissionAssignment") {
        return { select: () => ({ eq: () => ({ eq: () => assignmentSelect() }) }) };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  }),
}));

describe("resolvePermissions", () => {
  beforeEach(() => {
    policySelect.mockReset();
    assignmentSelect.mockReset();
  });

  it.each(["basic", "premium"] as const)("enforces %s package optional access for company admins", async (plan) => {
    const policies = companyPackagePolicies(plan, { inbox: false, billing: true });
    policySelect.mockResolvedValue({ data: Object.entries(policies).map(([permissionKey, enabled]) => ({ permissionKey, enabled })), error: null });
    const result = await resolvePermissions({ id: "admin", role: "admin", tenantId: "company" });
    expect(result.keys.has("whatsapp.inbox.view" as never)).toBe(false);
    expect(result.keys.has("collections.view" as never)).toBe(plan === "premium");
    expect(result.keys.has("collections.whatsapp.send" as never)).toBe(plan === "premium");
    expect(result.keys.has("inventory.add.create" as never)).toBe(true);
    expect(result.keys.has("main.ai.view" as never)).toBe(false);
  });

  it("superadmin with acting company bypasses keys", async () => {
    const user: PermissionUser = {
      id: "sa",
      role: "superadmin",
      tenantId: "platform",
      actingTenantId: "acme",
    };
    const result = await resolvePermissions(user);
    expect(result.isSuperadminBypass).toBe(true);
    expect(result.keys.size).toBe(0);
    expect(policySelect).not.toHaveBeenCalled();
  });

  it("superadmin without acting company has no bypass", async () => {
    const user: PermissionUser = {
      id: "sa",
      role: "superadmin",
      tenantId: "platform",
      actingTenantId: null,
    };
    const result = await resolvePermissions(user);
    expect(result.isSuperadminBypass).toBe(false);
    expect(result.keys.size).toBe(0);
  });

  it("admin gets optional modules from org policy; core sales permissions stay on", async () => {
    policySelect.mockResolvedValue({
      data: [
        { permissionKey: "main.dashboard.view", enabled: true },
        { permissionKey: "sales.sale_invoice.post", enabled: false },
        { permissionKey: "main.ai.view", enabled: true },
      ],
      error: null,
    });

    const user: PermissionUser = {
      id: "a1",
      role: "admin",
      tenantId: "demo",
    };
    const result = await resolvePermissions(user);
    expect(result.keys.has("main.dashboard.view" as never)).toBe(true);
    expect(result.keys.has("sales.sale_invoice.post" as never)).toBe(true);
    expect(result.keys.has("main.ai.view" as never)).toBe(true);
  });

  it("staff needs assignment for non-core modules; core sales keys follow org default-on", async () => {
    policySelect.mockResolvedValue({
      data: [
        { permissionKey: "main.dashboard.view", enabled: true },
        { permissionKey: "sales.sale_invoice.view", enabled: true },
        { permissionKey: "sales.sale_invoice.post", enabled: true },
      ],
      error: null,
    });
    assignmentSelect.mockResolvedValue({
      data: [{ permissionKey: "main.dashboard.view", enabled: true }],
      error: null,
    });

    const user: PermissionUser = {
      id: "s1",
      role: "staff",
      tenantId: "demo",
    };
    const result = await resolvePermissions(user);
    expect(result.keys.has("main.dashboard.view" as never)).toBe(true);
    expect(result.keys.has("sales.sale_invoice.view" as never)).toBe(true);
    expect(result.keys.has("sales.sale_invoice.post" as never)).toBe(true);
    expect(result.keys.has("main.ai.view" as never)).toBe(false);
  });
});

describe("core module groups default-on", () => {
  beforeEach(() => {
    policySelect.mockReset();
    assignmentSelect.mockReset();
  });

  it("admin can use sales when the company has no org policy rows yet", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has("sales.sale_invoice.view" as never)).toBe(true);
    expect(result.keys.has("purchases.purchase_invoice.view" as never)).toBe(true);
    expect(result.keys.has("settings.company.view" as never)).toBe(true);
    expect(result.keys.has("main.ai.view" as never)).toBe(false);
  });

  it("admin receives document delete keys in core sales/purchases", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has("sales.sale_invoice.delete" as never)).toBe(true);
    expect(result.keys.has("purchases.purchase_order.delete" as never)).toBe(true);
  });

  it("staff does not auto-receive document delete without assignment", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(result.keys.has("sales.sale_invoice.delete" as never)).toBe(false);
    expect(result.keys.has("sales.sale_invoice.post" as never)).toBe(true);
  });

  it("staff receives document delete when explicitly assigned", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({
      data: [{ permissionKey: "sales.sale_quotation.delete", enabled: true }],
      error: null,
    });
    const result = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(result.keys.has("sales.sale_quotation.delete" as never)).toBe(true);
    expect(result.keys.has("sales.sale_invoice.delete" as never)).toBe(false);
  });

  it("admin keeps core modules when org rows were seeded off", async () => {
    policySelect.mockResolvedValue({
      data: [
        { permissionKey: "sales.sale_invoice.view", enabled: false },
        { permissionKey: "purchases.purchase_invoice.view", enabled: false },
      ],
      error: null,
    });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has("sales.sale_invoice.view" as never)).toBe(true);
    expect(result.keys.has("purchases.purchase_invoice.view" as never)).toBe(true);
    expect(result.keys.has("main.ai.view" as never)).toBe(false);
  });

  it("staff receives default-on module keys without assignment rows", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(result.keys.has("sales.sale_invoice.view" as never)).toBe(true);
    expect(result.keys.has("main.dashboard.view" as never)).toBe(true);
  });
});

describe("Quick entry save default-on key", () => {
  const SAVE = "inventory.add.create" as never;

  beforeEach(() => {
    policySelect.mockReset();
    assignmentSelect.mockReset();
  });

  it("admin can save to catalog when the company has no policy row yet", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has(SAVE)).toBe(true);
    expect(result.keys.has("inventory.add.view" as never)).toBe(true);
  });

  it("admin loses catalog save when the superadmin switches it off", async () => {
    policySelect.mockResolvedValue({
      data: [{ permissionKey: "inventory.add.create", enabled: false }],
      error: null,
    });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has(SAVE)).toBe(false);
  });

  it("staff without an assignment row can save when the org switch is on", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(result.keys.has(SAVE)).toBe(true);
  });
});

describe("FBR audit trail default-on key", () => {
  const AUDIT = "sales.fbr_audit_trail.view" as never;

  beforeEach(() => {
    policySelect.mockReset();
    assignmentSelect.mockReset();
  });

  it("admin keeps the audit trail when the company has no policy row yet", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has(AUDIT)).toBe(true);
  });

  it("admin loses the audit trail when the superadmin switches it off", async () => {
    policySelect.mockResolvedValue({
      data: [{ permissionKey: "sales.fbr_audit_trail.view", enabled: false }],
      error: null,
    });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has(AUDIT)).toBe(false);
  });

  it("staff without an assignment row follow the org switch", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({ data: [], error: null });
    const on = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(on.keys.has(AUDIT)).toBe(true);

    policySelect.mockResolvedValue({
      data: [{ permissionKey: "sales.fbr_audit_trail.view", enabled: false }],
      error: null,
    });
    const off = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(off.keys.has(AUDIT)).toBe(false);
  });

  it("staff explicit assignment false denies even when the org is on", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({
      data: [{ permissionKey: "sales.fbr_audit_trail.view", enabled: false }],
      error: null,
    });
    const result = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(result.keys.has(AUDIT)).toBe(false);
  });
});

describe("Company usage view permission", () => {
  const USAGE = "settings.usage.view" as never;

  beforeEach(() => {
    policySelect.mockReset();
    assignmentSelect.mockReset();
  });

  it("company admin receives settings.usage.view when no org policy row exists yet", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({ data: [], error: null });
    const result = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    expect(result.keys.has(USAGE)).toBe(true);
  });

  it("superadmin switching settings.usage.view off blocks both admins and assigned staff", async () => {
    policySelect.mockResolvedValue({
      data: [{ permissionKey: "settings.usage.view", enabled: false }],
      error: null,
    });
    assignmentSelect.mockResolvedValue({
      data: [{ permissionKey: "settings.usage.view", enabled: true }],
      error: null,
    });
    const admin = await resolvePermissions({ id: "a1", role: "admin", tenantId: "demo" });
    const staff = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(admin.keys.has(USAGE)).toBe(false);
    expect(staff.keys.has(USAGE)).toBe(false);
  });

  it("staff do not auto-receive settings.usage.view, and get it only when assigned", async () => {
    policySelect.mockResolvedValue({ data: [], error: null });
    assignmentSelect.mockResolvedValue({ data: [], error: null });
    const unassigned = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(unassigned.keys.has(USAGE)).toBe(false);

    assignmentSelect.mockResolvedValue({
      data: [{ permissionKey: "settings.usage.view", enabled: true }],
      error: null,
    });
    const assigned = await resolvePermissions({ id: "s1", role: "staff", tenantId: "demo" });
    expect(assigned.keys.has(USAGE)).toBe(true);
  });
});
