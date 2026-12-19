import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { appUser: { findUnique: m.user, update: m.update } } }));
vi.mock("@/lib/tenant-scope", () => ({ runUnscoped: (fn: () => unknown) => fn() }));

import { performSetCompanyUserTags } from "./company-user-mutations";

beforeEach(() => vi.resetAllMocks());
describe("company-scoped user tags", () => {
  it.each(["admin", "staff"])("updates descriptive fields only for a company %s", async (role) => {
    m.user.mockResolvedValue({ id: "user", tenantId: "company", role });
    expect(await performSetCompanyUserTags("company", "user", { department: "Finance", roleTags: ["Reviewer"] })).toEqual({ ok: true });
    expect(m.update).toHaveBeenCalledWith({ where: { id: "user" }, data: { department: "Finance", roleTags: ["Reviewer"] } });
  });
  it("rejects cross-company and platform targets without writes", async () => {
    for (const user of [{ id: "user", tenantId: "another", role: "admin" }, { id: "user", tenantId: "company", role: "superadmin" }]) {
      m.user.mockResolvedValue(user);
      expect(await performSetCompanyUserTags("company", "user", {})).toMatchObject({ ok: false });
    }
    expect(m.update).not.toHaveBeenCalled();
  });
  it("supports clearing all metadata", async () => {
    m.user.mockResolvedValue({ id: "user", tenantId: "company", role: "staff" });
    expect(await performSetCompanyUserTags("company", "user", {})).toEqual({ ok: true });
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({ data: { department: "", roleTags: [] } }));
  });
});
