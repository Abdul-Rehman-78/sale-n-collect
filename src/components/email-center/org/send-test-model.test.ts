import { describe, expect, it } from "vitest";
import type { SendTestReason, SendTestRoute } from "@/actions/email-center/send-test";
import { EMAIL_CENTER_ORG_EN } from "@/lib/i18n/email-center-org-en";
import { EMAIL_CENTER_SUPERADMIN_EN } from "@/lib/i18n/email-center-superadmin-en";
import {
  canSubmitTest,
  defaultRouteKey,
  isSelectableRoute,
  reasonKey,
  readyRoutes,
  recipientError,
  routeLabelKey,
} from "./send-test-model";

function route(connectionKey: string, overrides: Partial<SendTestRoute> = {}): SendTestRoute {
  return { connectionKey, health: "ready", active: false, from: "ops@acme.test", ...overrides };
}

const ALL_REASONS: SendTestReason[] = [
  "denied",
  "no_company",
  "invalid_email",
  "route_not_send",
  "route_not_ready",
  "send_failed",
];

describe("recipientError", () => {
  it("requires an address", () => {
    expect(recipientError("")).toBe("required");
    expect(recipientError("   ")).toBe("required");
  });

  it("rejects an address that is not an email", () => {
    expect(recipientError("bob")).toBe("invalid");
    expect(recipientError("bob@")).toBe("invalid");
    expect(recipientError(`${"a".repeat(250)}@b.test`)).toBe("invalid");
  });

  it("accepts a valid address", () => {
    expect(recipientError(" bob@example.test ")).toBeNull();
  });
});

describe("route selection", () => {
  it("lists only routes whose health is ready", () => {
    const routes = [route("resend_send", { active: true }), route("smtp_send", { health: "needs_verification" })];
    expect(readyRoutes(routes).map((row) => row.connectionKey)).toEqual(["resend_send"]);
  });

  it("defaults to the active route when it can be tested", () => {
    const routes = [route("smtp_send"), route("resend_send", { active: true })];
    expect(defaultRouteKey(routes)).toBe("resend_send");
  });

  it("defaults to the first testable ready route when none is active", () => {
    expect(defaultRouteKey([route("smtp_send")])).toBe("smtp_send");
  });

  it("makes a ready route that is not active selectable", () => {
    expect(isSelectableRoute(route("smtp_send"))).toBe(true);
  });

  it("does not select a ready route that has no From address", () => {
    const active = route("resend_send", { active: true, from: "  " });
    expect(isSelectableRoute(active)).toBe(false);
    expect(defaultRouteKey([active])).toBe("");
  });

  it("never selects a route that is not ready", () => {
    expect(isSelectableRoute(route("smtp_send", { health: "needs_verification" }))).toBe(false);
  });
});

describe("canSubmitTest", () => {
  const routes = [route("resend_send", { active: true }), route("smtp_send")];

  it("allows Send for the active route with a valid recipient", () => {
    expect(canSubmitTest({ routes, connectionKey: "resend_send", to: "bob@example.test", busy: false })).toBe(true);
  });

  it("blocks Send while a send is in progress", () => {
    expect(canSubmitTest({ routes, connectionKey: "resend_send", to: "bob@example.test", busy: true })).toBe(false);
  });

  it("blocks Send for an invalid or empty recipient", () => {
    expect(canSubmitTest({ routes, connectionKey: "resend_send", to: "", busy: false })).toBe(false);
    expect(canSubmitTest({ routes, connectionKey: "resend_send", to: "bob", busy: false })).toBe(false);
  });

  it("allows Send for a ready route that is not active", () => {
    expect(canSubmitTest({ routes, connectionKey: "smtp_send", to: "bob@example.test", busy: false })).toBe(true);
  });

  it("blocks Send for a route that is not ready", () => {
    const notReady = [route("resend_send", { active: true }), route("smtp_send", { health: "degraded" })];
    expect(canSubmitTest({ routes: notReady, connectionKey: "smtp_send", to: "bob@example.test", busy: false })).toBe(false);
  });

  it("blocks Send when no route is chosen", () => {
    expect(canSubmitTest({ routes, connectionKey: "", to: "bob@example.test", busy: false })).toBe(false);
  });
});

describe("copy keys", () => {
  const orgKeys = new Set(Object.keys(EMAIL_CENTER_ORG_EN));
  const superKeys = new Set(Object.keys(EMAIL_CENTER_SUPERADMIN_EN));

  it("maps every company and platform route to a label that exists", () => {
    const keys = [
      "resend_send",
      "smtp_send",
      "outlook_send",
      "gmail_send",
      "managed_send",
      "platform_resend_send",
      "platform_smtp_send",
    ].map((connectionKey) => routeLabelKey(connectionKey));

    for (const key of keys) {
      expect(key).not.toBeNull();
      expect(orgKeys.has(key!) || superKeys.has(key!), key!).toBe(true);
    }
  });

  it("has no label for a route that cannot send", () => {
    expect(routeLabelKey("gmail_mailbox")).toBeNull();
    expect(routeLabelKey("imap_mailbox:box1")).toBeNull();
  });

  it("maps every refusal reason to a copy key that exists", () => {
    for (const reason of ALL_REASONS) {
      expect(orgKeys.has(reasonKey(reason)), reason).toBe(true);
    }
  });
});
