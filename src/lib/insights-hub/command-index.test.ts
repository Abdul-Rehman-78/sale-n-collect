import { describe, expect, it } from "vitest";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { buildInsightsCommandItems } from "./command-index";

describe("insights-hub command-index", () => {
  it("returns empty list unless main.ai.view is granted (or bypass)", () => {
    expect(buildInsightsCommandItems(["sales.sale_invoice.view" as PermissionKey], false)).toEqual([]);
    expect(buildInsightsCommandItems([], true)).toHaveLength(9);
  });

  it("intersects module permissions with main.ai.view and points hrefs to /ai?focus=<widgetId>", () => {
    const items = buildInsightsCommandItems(
      ["main.ai.view", "collections.bank_statement.view", "settings.usage.view"] as PermissionKey[],
      false
    );
    expect(items.map((i) => i.id)).toEqual(["bank-rec", "storage", "activity"]);
    expect(items[0]?.href).toBe("/ai?focus=bank-rec");
    expect(items[1]?.href).toBe("/ai?focus=storage");
  });
});
