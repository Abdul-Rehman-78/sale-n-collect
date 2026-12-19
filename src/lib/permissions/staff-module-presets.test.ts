import { describe, expect, it } from "vitest";
import {
  isStaffModuleGroupEnabled,
  keysForStaffModulePreset,
  patchForStaffModuleGroup,
} from "@/lib/permissions/staff-module-presets";

describe("keysForStaffModulePreset", () => {
  const org = {
    "main.dashboard.view": true,
    "sales.sale_invoice.view": true,
    "purchases.import.view": true,
    "settings.profile.view": true,
    "hr.staff.view": true,
  };

  it("default includes dashboard, sales, purchases, and settings keys only", () => {
    const keys = keysForStaffModulePreset("default", org);
    expect(keys).toContain("main.dashboard.view");
    expect(keys).toContain("sales.sale_invoice.view");
    expect(keys).toContain("purchases.import.view");
    expect(keys).toContain("settings.profile.view");
    expect(keys).not.toContain("hr.staff.view");
  });

  it("all includes every org-enabled key", () => {
    const keys = keysForStaffModulePreset("all", org);
    expect(keys).toHaveLength(5);
  });

  it("patchForStaffModuleGroup toggles sales keys only", () => {
    const patch = patchForStaffModuleGroup("sales", false, org);
    expect(patch["sales.sale_invoice.view"]).toBe(false);
    expect(patch["main.dashboard.view"]).toBeUndefined();
  });

  it("isStaffModuleGroupEnabled requires every key in the group", () => {
    expect(
      isStaffModuleGroupEnabled(
        "sales",
        { "sales.sale_invoice.view": true, "sales.sale_invoice.create": false },
        { "sales.sale_invoice.view": true, "sales.sale_invoice.create": true },
      ),
    ).toBe(false);
  });
});
