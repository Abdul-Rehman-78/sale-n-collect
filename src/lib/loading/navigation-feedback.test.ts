import { describe, expect, it } from "vitest";
import { navigationFeedbackForTarget } from "./navigation-feedback";

const baseUrl = "https://erp.example/collections/receivables";

describe("Dashboard navigation feedback", () => {
  it.each(["/", "/?from=sidebar", "https://erp.example/", "/#top"])("uses the local skeleton for ERP navigation to %s", (href) => {
    expect(navigationFeedbackForTarget("global", href, baseUrl, true)).toBe("local");
  });

  it.each(["/collections/receivables", "/docs/sale_invoice", "https://other.example/"])("preserves global feedback for %s", (href) => {
    expect(navigationFeedbackForTarget("global", href, baseUrl, true)).toBe("global");
  });

  it("preserves public home navigation and other routes' refresh feedback", () => {
    expect(navigationFeedbackForTarget("global", "/", baseUrl, false)).toBe("global");
    expect(navigationFeedbackForTarget("global", undefined, baseUrl, true)).toBe("global");
  });

  it("keeps Dashboard refreshes local", () => {
    expect(navigationFeedbackForTarget("global", undefined, "https://erp.example/", true)).toBe("local");
  });

  it.each(["silent", "local"] as const)("respects explicit %s feedback", (feedback) => {
    expect(navigationFeedbackForTarget(feedback, "/", baseUrl, true)).toBe(feedback);
  });
});
