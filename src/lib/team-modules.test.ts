import { describe, expect, it } from "vitest";
import { PERMISSION_CATALOG } from "@/lib/permissions/catalog";
import {
  allModuleIds,
  assignmentRowsForModules,
  isModuleGrantableKey,
  modulesOutsidePlan,
  normalizeAvailableModuleIds,
  orgPolicyPatchForModules,
  permissionKeysForModules,
} from "@/lib/team-modules";

describe("isModuleGrantableKey", () => {
  it("keeps team management and delete actions admin-only", () => {
    expect(isModuleGrantableKey("settings.users.invite")).toBe(false);
    expect(isModuleGrantableKey("settings.users.update")).toBe(false);
    expect(isModuleGrantableKey("sales.invoice.delete")).toBe(false);
  });

  it("allows ordinary view and action keys", () => {
    expect(isModuleGrantableKey("sales.invoice.view")).toBe(true);
    expect(isModuleGrantableKey("sales.invoice.create")).toBe(true);
  });
});

describe("permissionKeysForModules", () => {
  it("returns only keys from the requested groups", () => {
    const keys = permissionKeysForModules(["sales"]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key.startsWith("sales.")).toBe(true);
  });

  it("returns nothing for an empty module set", () => {
    expect(permissionKeysForModules([])).toEqual([]);
  });
});

describe("assignmentRowsForModules", () => {
  it("enables the chosen module and explicitly denies core keys outside it", () => {
    const rows = assignmentRowsForModules(["sales"]);
    const enabled = rows.filter((r) => r.enabled).map((r) => r.permissionKey);
    const denied = rows.filter((r) => !r.enabled).map((r) => r.permissionKey);

    expect(enabled.some((k) => k.startsWith("sales."))).toBe(true);
    // Purchases is a core module auto-granted to staff; with only sales chosen it must be denied.
    expect(denied.some((k) => k.startsWith("purchases."))).toBe(true);
    expect(enabled.some((k) => k.startsWith("purchases."))).toBe(false);
  });

  it("never enables team management or deletes, even when the module is chosen", () => {
    const rows = assignmentRowsForModules(["settings"]);
    const enabledKeys = rows.filter((r) => r.enabled).map((r) => r.permissionKey);
    expect(enabledKeys.some((k) => k.startsWith("settings.users."))).toBe(false);
    expect(enabledKeys.some((k) => k.endsWith(".delete"))).toBe(false);
  });

  it("keeps the dashboard baseline on for every module set", () => {
    const rows = assignmentRowsForModules([]);
    const dashboard = rows.find((r) => r.permissionKey === "main.dashboard.view");
    expect(dashboard?.enabled).toBe(true);
  });

  it("never emits duplicate keys", () => {
    const rows = assignmentRowsForModules(["sales", "purchases"]);
    const keys = rows.map((r) => r.permissionKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("modulesOutsidePlan", () => {
  it("reports requested modules the plan does not include", () => {
    expect(modulesOutsidePlan(["sales", "collections"], ["sales", "purchases"])).toEqual([
      "collections",
    ]);
  });

  it("is empty when every requested module is in the plan", () => {
    expect(modulesOutsidePlan(["sales"], ["sales"])).toEqual([]);
  });
});

describe("orgPolicyPatchForModules", () => {
  it("enables keys in plan modules and disables the rest", () => {
    const patch = orgPolicyPatchForModules(["sales"]);
    const salesKey = PERMISSION_CATALOG.find((e) => e.groupId === "sales")!.key as string;
    const purchasesKey = PERMISSION_CATALOG.find((e) => e.groupId === "purchases")!.key as string;
    expect(patch[salesKey]).toBe(true);
    expect(patch[purchasesKey]).toBe(false);
  });

  it("keeps team management on even when settings is not in the plan", () => {
    const patch = orgPolicyPatchForModules(["sales"]);
    expect(patch["settings.users.invite"]).toBe(true);
    expect(patch["settings.users.update"]).toBe(true);
  });

  it("excludes inventory from allModuleIds and enables all 16 maintain keys under maintain", () => {
    expect(allModuleIds()).not.toContain("inventory");
    const patch = orgPolicyPatchForModules(["maintain"]);
    const maintainEntries = PERMISSION_CATALOG.filter((e) => e.groupId === "maintain");
    expect(maintainEntries).toHaveLength(16);
    for (const entry of maintainEntries) {
      expect(patch[entry.key]).toBe(true);
    }
    expect(patch["inventory.add.view"]).toBe(true);
    expect(patch["inventory.add.create"]).toBe(true);
    expect(patch["inventory.csv_import.view"]).toBe(true);
  });

  it("normalizes legacy inventory and unavailable module ids", () => {
    expect(normalizeAvailableModuleIds(["inventory", "store", "sales", "maintain"])).toEqual([
      "maintain",
      "sales",
    ]);
  });
});
