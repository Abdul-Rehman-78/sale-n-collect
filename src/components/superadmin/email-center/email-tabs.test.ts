import { describe, expect, it } from "vitest";
import {
  companyEmailHref,
  defaultTemplatePreviewId,
  parseCompanyEmailSection,
  parseOrgEmailSection,
  parseOrgParam,
  parsePlatformEmailTab,
  parseTemplatePreviewId,
  platformEmailHref,
  templatesEmailHref,
} from "./email-tabs";

describe("parsePlatformEmailTab", () => {
  it("accepts the four page tabs in any case", () => {
    expect(parsePlatformEmailTab("organizations")).toBe("organizations");
    expect(parsePlatformEmailTab(" Templates ")).toBe("templates");
    expect(parsePlatformEmailTab("requests")).toBe("requests");
    expect(parsePlatformEmailTab("platform")).toBe("platform");
  });

  it("sends the old section tabs to the Platform tab", () => {
    for (const legacy of ["overview", "sending", "receiving", "quota"]) {
      expect(parsePlatformEmailTab(legacy)).toBe("platform");
    }
  });

  it("defaults to Platform for missing or unknown values", () => {
    expect(parsePlatformEmailTab(undefined)).toBe("platform");
    expect(parsePlatformEmailTab(null)).toBe("platform");
    expect(parsePlatformEmailTab("nope")).toBe("platform");
  });
});

describe("platformEmailHref", () => {
  it("uses the bare page for the Platform tab", () => {
    expect(platformEmailHref("platform")).toBe("/superadmin/settings/email");
  });

  it("adds the tab, organization and section for the Organizations tab", () => {
    expect(platformEmailHref("templates")).toBe("/superadmin/settings/email?tab=templates");
    expect(platformEmailHref("organizations", { org: "acme-co" })).toBe(
      "/superadmin/settings/email?tab=organizations&org=acme-co",
    );
    expect(platformEmailHref("organizations", { org: "acme-co", section: "limits" })).toBe(
      "/superadmin/settings/email?tab=organizations&org=acme-co&section=limits",
    );
  });

  it("drops the organization and section outside the Organizations tab", () => {
    expect(platformEmailHref("requests", { org: "acme-co", section: "access" })).toBe(
      "/superadmin/settings/email?tab=requests",
    );
  });

  it("omits the overview section and encodes the organization value", () => {
    expect(platformEmailHref("organizations", { org: "a b&c", section: "overview" })).toBe(
      "/superadmin/settings/email?tab=organizations&org=a+b%26c",
    );
  });
});

describe("organization sections", () => {
  it("parses overview, limits and access, and falls back to overview", () => {
    expect(parseOrgEmailSection("limits")).toBe("limits");
    expect(parseOrgEmailSection("ACCESS")).toBe("access");
    expect(parseOrgEmailSection("sending")).toBe("overview");
    expect(parseOrgEmailSection(undefined)).toBe("overview");
  });

  it("reads the company section through the same parser", () => {
    expect(parseCompanyEmailSection("access")).toBe("access");
    expect(parseCompanyEmailSection("x")).toBe("overview");
  });

  it("reads organization ids as trimmed non-empty strings", () => {
    expect(parseOrgParam("  acme ")).toBe("acme");
    expect(parseOrgParam("   ")).toBeNull();
    expect(parseOrgParam(undefined)).toBeNull();
  });
});

describe("companyEmailHref", () => {
  it("links the company Email tab, with the section when it is not overview", () => {
    expect(companyEmailHref("acme-co")).toBe("/superadmin/companies/acme-co?tab=email");
    expect(companyEmailHref("acme-co", "limits")).toBe("/superadmin/companies/acme-co?tab=email&section=limits");
    expect(companyEmailHref("acme-co", "access")).toBe("/superadmin/companies/acme-co?tab=email&section=access");
  });
});

describe("templates tab", () => {
  it("defaults the preview to the Amekit Sales and Collect follow-up email", () => {
    expect(parseTemplatePreviewId(undefined)).toBe("document-followup");
    expect(parseTemplatePreviewId("nope")).toBe("document-followup");
    expect(parseTemplatePreviewId(" Document-WhatsApp ")).toBe("document-whatsapp");
  });

  it("opens the first granted template when the URL names none", () => {
    expect(defaultTemplatePreviewId([])).toBe("document-followup");
    expect(defaultTemplatePreviewId(["document-followup-isp"])).toBe("document-followup-isp");
    expect(defaultTemplatePreviewId(["document-whatsapp", "document-followup-isp"])).toBe("document-followup-isp");
  });

  it("builds the templates URL with the organization and the chosen preview", () => {
    expect(templatesEmailHref()).toBe("/superadmin/settings/email?tab=templates");
    expect(templatesEmailHref({ org: "acme-co", preview: "document-followup" })).toBe(
      "/superadmin/settings/email?tab=templates&org=acme-co&preview=document-followup",
    );
    expect(templatesEmailHref({ org: "acme-co", preview: "document-followup-isp" })).toBe(
      "/superadmin/settings/email?tab=templates&org=acme-co&preview=document-followup-isp",
    );
  });
});
