import { describe, expect, it } from "vitest";
import {
  filterSandboxScenarios,
  sameScenarioSet,
  sortScenarioIds,
  summarizeScenarioDraft,
} from "@/components/fbr-scenario-picker-model";
import { FBR_SCENARIOS, PRAL_PORTAL_ASSIGNED_SCENARIOS } from "@/lib/fbr-scenarios";

describe("fbr-scenario-picker-model", () => {
  it("dedupes and sorts scenario IDs by catalog order", () => {
    expect(sortScenarioIds(["SN024", "SN002", "SN001", "SN002"])).toEqual(["SN001", "SN002", "SN024"]);
  });

  it("compares scenario sets independent of order", () => {
    expect(sameScenarioSet(["SN002", "SN001"], ["SN001", "SN002"])).toBe(true);
    expect(sameScenarioSet(["SN001"], ["SN001", "SN002"])).toBe(false);
  });

  it("filters by query across code, sale type, retailer tag, and error hints", () => {
    const draftSet = new Set(["SN001", "SN024", "SN026"]);
    expect(filterSandboxScenarios("SN024", "all", draftSet).map((r) => r.id)).toEqual(["SN024"]);
    expect(filterSandboxScenarios("retailer only", "all", draftSet).map((r) => r.id)).toEqual([
      "SN026",
      "SN027",
      "SN028",
    ]);
    expect(filterSandboxScenarios("retailer only", "selected", draftSet).map((r) => r.id)).toEqual(["SN026"]);
    expect(filterSandboxScenarios("0077", "all", draftSet).map((r) => r.id)).toEqual(["SN005", "SN024"]);
  });

  it("summarizes empty, default, retailer-only, and full draft states accurately", () => {
    const empty = summarizeScenarioDraft([], ["SN001", "SN002"]);
    expect(empty.statusTone).toBe("bad");
    expect(empty.changesSummary).toBe("−2 removed");
    expect(empty.pct).toBe(0);

    const defaults = summarizeScenarioDraft(PRAL_PORTAL_ASSIGNED_SCENARIOS, PRAL_PORTAL_ASSIGNED_SCENARIOS);
    expect(defaults.isPortalDefault).toBe(true);
    expect(defaults.statusTone).toBe("ok");
    expect(defaults.changesSummary).toBe("No changes");

    const retailer = summarizeScenarioDraft(["SN001", "SN026"], ["SN001", "SN002"]);
    expect(retailer.statusTone).toBe("part");
    expect(retailer.changesSummary).toBe("+1 added · −1 removed");

    const all = summarizeScenarioDraft(
      FBR_SCENARIOS.map((row) => row.id),
      PRAL_PORTAL_ASSIGNED_SCENARIOS,
    );
    expect(all.isAllSelected).toBe(true);
    expect(all.statusTone).toBe("ok");
    expect(all.pct).toBe(100);
  });
});
