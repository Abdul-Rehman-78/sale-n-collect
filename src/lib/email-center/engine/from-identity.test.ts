import { describe, expect, it } from "vitest";
import {
  buildFromIdentity,
  formatFromHeader,
  isPublicMailDomain,
  ownRouteFromEmail,
  readStoredFromName,
  type BuildFromIdentityInput,
} from "./from-identity";

const PLATFORM = "hi@platform.test";
const SUPPORT = "support@platform.test";

function build(overrides: Partial<BuildFromIdentityInput> = {}) {
  return buildFromIdentity({
    companySettings: { senderName: "", senderEmail: "", replyTo: "" },
    companyName: null,
    platformFromEmail: PLATFORM,
    supportEmail: SUPPORT,
    ...overrides,
  });
}

describe("buildFromIdentity display name", () => {
  it("prefers the company sender name", () => {
    expect(
      build({ companySettings: { senderName: "Acme Sales", senderEmail: "", replyTo: "" }, companyName: "Acme" })
        .fromName,
    ).toBe("Acme Sales");
  });

  it("falls back to the company name, then Team", () => {
    expect(build({ companyName: "Acme Ltd" }).fromName).toBe("Acme Ltd");
    expect(build({ companyName: "  " }).fromName).toBe("Team");
  });
});

describe("buildFromIdentity From address", () => {
  it("uses a non-public company sender email", () => {
    const identity = build({
      companySettings: { senderName: "", senderEmail: "sales@acme.test", replyTo: "" },
    });
    expect(identity.from).toBe("sales@acme.test");
  });

  it("uses the fromOverride ahead of company settings", () => {
    const identity = build({
      fromOverride: "teammate@acme.test",
      companySettings: { senderName: "", senderEmail: "sales@acme.test", replyTo: "" },
    });
    expect(identity.from).toBe("teammate@acme.test");
  });

  it("falls back to the platform address when the company sender is a public mail domain", () => {
    const identity = build({
      companySettings: { senderName: "", senderEmail: "owner@gmail.com", replyTo: "" },
    });
    expect(identity.from).toBe(PLATFORM);
  });

  it("uses the platform address when forcePlatformFrom is set (platform fallback route)", () => {
    const identity = build({
      forcePlatformFrom: true,
      companySettings: { senderName: "Acme", senderEmail: "sales@acme.test", replyTo: "" },
    });
    expect(identity.from).toBe(PLATFORM);
    expect(identity.fromName).toBe("Acme");
  });
});

describe("buildFromIdentity Reply-To on platform-routed mail", () => {
  it("replies to the From address itself instead of support", () => {
    const identity = build({ replyToSelf: true });
    expect(identity.replyTo).toBe(identity.from);
  });

  it("still honors a company Reply-To", () => {
    const settings = { senderName: "", senderEmail: "", replyTo: "help@acme.test" };
    expect(build({ companySettings: settings, replyToSelf: true }).replyTo).toBe("help@acme.test");
  });
});

describe("buildFromIdentity Reply-To", () => {
  it("prefers the reply-to override, then the company reply-to", () => {
    const settings = { senderName: "", senderEmail: "sales@acme.test", replyTo: "help@acme.test" };
    expect(build({ companySettings: settings, replyToOverride: "ops@acme.test" }).replyTo).toBe(
      "ops@acme.test",
    );
    expect(build({ companySettings: settings }).replyTo).toBe("help@acme.test");
  });

  it("uses the company sender email as Reply-To when a public sender has no reply-to", () => {
    const identity = build({
      companySettings: { senderName: "", senderEmail: "owner@gmail.com", replyTo: "" },
    });
    expect(identity.from).toBe(PLATFORM);
    expect(identity.replyTo).toBe("owner@gmail.com");
  });

  it("falls back to the support address last", () => {
    expect(build().replyTo).toBe(SUPPORT);
  });

  // Regression: when From fell back to the platform address, Reply-To used to be the From address.
  it("keeps the company reply-to when From falls back to the platform address", () => {
    const identity = build({
      companySettings: { senderName: "Acme", senderEmail: "owner@gmail.com", replyTo: "help@acme.test" },
    });
    expect(identity.from).toBe(PLATFORM);
    expect(identity.replyTo).toBe("help@acme.test");
    expect(identity.replyTo).not.toBe(identity.from);
  });

  it("never returns the From address as Reply-To", () => {
    const identity = build({
      forcePlatformFrom: true,
      companySettings: { senderName: "", senderEmail: "", replyTo: PLATFORM },
      supportEmail: PLATFORM,
    });
    expect(identity.from).toBe(PLATFORM);
    expect(identity.replyTo).toBe("");
  });

  it("skips a candidate equal to From case-insensitively", () => {
    const identity = build({
      companySettings: { senderName: "", senderEmail: "Sales@Acme.test", replyTo: "sales@acme.TEST" },
      replyToOverride: null,
    });
    expect(identity.from).toBe("Sales@Acme.test");
    expect(identity.replyTo).toBe(SUPPORT);
  });
});

describe("isPublicMailDomain", () => {
  it("flags consumer mail domains and accepts company domains", () => {
    expect(isPublicMailDomain("a@gmail.com")).toBe(true);
    expect(isPublicMailDomain("a@Outlook.com")).toBe(true);
    expect(isPublicMailDomain("a@acme.test")).toBe(false);
    expect(isPublicMailDomain("not-an-email")).toBe(true);
  });
});

describe("buildFromIdentity platform From name", () => {
  const COMPANY = { senderName: "Acme Sales", senderEmail: "", replyTo: "" };

  it("uses the platform route's stored name ahead of the company display name", () => {
    const identity = build({
      forcePlatformFrom: true,
      platformFromName: "Amekit Sales and Collect Support",
      companySettings: COMPANY,
      companyName: "Acme",
    });
    expect(identity.fromName).toBe("Amekit Sales and Collect Support");
    expect(identity.from).toBe(PLATFORM);
    expect(formatFromHeader(identity.fromName, identity.from)).toBe("Amekit Sales and Collect Support <hi@platform.test>");
  });

  it("keeps the platform display name when the route stores none", () => {
    expect(build({ platformFromName: null, companyName: "Amekit Sales and Collect" }).fromName).toBe("Amekit Sales and Collect");
  });

  it("treats a blank stored name as absent", () => {
    expect(build({ platformFromName: "   ", companySettings: COMPANY }).fromName).toBe("Acme Sales");
  });

  it("does not change the bare platform address or Reply-To", () => {
    const identity = build({
      forcePlatformFrom: true,
      platformFromName: "Ops Desk",
      companySettings: { senderName: "", senderEmail: "owner@gmail.com", replyTo: "help@acme.test" },
    });
    expect(identity.from).toBe(PLATFORM);
    expect(identity.replyTo).toBe("help@acme.test");
  });
});

describe("readStoredFromName", () => {
  it("returns the trimmed name, or null when blank, missing or not text", () => {
    expect(readStoredFromName("  Ops Desk ")).toBe("Ops Desk");
    expect(readStoredFromName("   ")).toBeNull();
    expect(readStoredFromName(undefined)).toBeNull();
    expect(readStoredFromName(42)).toBeNull();
  });
});

describe("formatFromHeader", () => {
  it("formats a plain display name", () => {
    expect(formatFromHeader("Acme Sales", "sales@acme.test")).toBe("Acme Sales <sales@acme.test>");
  });

  it("quotes names with specials and escapes quotes", () => {
    expect(formatFromHeader("Acme, \"Ltd\"", "a@acme.test")).toBe('"Acme, \\"Ltd\\"" <a@acme.test>');
  });

  it("returns the bare address when the name is blank", () => {
    expect(formatFromHeader("  ", "a@acme.test")).toBe("a@acme.test");
  });
});

describe("buildFromIdentity: company Resend route owns its From", () => {
  const base = { platformFromEmail: "support@platform.test", supportEmail: "help@platform.test", companyName: "Acme" };

  it("uses the route's own From, never the company sender email", () => {
    const identity = buildFromIdentity({
      ...base,
      companySettings: { senderName: "", senderEmail: "info@acme.test", replyTo: "" },
      routeFromEmail: "hi@acme-verified.test",
    });
    expect(identity.from).toBe("hi@acme-verified.test");
  });

  it("falls back to the platform address when the route has no From of its own", () => {
    const identity = buildFromIdentity({
      ...base,
      companySettings: { senderName: "", senderEmail: "info@acme.test", replyTo: "" },
      routeFromEmail: null,
    });
    expect(identity.from).toBe("support@platform.test");
  });

  it("still lets a per-send From override win", () => {
    const identity = buildFromIdentity({
      ...base,
      companySettings: { senderName: "", senderEmail: "info@acme.test", replyTo: "" },
      routeFromEmail: "hi@acme-verified.test",
      fromOverride: "ops@acme-verified.test",
    });
    expect(identity.from).toBe("ops@acme-verified.test");
  });
});

describe("ownRouteFromEmail for SMTP mailboxes", () => {
  it("gives each SMTP mailbox its own saved From, and the company rule when none is saved", () => {
    const key = "smtp_send:11111111-2222-4333-8444-555555555555";
    expect(ownRouteFromEmail(key, "info@salesandcollect.com")).toBe("info@salesandcollect.com");
    expect(ownRouteFromEmail(key, "")).toBeUndefined();
    expect(ownRouteFromEmail("resend_send", "")).toBeNull();
  });
});

describe("buildFromIdentity: a route's own Reply-To", () => {
  it("keeps the route's saved Reply-To even when it equals the route's From", () => {
    const identity = buildFromIdentity({
      companySettings: { senderName: "", senderEmail: "", replyTo: "hi@moizdev.tech" } as never,
      platformFromEmail: "support@erp.salesandcollect.com",
      supportEmail: "support@erp.salesandcollect.com",
      routeFromEmail: "info@salesandcollect.com",
      routeReplyTo: "info@salesandcollect.com",
    });
    expect(identity.from).toBe("info@salesandcollect.com");
    expect(identity.replyTo).toBe("info@salesandcollect.com");
  });

  it("falls back to the company Reply-To when the route has none", () => {
    const identity = buildFromIdentity({
      companySettings: { senderName: "", senderEmail: "", replyTo: "hi@moizdev.tech" } as never,
      platformFromEmail: "support@erp.salesandcollect.com",
      supportEmail: "support@erp.salesandcollect.com",
      routeFromEmail: "info@salesandcollect.com",
      routeReplyTo: null,
    });
    expect(identity.replyTo).toBe("hi@moizdev.tech");
  });
});
