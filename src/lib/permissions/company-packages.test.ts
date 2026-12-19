import { describe, expect, it } from "vitest";
import { PERMISSION_CATALOG } from "./catalog";
import { companyPackagePolicies, detectCompanyPackage } from "./company-packages";
import { normalizeOrgPermissionPatch } from "./org-update-rules";

describe("company packages", () => {
  it("gives Basic operational access without Collections, WhatsApp or unrelated modules", () => {
    const p = companyPackagePolicies("basic", { inbox: true, billing: true });
    for (const key of ["main.dashboard.view", "settings.profile.view", "sales.sale_invoice.post", "purchases.purchase_invoice.post", "inventory.add.create", "inventory.csv_import.view", "maintain.items.create", "maintain.items.bulk_update", "maintain.customers.create", "maintain.vendors.create"]) expect(p[key], key).toBe(true);
    for (const key of ["collections.view", "whatsapp.inbox.view", "collections.whatsapp.view", "main.ai.view"]) expect(p[key], key).toBe(false);
    expect(Object.keys(p)).toHaveLength(PERMISSION_CATALOG.length);
  });
  it.each([false, true])("keeps Premium WhatsApp options independent (inbox=%s)", (inbox) => {
    for (const billing of [false, true]) {
      const p = companyPackagePolicies("premium", { inbox, billing });
      expect(p["collections.view"]).toBe(true);
      expect(p["collections.manage"]).toBe(true);
      expect(p["whatsapp.inbox.send"]).toBe(inbox);
      expect(p["collections.whatsapp.send"]).toBe(billing);
      expect(p["collections.whatsapp.automate"]).toBe(billing);
      expect(normalizeOrgPermissionPatch({}, p)).toEqual(p);
      expect(detectCompanyPackage(p)).toBe("premium");
    }
  });
  it("replaces Premium access when switching to Basic and detects manual overrides", () => {
    const next = normalizeOrgPermissionPatch(companyPackagePolicies("premium", { inbox: true, billing: true }), companyPackagePolicies("basic"));
    expect(next).toEqual(companyPackagePolicies("basic"));
    expect(detectCompanyPackage(next)).toBe("basic");
    expect(detectCompanyPackage({ ...next, "main.ai.view": true })).toBe("custom");
  });
});
