import { describe, expect, it } from "vitest";
import {
  defaultItemInput,
  validateItemInput,
  filterCatalogItems,
  matchPendingItem,
  catalogCsv,
  resolveItemsWorkspaceAccess,
  type WorkspaceCatalogItem,
} from "./items-workspace";
import type { Item } from "@/types/database";
import type { PermissionKey } from "@/lib/permissions/catalog";

const item = (id: string, name: string, changes: Partial<Item> = {}): WorkspaceCatalogItem => ({
  id,
  tenantId: "company",
  name,
  sku: id,
  barcode: "",
  hsCode: "8414.5110",
  uomId: "pieces",
  taxRate: 18,
  saleRate: 390.0675,
  purchaseRate: 0,
  reorderLevel: 0,
  locationId: null,
  ...changes,
  nameUr: changes.nameUr ?? "",
});
const units = [{ id: "pieces", tenantId: "company", code: "PCS", name: "Pieces" }];

describe("catalog workspace behavior", () => {
  it("defaults to named Pieces units and allows zero tax and precise decimal prices", () => {
    const values = { ...defaultItemInput(units), name: "Steel pipe", saleRate: 390.0675, taxRate: 0 };
    expect(values.uomId).toBe("pieces");
    expect(validateItemInput(values)).toMatchObject({ ok: true, values: { saleRate: 390.0675, taxRate: 0 } });
  });
  it("accepts optional Urdu names up to 300 characters", () => {
    const values = { ...defaultItemInput(units), name: "Fan", nameUr: "پنکھا" };
    expect(validateItemInput(values)).toMatchObject({ ok: true, values: { nameUr: "پنکھا" } });
    expect(validateItemInput({ ...values, nameUr: "ا".repeat(301) })).toMatchObject({ ok: false });
  });
  it("rejects missing names/units, negative amounts, and nonfinite or out-of-range tax", () => {
    expect(validateItemInput(defaultItemInput([]))).toMatchObject({ ok: false, fields: { name: expect.any(String), uomId: expect.any(String) } });
    for (const taxRate of [-1, 101, Infinity, NaN]) expect(validateItemInput({ ...defaultItemInput(units), name: "Fan", taxRate })).toMatchObject({ ok: false });
    expect(validateItemInput({ ...defaultItemInput(units), name: "Fan", purchaseRate: -1 })).toMatchObject({ ok: false, fields: { purchaseRate: expect.any(String) } });
  });
  it("searches all catalog identities and combines missing-details and location filters", () => {
    const rows = [item("A", "Fan", { barcode: "89012", locationId: "warehouse" }), item("B", "Pipe", { hsCode: "", uomId: "orphan" })];
    expect(filterCatalogItems(rows, { query: "89012", quality: "all", location: "all" }, units).map(r => r.id)).toEqual(["A"]);
    expect(filterCatalogItems(rows, { query: "", quality: "missing", location: "unassigned" }, units).map(r => r.id)).toEqual(["B"]);
    expect(filterCatalogItems(rows, { query: "8414", quality: "all", location: "warehouse" }, units).map(r => r.id)).toEqual(["A"]);
  });
  it("distinguishes existing queue matches from conflicting SKUs without overwriting", () => {
    const rows = [item("FAN", "Ceiling fan")];
    expect(matchPendingItem({ name: " Ceiling Fan ", sku: "fan" }, rows).status).toBe("existing");
    expect(matchPendingItem({ name: "Other product", sku: "fan" }, rows).status).toBe("conflict");
    expect(matchPendingItem({ name: "Ceiling fan", sku: "FAN-B" }, rows).status).toBe("new");
    expect(matchPendingItem({ name: "New item", sku: "" }, rows).status).toBe("new");
    expect(matchPendingItem({ name: "New item", sku: "MISC" }, [item("MISC", "Miscellaneous")]).status).toBe("new");
  });
  it("exports readable units, precise amounts, quoted text and neutralized formulas", () => {
    const csv = catalogCsv([item("A", '=HYPERLINK("bad")')], units, []);
    expect(csv).toContain("Pieces"); expect(csv).toContain("390.0675"); expect(csv).toContain("'=HYPERLINK");
  });
  it("gates catalog, locations, and bulk actions behind maintain.items permissions", () => {
    const access = (keys: string[]) => resolveItemsWorkspaceAccess({ keys: new Set(keys as PermissionKey[]), isSuperadminBypass: false });
    expect(access(["maintain.items.view"])).toMatchObject({ catalogView: true, locationsView: true, bulkView: false, bulkUpdate: false, queueUpdate: false, locationCreate: false, locationUpdate: false });
    expect(access(["maintain.items.view", "maintain.items.bulk_update"])).toMatchObject({ catalogView: true, bulkView: true, bulkUpdate: true, queueUpdate: true });
    expect(access(["maintain.items.view", "maintain.items.create", "maintain.items.update"])).toMatchObject({ catalogView: true, locationCreate: true, locationUpdate: true });
    expect(access(["maintain.items.update", "maintain.items.bulk_update"])).toMatchObject({ catalogView: false, locationsView: false, bulkView: false, itemUpdate: false, bulkUpdate: false });
  });
});
