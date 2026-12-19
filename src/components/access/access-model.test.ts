import { describe, expect, it } from "vitest";
import { PERMISSION_CATALOG } from "@/lib/permissions/catalog";
import { normalizeOrgPermissionPatch } from "@/lib/permissions/org-update-rules";
import { normalizeUserAccessPatch, userAccessMap } from "@/lib/permissions/user-access";
import { PRESETS, buildModules, presetValue } from "./access-model";

const mapFor = (id: Parameters<typeof presetValue>[0]) => Object.fromEntries(PERMISSION_CATALOG.map((entry) => [entry.key, presetValue(id, entry)]));

describe("workflow access presets", () => {
  it("Manager replaces Full access and grants every feature", () => {
    expect(PRESETS.map((preset) => preset.label)).not.toContain("Full access");
    expect(Object.values(mapFor("manager")).every(Boolean)).toBe(true);
  });
  it("Initiator posts and prepares credits without approving or applying", () => {
    const map = normalizeUserAccessPatch(userAccessMap("admin", []), mapFor("initiator"));
    expect(map["sales.sale_invoice.create"]).toBe(true);
    expect(map["sales.sale_invoice.post"]).toBe(true);
    expect(map["sales.sale_invoice.approve_fiscalize"]).toBe(false);
    expect(map["sales.sale_invoice.fiscalize"]).toBe(false);
    expect(map["collections.bank_statement.prepare"]).toBe(true);
    expect(map["collections.bank_statement.apply"]).toBe(false);
    expect(map["collections.payment.confirm"]).toBe(false);
    expect(map["settings.access.manage"]).toBe(false);
  });
  it("Post/Review is focused on existing invoices", () => {
    const map = mapFor("post-review");
    expect(map["sales.sale_invoice.approve_fiscalize"]).toBe(true);
    expect(map["sales.sale_invoice.fiscalize"]).toBe(true);
    expect(map["sales.sale_invoice.create"]).toBe(false);
    expect(map["collections.bank_statement.upload"]).toBe(false);
  });
  it("Finance can apply collections but cannot alter or approve sale invoices", () => {
    const map = mapFor("finance");
    for (const action of ["view", "print", "export"]) expect(map[`sales.sale_invoice.${action}`]).toBe(true);
    for (const action of ["create", "update", "post", "fiscalize", "approve_fiscalize"]) expect(map[`sales.sale_invoice.${action}`]).toBe(false);
    expect(map["collections.bank_statement.apply"]).toBe(true);
    expect(map["collections.payment.confirm"]).toBe(true);
    expect(map["collections.bank_statement.upload"]).toBe(false);
  });
});

describe("maintain module matrix consolidation", () => {
  it("omits inventory as a separate module and renders maintain with 4 rows and 16 entries", () => {
    const modules = buildModules();
    expect(modules.some((m) => m.id === "inventory")).toBe(false);
    const maintain = modules.find((m) => m.id === "maintain");
    expect(maintain).toBeDefined();
    expect(maintain!.rows.map((r) => r.feature.view.label)).toEqual([
      "Clients",
      "Vendors",
      "Items/Products",
      "Add/Edit Inventory",
    ]);
    expect(maintain!.entries).toHaveLength(16);
  });

  it("pairs inventory.add.view with save to catalog and CSV import in org and user patches", () => {
    const orgOn = normalizeOrgPermissionPatch({}, { "inventory.add.view": true });
    expect(orgOn["inventory.add.create"]).toBe(true);
    expect(orgOn["inventory.csv_import.view"]).toBe(true);

    const orgOff = normalizeOrgPermissionPatch(orgOn, { "inventory.add.view": false });
    expect(orgOff["inventory.add.create"]).toBe(false);
    expect(orgOff["inventory.csv_import.view"]).toBe(false);

    const userOff = normalizeUserAccessPatch(userAccessMap("admin", []), { "inventory.add.view": false });
    expect(userOff["inventory.add.create"]).toBe(false);
    expect(userOff["inventory.csv_import.view"]).toBe(false);
  });
});
