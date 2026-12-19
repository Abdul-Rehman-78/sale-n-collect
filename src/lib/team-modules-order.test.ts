import { describe, expect, it } from "vitest";
import { allModuleIds, moduleLabel, orderedModuleIds } from "@/lib/team-modules";

describe("moduleLabel", () => {
  it("uses display names for known module ids", () => {
    expect(moduleLabel("whatsapp")).toBe("WhatsApp");
    expect(moduleLabel("salary")).toBe("Salary & HR");
  });

  it("falls back to a capitalized id for unknown ids", () => {
    expect(moduleLabel("widgets")).toBe("Widgets");
  });
});

describe("orderedModuleIds", () => {
  it("returns every catalog module exactly once", () => {
    const ordered = orderedModuleIds();
    expect([...ordered].sort()).toEqual([...allModuleIds()].sort());
  });

  it("puts the dashboard and sales modules before unknown ids", () => {
    const ordered = orderedModuleIds(["zeta", "sales", "main", "alpha"]);
    expect(ordered).toEqual(["main", "sales", "alpha", "zeta"]);
  });
});
