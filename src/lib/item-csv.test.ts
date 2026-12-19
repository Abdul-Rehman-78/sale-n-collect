import { describe, expect, it } from "vitest";
import { serializeCsv } from "@/lib/csv/tabular-file";
import { catalogCsv } from "@/lib/items-workspace";
import type { Item, Location, Uom } from "@/types/database";
import {
  ITEM_CSV_HEADERS,
  buildItemCsvWrite,
  headersMatchItemCsv,
  parseItemCsvMatrix,
  parseItemCsvText,
  resolveItemCsvLayout,
} from "@/lib/item-csv";

const units: Uom[] = [{ id: "pcs", tenantId: "t", code: "PCS", name: "Pieces" }];
const locations: Location[] = [
  { id: "warehouse", tenantId: "t", name: "Warehouse", isDefault: true },
  { id: "shelf", tenantId: "t", name: "Shelf A", isDefault: false },
];

function item(partial: Partial<Item> & Pick<Item, "id" | "name" | "sku">): Item {
  return {
    tenantId: "t",
    barcode: "",
    hsCode: "",
    uomId: "pcs",
    taxRate: 18,
    saleRate: 0,
    purchaseRate: 0,
    reorderLevel: 0,
    locationId: "warehouse",
    ...partial,
  };
}

const access = { canCreate: true, canUpdate: true };
const slimLayout = resolveItemCsvLayout(ITEM_CSV_HEADERS)!;

describe("item CSV headers and catalog export", () => {
  it("rejects a mismatched header row", () => {
    const result = parseItemCsvMatrix(
      ["Column A", "Column B", "Column C"],
      [],
      { items: [], units, locations },
      access,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("SKU, Item details, Rate");
  });

  it("accepts legacy catalog export (10 columns)", () => {
    const items = [
      item({ id: "a", name: "Pipe", sku: "PIPE", saleRate: 390.0675, taxRate: 18 }),
    ];
    const csv = catalogCsv(items, units, locations);
    const parsed = parseItemCsvText(csv, { items, units, locations }, access);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(headersMatchItemCsv(ITEM_CSV_HEADERS)).toBe(true);
    expect(parsed.updateCount).toBe(1);
  });

  it("accepts alias header names in any column order", () => {
    const headers = ["Sale rate", "Name", "SKU"];
    expect(resolveItemCsvLayout(headers)).toEqual({ kind: "slim", sku: 2, details: 1, rate: 0 });
    const result = parseItemCsvMatrix(
      headers,
      [["1,234.50", "Pipe", "PIPE"]],
      { items: [item({ id: "a", name: "Pipe", sku: "PIPE", saleRate: 0 })], units, locations },
      access,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.writes[0]?.input.saleRate).toBe(1234.5);
  });
});

describe("item CSV row rules", () => {
  const baseItems = [
    item({ id: "fan", name: "Ceiling Fan", sku: "FAN", saleRate: 390.0675, taxRate: 18 }),
    item({ id: "misc", name: "Miscellaneous", sku: "MISC", saleRate: 0 }),
  ];

  it("parses rate with thousands separators on update", () => {
    const row = ["PIPE", "Pipe", "1,234.50"];
    const built = buildItemCsvWrite(row, { items: baseItems, units, locations }, slimLayout);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.write.input.saleRate).toBe(1234.5);
  });

  it("keeps stored sale rate when the rate cell is empty on update", () => {
    const row = ["FAN", "Ceiling Fan", ""];
    const built = buildItemCsvWrite(row, { items: baseItems, units, locations }, slimLayout);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.write.input.saleRate).toBe(390.0675);
  });

  it("stores explicit zero for sale rate", () => {
    const row = ["FAN", "Ceiling Fan", "0"];
    const built = buildItemCsvWrite(row, { items: baseItems, units, locations }, slimLayout);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.write.input.saleRate).toBe(0);
  });

  it("keeps tax and other fields on update", () => {
    const built = buildItemCsvWrite(
      ["FAN", "Ceiling Fan", ""],
      { items: baseItems, units, locations },
      slimLayout,
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.write.input.taxRate).toBe(18);
    expect(built.write.input.locationId).toBe("warehouse");
  });

  it("rejects misc SKU rows", () => {
    const misc = buildItemCsvWrite(
      ["misc", "Bad", ""],
      { items: baseItems, units, locations },
      slimLayout,
    );
    expect(misc.ok).toBe(false);
    if (misc.ok) return;
    expect(misc.reason).toBe("misc_sku");
  });

  it("updates by case-insensitive SKU and allows rename", () => {
    const built = buildItemCsvWrite(
      ["fan", "Table Fan", ""],
      { items: baseItems, units, locations },
      slimLayout,
    );
    expect(built).toMatchObject({
      ok: true,
      write: { action: "update", id: "fan", input: { name: "Table Fan", sku: "FAN" } },
    });
  });

  it("rejects the reserved MISC SKU", () => {
    const built = buildItemCsvWrite(
      ["MISC", "Miscellaneous", ""],
      { items: baseItems, units, locations },
      slimLayout,
    );
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.reason).toBe("misc_sku");
  });

  it("skips existing items in create-only inventory mode", () => {
    const result = parseItemCsvMatrix(
      ITEM_CSV_HEADERS as unknown as string[],
      [["FAN", "Ceiling Fan", "999"]],
      { items: baseItems, units, locations },
      { canCreate: true, canUpdate: false },
      { createOnly: true, inventoryCreate: true },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.writes).toHaveLength(0);
    expect(result.skipCount).toBe(1);
    expect(result.previewRows[0]).toMatchObject({
      status: "skipped",
      reason: "already_in_catalog",
    });
  });

  it("sets purchase rate from sale rate on inventory creates", () => {
    const result = parseItemCsvMatrix(
      ITEM_CSV_HEADERS as unknown as string[],
      [["", "Fresh stock", "250"]],
      { items: baseItems, units, locations },
      { canCreate: true, canUpdate: false },
      { createOnly: true, inventoryCreate: true },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.writes[0]?.input).toMatchObject({
      saleRate: 250,
      purchaseRate: 250,
    });
  });

  it("still upserts when create-only is off", () => {
    const result = parseItemCsvMatrix(
      ITEM_CSV_HEADERS as unknown as string[],
      [["FAN", "Ceiling Fan", "500"]],
      { items: baseItems, units, locations },
      access,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.updateCount).toBe(1);
    expect(result.writes[0]?.action).toBe("update");
  });

  it("creates with blank SKU input for server generation", () => {
    const built = buildItemCsvWrite(
      ["", "New item", "100"],
      { items: baseItems, units, locations },
      slimLayout,
    );
    expect(built).toMatchObject({
      ok: true,
      write: { action: "create", input: { sku: "", saleRate: 100, taxRate: 18 } },
    });
  });
});

describe("item CSV file guards", () => {
  it("fails duplicate SKU before any write", () => {
    const rows = [
      ["dup", "One", ""],
      ["DUP", "Two", ""],
    ];
    const result = parseItemCsvMatrix(ITEM_CSV_HEADERS as unknown as string[], rows, {
      items: [],
      units,
      locations,
    }, access);
    expect(result).toEqual({ ok: false, message: "Duplicate SKU in this file." });
  });

  it("does not require rows for items missing from the file", () => {
    const items = [
      item({ id: "a", name: "Stay", sku: "STAY", saleRate: 10 }),
      item({ id: "b", name: "Also stay", sku: "KEEP", saleRate: 20 }),
    ];
    const result = parseItemCsvMatrix(
      ITEM_CSV_HEADERS as unknown as string[],
      [["STAY", "Stay", ""]],
      { items, units, locations },
      access,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.writes).toHaveLength(1);
    expect(items).toHaveLength(2);
  });

  it("strips formula guards without keeping a leading apostrophe", () => {
    const csv = serializeCsv(ITEM_CSV_HEADERS as unknown as string[], [["NEW1", "=SUM(1)", "0"]]);
    const result = parseItemCsvText(csv, { items: [], units, locations }, access);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.writes[0]?.input.name).toBe("=SUM(1)");
  });

  it("rejects negative sale rates and over-length name or SKU during preview", () => {
    const result = parseItemCsvMatrix(
      ITEM_CSV_HEADERS as unknown as string[],
      [
        ["", "Negative price", "-50"],
        ["", "N".repeat(501), "100"],
        ["S".repeat(129), "Long SKU item", "100"],
      ],
      { items: [], units, locations },
      access,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.createCount).toBe(0);
    expect(result.skipCount).toBe(3);
    expect(result.previewRows[0]).toMatchObject({ status: "skipped", reason: "invalid_sale_rate" });
    expect(result.previewRows[1]).toMatchObject({ status: "skipped", reason: "invalid_field" });
    expect(result.previewRows[2]).toMatchObject({ status: "skipped", reason: "invalid_field" });
  });
});
