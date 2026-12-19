import { describe, expect, it } from "vitest";
import { CONNECTION_HEALTH } from "@/lib/email-center/contracts";
import { attentionTotal, healthLabelKey, healthTone, orgNeedsAttention, primaryRouteAction } from "./health-view";
import { parseCompanyEmailSection, companyEmailHref, parsePlatformEmailTab, platformEmailHref } from "./email-tabs";

describe("health presentation", () => {
  it("gives every health a tone and a label key", () => {
    for (const health of CONNECTION_HEALTH) {
      expect(["success", "warning", "danger", "muted"]).toContain(healthTone(health));
      expect(healthLabelKey(health)).toBe(`emailSuper.health.${health}`);
    }
  });

  it("maps ready to success and blocked to danger", () => {
    expect(healthTone("ready")).toBe("success");
    expect(healthTone("blocked")).toBe("danger");
    expect(healthTone("not_configured")).toBe("muted");
  });
});

describe("primaryRouteAction", () => {
  const send = ["send"] as const;

  it("offers pause for the live send route and activate for a ready idle one", () => {
    expect(primaryRouteAction({ health: "ready", active: true, capabilities: send })).toBe("pause");
    expect(primaryRouteAction({ health: "ready", active: false, capabilities: send })).toBe("activate");
  });

  it("offers verify while credentials await verification and save for a blocked route", () => {
    expect(primaryRouteAction({ health: "needs_verification", active: false, capabilities: send })).toBe("verify");
    expect(primaryRouteAction({ health: "blocked", active: true, capabilities: send })).toBe("save_draft");
    expect(primaryRouteAction({ health: "not_configured", active: false, capabilities: send })).toBe("save_draft");
  });

  it("offers nothing while verification or approval is in progress", () => {
    expect(primaryRouteAction({ health: "verifying", active: false, capabilities: send })).toBe("none");
    expect(primaryRouteAction({ health: "pending_approval", active: false, capabilities: send })).toBe("none");
  });
});

describe("attention", () => {
  it("flags an org whose active send route is not ready", () => {
    expect(orgNeedsAttention({ activeSendHealth: "degraded", enforceUnconfirmed: false })).toBe(true);
    expect(orgNeedsAttention({ activeSendHealth: "ready", enforceUnconfirmed: false })).toBe(false);
  });

  it("flags an org with an unconfirmed enforce policy even without a send route", () => {
    expect(orgNeedsAttention({ activeSendHealth: null, enforceUnconfirmed: true })).toBe(true);
    expect(orgNeedsAttention({ activeSendHealth: null, enforceUnconfirmed: false })).toBe(false);
  });

  it("adds pending requests and orgs needing attention, never below zero", () => {
    expect(attentionTotal(3, 2)).toBe(5);
    expect(attentionTotal(-1, 0)).toBe(0);
  });
});

describe("section ids", () => {
  it("parses platform tabs and defaults to the Platform tab", () => {
    expect(parsePlatformEmailTab("requests")).toBe("requests");
    expect(parsePlatformEmailTab(" QUOTA ")).toBe("platform");
    expect(parsePlatformEmailTab("nope")).toBe("platform");
    expect(parsePlatformEmailTab(undefined)).toBe("platform");
    expect(platformEmailHref("platform")).toBe("/superadmin/settings/email");
    expect(platformEmailHref("requests")).toBe("/superadmin/settings/email?tab=requests");
  });

  it("builds company email links and keeps the Limits section on the same tab", () => {
    expect(parseCompanyEmailSection("limits")).toBe("limits");
    expect(parseCompanyEmailSection("other")).toBe("overview");
    expect(companyEmailHref("acme")).toBe("/superadmin/companies/acme?tab=email");
    expect(companyEmailHref("acme", "limits")).toBe("/superadmin/companies/acme?tab=email&section=limits");
    expect(companyEmailHref("a b")).toBe("/superadmin/companies/a%20b?tab=email");
  });
});
