import { describe, expect, it } from "vitest";
import { allModuleIds, orderedModuleIds } from "@/lib/team-modules";
import { groupPlanModules } from "@/lib/plan-module-groups";

describe("groupPlanModules", () => {
  it("places every catalog module in exactly one group, with no Other group", () => {
    const ids = orderedModuleIds(allModuleIds());
    const groups = groupPlanModules(ids);

    const placed = groups.flatMap((group) => group.moduleIds);
    expect(placed.sort()).toEqual([...ids].sort());
    expect(groups.map((group) => group.id)).toEqual(["core", "finance", "operations"]);
  });

  it("keeps the order the ids were passed in within each group", () => {
    const groups = groupPlanModules(["sales", "main", "collections"]);
    expect(groups[0].moduleIds).toEqual(["sales", "main"]);
    expect(groups[1].moduleIds).toEqual(["collections"]);
  });

  it("collects unknown module ids under Other", () => {
    const groups = groupPlanModules(["main", "brand-new-module"]);
    expect(groups.at(-1)).toEqual({ id: "other", title: "Other", moduleIds: ["brand-new-module"] });
  });

  it("omits the Other group when every id is known", () => {
    const groups = groupPlanModules(["main"]);
    expect(groups.some((group) => group.id === "other")).toBe(false);
  });

});
