import { describe, expect, it } from "vitest";
import {
  applyCatalogItemUrdu,
  blankUrdu,
  catalogBlurUrdu,
  clearUrduForScenario,
  clearUrduOnEnglishEdit,
  mergeDuplicateLineUrdu,
} from "./document-line-urdu";

describe("blankUrdu", () => {
  it("normalizes missing and whitespace", () => {
    expect(blankUrdu(undefined)).toBe("");
    expect(blankUrdu("  اسٹینڈ  ")).toBe("اسٹینڈ");
  });
});

describe("applyCatalogItemUrdu", () => {
  it("copies Urdu from catalog and replaces on a second item", () => {
    const line = { itemId: "old", description: "Old English", descriptionUr: "پرانی" };
    const first = applyCatalogItemUrdu(line, { id: "i1", name: "Widget", nameUr: "ویجٹ" });
    expect(first).toEqual({
      itemId: "i1",
      description: "Widget",
      descriptionUr: "ویجٹ",
    });

    const second = applyCatalogItemUrdu(first, { id: "i2", name: "Gadget", nameUr: "گیجٹ" });
    expect(second.descriptionUr).toBe("گیجٹ");
    expect(second.description).toBe("Gadget");
  });
});

describe("clearUrduOnEnglishEdit", () => {
  it("clears Urdu when English description changes", () => {
    const line = { itemId: "c1", description: "Typed name", descriptionUr: "اردو" };
    expect(clearUrduOnEnglishEdit(line, "New typed name")).toEqual({
      itemId: "c1",
      description: "New typed name",
      descriptionUr: "",
    });
  });
});

describe("clearUrduForScenario", () => {
  it("clears descriptionUr only", () => {
    const line = {
      itemId: "s1",
      description: "Fixture item",
      descriptionUr: "فکسچر",
      hsCode: "0101.2100",
    } as { itemId: string; description: string; descriptionUr?: string; hsCode?: string };
    const cleared = clearUrduForScenario(line);
    expect(cleared.descriptionUr).toBe("");
    expect(cleared.description).toBe("Fixture item");
    expect((cleared as typeof line).hsCode).toBe("0101.2100");
  });
});

describe("mergeDuplicateLineUrdu", () => {
  it("keeps survivor Urdu when present", () => {
    const survivor = { itemId: "1", description: "A", descriptionUr: "الف" };
    const dropped = { itemId: "1", description: "A", descriptionUr: "ب" };
    expect(mergeDuplicateLineUrdu(survivor, dropped)).toBe("الف");
  });

  it("uses dropped Urdu when survivor is blank", () => {
    const survivor = { itemId: "1", description: "A", descriptionUr: "" };
    const dropped = { itemId: "1", description: "A", descriptionUr: "ب" };
    expect(mergeDuplicateLineUrdu(survivor, dropped)).toBe("ب");
  });
});

describe("catalogBlurUrdu", () => {
  it("prefers line Urdu over blank catalog Urdu", () => {
    const out = catalogBlurUrdu(
      { itemId: "x", description: "typed", descriptionUr: "لائن" },
      { name: "Saved English", nameUr: "", isNew: false },
    );
    expect(out).toEqual({
      description: "Saved English",
      descriptionUr: "لائن",
      itemNameUr: "لائن",
    });
  });

  it("does not suggest itemNameUr when existing catalog already has Urdu", () => {
    const out = catalogBlurUrdu(
      { itemId: "x", description: "typed", descriptionUr: "نیا" },
      { name: "Saved English", nameUr: "محفوظ", isNew: false },
    );
    expect(out.itemNameUr).toBe("");
    expect(out.descriptionUr).toBe("نیا");
  });

  it("passes line Urdu as itemNameUr for new catalog rows", () => {
    const out = catalogBlurUrdu(
      { itemId: "x", description: "typed", descriptionUr: "نیا آئٹم" },
      { name: "Saved English", nameUr: "", isNew: true },
    );
    expect(out.itemNameUr).toBe("نیا آئٹم");
  });
});
