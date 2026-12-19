import { describe, expect, it } from "vitest";
import { createTranslator } from "@/lib/i18n/translate";
import { getLocalizedBreadcrumbSegments } from "@/lib/i18n/breadcrumb";
import { isEnglishOnlyErpRoute, shouldForceDocumentLtr } from "@/lib/i18n/english-only-routes";

describe("english-only ERP routes", () => {
  it("flags add inventory", () => {
    expect(isEnglishOnlyErpRoute("/add-inventory")).toBe(true);
    expect(isEnglishOnlyErpRoute("/add-inventory/")).toBe(true);
    expect(isEnglishOnlyErpRoute("/add-inventory/add")).toBe(true);
    expect(isEnglishOnlyErpRoute("/add-inventory/view")).toBe(true);
    expect(isEnglishOnlyErpRoute("/maintain/items")).toBe(false);
  });

  it("forces LTR document on add inventory only", () => {
    expect(shouldForceDocumentLtr("/add-inventory")).toBe(true);
    expect(shouldForceDocumentLtr("/")).toBe(false);
  });

  it("lets the translated sign-in flow follow the selected locale", () => {
    expect(shouldForceDocumentLtr("/login")).toBe(false);
    expect(shouldForceDocumentLtr("/signup")).toBe(false);
    expect(shouldForceDocumentLtr("/terms")).toBe(false);
  });

  it("keeps Add/Edit Inventory breadcrumb in English under Urdu locale", () => {
    const t = createTranslator("ur-ar");
    const segments = getLocalizedBreadcrumbSegments("/add-inventory", t);
    expect(segments).toEqual(["Maintain", "Add/Edit Inventory"]);
    expect(t("nav.item./add-inventory")).toBe("Add/Edit Inventory");
  });

  it("keeps Add/Edit Inventory breadcrumb English on its compatibility route", () => {
    const t = createTranslator("ur-ar");
    expect(getLocalizedBreadcrumbSegments("/add-inventory/view", t)).toEqual(["Maintain", "Add/Edit Inventory"]);
    expect(getLocalizedBreadcrumbSegments("/add-inventory/add", t)).toEqual(["Maintain", "Add/Edit Inventory"]);
  });

  it("keeps the CSV import slider under Add/Edit Inventory English in Urdu locale", () => {
    const t = createTranslator("ur-ar");
    const segments = getLocalizedBreadcrumbSegments("/add-inventory", t);
    expect(segments).toEqual(["Maintain", "Add/Edit Inventory"]);
  });
});
