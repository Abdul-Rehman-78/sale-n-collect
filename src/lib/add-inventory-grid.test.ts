import { describe, expect, it } from "vitest";
import {
  ADD_INVENTORY_HS_DEBOUNCE_MS,
  ADD_INVENTORY_INITIAL_ROWS,
  ADD_INVENTORY_MAX_ROWS,
  DebouncedRowHsLookup,
  applyCatalogSuggestion,
  applyHsSuggestion,
  applyNameColumnPaste,
  catalogSuggestionHint,
  emptyAddInventoryGridDraft,
  gridReadyNameCount,
  gridRowHasContent,
  nextStockToggle,
  parsePastedInventoryNumber,
  pasteInventoryGrid,
} from "./add-inventory-grid";

function row(partial: Partial<ReturnType<typeof emptyAddInventoryGridDraft>> = {}) {
  return { ...emptyAddInventoryGridDraft(), ...partial };
}

describe("add inventory quick entry grid", () => {
  it("AI-NAV-006 AI-QUI-005 starts at five rows and caps growth at 200", () => {
    expect(ADD_INVENTORY_INITIAL_ROWS).toBe(5);
    const start = Array.from({ length: 198 }, () => row());
    const pasted = pasteInventoryGrid(start, ["a", "b", "c", "d", "e"].join("\n"), 197, "name");
    expect(pasted).toHaveLength(ADD_INVENTORY_MAX_ROWS);
    expect(pasted[199]?.name).toBe("c");
    expect(pasted.some((entry) => entry.name === "e")).toBe(false);
  });

  it("AI-QUI-001 AI-QUI-002 AI-QUI-003 AI-QUI-004 AI-QUI-019 counts only named rows", () => {
    const rows = [
      row({ name: "Pump" }),
      row({ saleRate: 100 }),
      row({ hsCode: "0101.2100" }),
      row({ name: "Valve" }),
      row({ name: "   " }),
    ];
    expect(gridReadyNameCount(rows)).toBe(2);
    rows[0] = row();
    expect(gridReadyNameCount(rows)).toBe(1);
  });

  it("AI-QUI-007 AI-QUI-010 enables remove only when a row has content", () => {
    expect(gridRowHasContent(row())).toBe(false);
    expect(gridRowHasContent(row({ saleRate: 12 }))).toBe(true);
    expect(gridRowHasContent(row({ hsCode: "0101" }))).toBe(true);
    expect(gridRowHasContent(row({ qtyPricingEnabled: true, qtyPricingQty: 2 }))).toBe(true);
  });

  it("AI-QUI-023 AI-QUI-024 AI-QUI-025 AI-VAL-011 pastes columns without sliding or wiping a missing rate", () => {
    const current = row({ name: "Keep", saleRate: 80, qtyPricingEnabled: true, qtyPricingQty: 4, hsCode: "1111", hsManual: true });
    const nameOnly = applyNameColumnPaste(current, ["Pump A"]);
    expect(nameOnly).toMatchObject({ name: "Pump A", saleRate: 80, qtyPricingEnabled: true, qtyPricingQty: 4, hsCode: "", hsManual: false });

    const aligned = pasteInventoryGrid(
      [row(), row(), row()],
      "Pump A\t2,500\t8\nPump B\t\t3\nPump C\t100",
      0,
      "name",
    );
    expect(aligned[0]).toMatchObject({ name: "Pump A", saleRate: 2500, qtyPricingEnabled: true, qtyPricingQty: 8 });
    expect(aligned[1]).toMatchObject({ name: "Pump B", saleRate: 0, qtyPricingEnabled: true, qtyPricingQty: 3 });
    expect(aligned[2]).toMatchObject({ name: "Pump C", saleRate: 100, qtyPricingEnabled: false });
    expect(parsePastedInventoryNumber("abc")).toBe(0);
    expect(parsePastedInventoryNumber("1e3")).toBe(0);
  });

  it("AI-QUI-026 drops lines past the 200 row ceiling", () => {
    const rows = Array.from({ length: 198 }, () => row({ name: "old" }));
    const next = pasteInventoryGrid(
      rows,
      ["New1\t1", "New2\t2", "New3\t3", "New4\t4", "New5\t5"].join("\n"),
      198,
      "name",
    );
    expect(next).toHaveLength(200);
    expect(next.filter((entry) => entry.name.startsWith("New"))).toHaveLength(2);
  });

  it("AI-HS-021 AI-HS-022 HS paste is manual and a fresh row does not inherit it", () => {
    const pasted = pasteInventoryGrid([row({ hsCode: "9999", hsManual: true })], "1234.5678\textra", 1, "hs");
    expect(pasted[0]).toMatchObject({ hsCode: "9999", hsManual: true });
    expect(pasted[1]).toMatchObject({ hsCode: "1234.5678", hsManual: true, name: "" });
    const replacement = emptyAddInventoryGridDraft();
    expect(replacement.hsManual).toBe(false);
    expect(replacement.hsCode).toBe("");
  });

  it("AI-STK-001 AI-STK-002 AI-STK-011 AI-STK-012 stock starts off and restores a positive quantity", () => {
    const initial = emptyAddInventoryGridDraft();
    expect(initial.qtyPricingEnabled).toBe(false);
    expect(initial.qtyPricingQty).toBe(0);
    const on = nextStockToggle(row({ qtyPricingQty: 8 }), true);
    expect(on).toEqual({ qtyPricingEnabled: true, qtyPricingQty: 8 });
    const off = nextStockToggle({ ...row({ qtyPricingQty: 8 }), qtyPricingEnabled: true }, false);
    expect(off.qtyPricingQty).toBe(8);
    expect(nextStockToggle(row({ qtyPricingQty: 0 }), true).qtyPricingQty).toBe(0);
  });

  it("AI-HS-001 AI-HS-002 AI-HS-003 AI-HS-004 AI-HS-005 AI-HS-006 AI-HS-007 debounces lookup and drops stale replies", () => {
    let now = 0;
    const gate = new DebouncedRowHsLookup(ADD_INVENTORY_HS_DEBOUNCE_MS, () => now);
    expect(ADD_INVENTORY_HS_DEBOUNCE_MS).toBe(450);
    expect(gate.schedule("row", "ab", false).action).toBe("cleared");
    expect(gate.schedule("row", "abc", true).action).toBe("ignored");
    const first = gate.schedule("row", "abc", false);
    expect(first).toMatchObject({ action: "schedule", delayMs: 450, name: "abc" });
    now = 449;
    expect(gate.takeDue("row")).toBeNull();
    const second = gate.schedule("row", "abcd", false);
    expect(second.action).toBe("schedule");
    now = 449 + 450;
    expect(gate.takeDue("row")).toMatchObject({ name: "abcd" });
    expect(first.action === "schedule" && gate.accepts("row", first.version, false)).toBe(false);
    const scheduled = gate.schedule("row", "steel", false);
    expect(scheduled.action).toBe("schedule");
    gate.cancel("row");
    expect(scheduled.action === "schedule" && gate.accepts("row", scheduled.version, false)).toBe(false);
    const manual = gate.schedule("other", "pipe", false);
    expect(manual.action === "schedule" && gate.accepts("other", manual.version, true)).toBe(false);
  });

  it("fills a row from a catalog suggestion and hints only while the name still matches", () => {
    const current = row({ name: "bra", saleRate: 10, hsCode: "9999", hsManual: false });
    const filled = applyCatalogSuggestion(current, {
      id: "item-1",
      name: "Brass valve",
      sku: "ITM-0012",
      hsCode: "8481.8090",
      saleRate: 1500,
      qtyPricingEnabled: true,
      qtyPricingQty: 10,
    });
    expect(filled).toMatchObject({
      name: "Brass valve",
      saleRate: 1500,
      qtyPricingEnabled: true,
      qtyPricingQty: 10,
      hsCode: "8481.8090",
      hsManual: true,
      catalogMatchName: "Brass valve",
      catalogMatchSku: "ITM-0012",
    });
    expect(catalogSuggestionHint(filled)).toBe("Already in catalog as ITM-0012. Save skips this row.");
    expect(catalogSuggestionHint({ ...filled, name: "  brass valve  " })).toBe(
      "Already in catalog as ITM-0012. Save skips this row.",
    );

    const renamed = { ...filled, name: "Brass valve 2 inch" };
    expect(catalogSuggestionHint(renamed)).toBeUndefined();
    expect(renamed).toMatchObject({
      saleRate: 1500,
      qtyPricingEnabled: true,
      qtyPricingQty: 10,
      hsCode: "8481.8090",
      hsManual: true,
    });
  });

  it("leaves a catalog row without an HS code open for auto-fill", () => {
    const filled = applyCatalogSuggestion(row({ name: "pump", hsCode: "1111", hsManual: true }), {
      id: "item-2",
      name: "Pump",
      sku: "ITM-0004",
      hsCode: "  ",
      saleRate: 0,
      qtyPricingEnabled: false,
      qtyPricingQty: 4,
    });
    expect(filled).toMatchObject({
      name: "Pump",
      saleRate: 0,
      qtyPricingEnabled: false,
      qtyPricingQty: 0,
      hsCode: "",
      hsManual: false,
    });
  });

  it("sets a picked HS code without changing the typed name", () => {
    const current = row({ name: "brass valve", saleRate: 80, hsCode: "", hsManual: false });
    const next = applyHsSuggestion(current, { hsCode: "8481.8090" });
    expect(next).toMatchObject({
      name: "brass valve",
      saleRate: 80,
      hsCode: "8481.8090",
      hsManual: true,
    });
  });
});
