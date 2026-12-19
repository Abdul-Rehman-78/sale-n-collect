import { describe, expect, it } from "vitest";
import { canViewPath } from "./routes";
import { filterNavGroupsForPermissions } from "./nav-filter";
import type { PermissionKey } from "./catalog";

describe("merged company workspace permissions", () => {
  it.each(["settings.company.view", "settings.financial_year.view", "settings.documents.view"])("allows the workspace with only %s", (key) => {
    const resolved = { keys: new Set([key as PermissionKey]), isSuperadminBypass: false };
    expect(canViewPath("/settings/company", resolved)).toBe(true);
    expect(filterNavGroupsForPermissions([{ items: [{ id: "company", title: "My Company", href: "/settings/company", icon: () => null }] }], resolved)[0]?.items).toHaveLength(1);
  });
  it("does not grant workspace access from an update key alone", () => {
    expect(canViewPath("/settings/company", { keys: new Set(["settings.company.update" as PermissionKey]), isSuperadminBypass: false })).toBe(false);
  });
  it("preserves unrelated route gates and superadmin bypass", () => {
    const empty = { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
    expect(canViewPath("/settings/approvals", empty)).toBe(false);
    expect(canViewPath("/settings/company", { ...empty, isSuperadminBypass: true })).toBe(true);
  });
});
