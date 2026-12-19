import { describe, expect, it } from "vitest";
import { PERMISSION_CATALOG } from "./catalog";
import { featureGroupSummaries } from "./feature-groups";

describe("featureGroupSummaries", () => {
  const sales = PERMISSION_CATALOG.filter((entry) => entry.groupId === "sales").map((entry) => entry.key);

  it("reports a group as off when none of its keys are on", () => {
    const [summary] = featureGroupSummaries(["sales"], {});
    expect(summary.state).toBe("off");
    expect(summary.enabled).toBe(0);
    expect(summary.total).toBe(sales.length);
  });

  it("reports a group as on when every key is on", () => {
    const policies = Object.fromEntries(sales.map((key) => [key, true]));
    const [summary] = featureGroupSummaries(["sales"], policies);
    expect(summary.state).toBe("on");
    expect(summary.enabled).toBe(sales.length);
  });

  it("reports a partly enabled group as partial", () => {
    const [summary] = featureGroupSummaries(["sales"], { [sales[0]]: true });
    expect(summary.state).toBe("partial");
    expect(summary.enabled).toBe(1);
  });

  it("keeps the order of the module ids it is given", () => {
    const ids = featureGroupSummaries(["sales", "main"], {}).map((summary) => summary.id);
    expect(ids).toEqual(["sales", "main"]);
  });
});
