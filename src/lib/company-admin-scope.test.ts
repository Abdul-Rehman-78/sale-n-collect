import { describe, expect, it } from "vitest";
import {
  filterCompanyAdminRows,
  filterCompanyTeamRows,
  isCompanyAdminRole,
  isCompanyTeamRole,
  sortCompanyTeamRows,
  STAFF_MANAGED_BY_COMPANY_ADMIN,
  staffTargetRefusal,
} from "@/lib/company-admin-scope";

describe("company admin scope", () => {
  it("keeps only company admin rows for the superadmin list", () => {
    const rows = [
      { id: "a1", role: "admin" },
      { id: "s1", role: "staff" },
      { id: "a2", role: "admin" },
    ];
    expect(filterCompanyAdminRows(rows).map((row) => row.id)).toEqual(["a1", "a2"]);
  });

  it("refuses every non-admin target with the staff message", () => {
    expect(staffTargetRefusal("staff")).toBe(STAFF_MANAGED_BY_COMPANY_ADMIN);
    expect(staffTargetRefusal(undefined)).toBe(STAFF_MANAGED_BY_COMPANY_ADMIN);
    expect(staffTargetRefusal(null)).toBe(STAFF_MANAGED_BY_COMPANY_ADMIN);
  });

  it("allows admin targets", () => {
    expect(staffTargetRefusal("admin")).toBeNull();
    expect(isCompanyAdminRole("admin")).toBe(true);
    expect(isCompanyAdminRole("staff")).toBe(false);
  });

  it("identifies and filters company team roles (admin and staff only)", () => {
    expect(isCompanyTeamRole("admin")).toBe(true);
    expect(isCompanyTeamRole("staff")).toBe(true);
    expect(isCompanyTeamRole("superadmin")).toBe(false);
    expect(isCompanyTeamRole(undefined)).toBe(false);
    expect(isCompanyTeamRole(null)).toBe(false);

    const rows = [
      { id: "u1", role: "superadmin" },
      { id: "u2", role: "staff" },
      { id: "u3", role: "admin" },
      { id: "u4", role: "unknown" },
    ];
    expect(filterCompanyTeamRows(rows).map((row) => row.id)).toEqual(["u2", "u3"]);
  });

  it("sorts admins before staff and orders alphabetically by name or email within each role", () => {
    const rows = [
      { id: "s2", role: "staff", name: "Zain", email: "zain@example.com" },
      { id: "a2", role: "admin", name: "Bilal", email: "bilal@example.com" },
      { id: "s1", role: "staff", name: "", email: "ali@example.com" },
      { id: "a1", role: "admin", name: "Amina", email: "amina@example.com" },
    ];
    expect(sortCompanyTeamRows(rows).map((row) => row.id)).toEqual(["a1", "a2", "s1", "s2"]);
  });
});
