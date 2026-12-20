import { describe, expect, it } from "vitest";

import {
  activityFilterCounts,
  activityMatchesFilter,
  activityProviderKey,
  activityRouteHosts,
  groupActivityByDay,
  type OrgEmailView,
} from "./view-model";

// 2026-11-09 17:00 in Asia/Karachi (UTC+5), so "today" is 9 Nov in the company zone.
const NOW_MS = Date.parse("2026-11-09T12:00:00Z");

const rows = [
  { id: "a", direction: "outbound" as const, status: "sent", createdAt: "2026-11-09T10:00:00Z" },
  { id: "b", direction: "outbound" as const, status: "failed", createdAt: "2026-11-09T06:00:00Z" },
  { id: "c", direction: "inbound" as const, status: "received", createdAt: "2026-11-08T10:00:00Z" },
  { id: "d", direction: "outbound" as const, status: "bounced", createdAt: "2026-11-05T10:00:00Z" },
];

describe("activity filters", () => {
  it("matches direction for outbound and inbound", () => {
    expect(activityMatchesFilter(rows[0]!, "outbound")).toBe(true);
    expect(activityMatchesFilter(rows[0]!, "inbound")).toBe(false);
    expect(activityMatchesFilter(rows[2]!, "inbound")).toBe(true);
  });

  it("treats every danger-tone status as failed", () => {
    expect(activityMatchesFilter(rows[1]!, "failed")).toBe(true);
    expect(activityMatchesFilter(rows[3]!, "failed")).toBe(true);
    expect(activityMatchesFilter(rows[0]!, "failed")).toBe(false);
  });

  it("counts each filter over the loaded rows", () => {
    expect(activityFilterCounts(rows)).toEqual({ all: 4, outbound: 3, inbound: 1, failed: 2 });
  });
});

describe("activityRouteHosts", () => {
  it("maps SMTP, Outlook and IMAP routes to their server host and skips routes without one", () => {
    const view = {
      smtp: { host: "smtp.hostinger.com", port: 465, secure: true, username: "", hasPassword: true },
      outlookSmtp: null,
      mailboxes: [
        { instanceId: "m1", host: "imap.gmail.com" },
        { instanceId: "m2", host: "" },
      ],
      routes: [],
    } as unknown as Pick<OrgEmailView, "smtp" | "outlookSmtp" | "mailboxes" | "routes">;
    expect(activityRouteHosts(view)).toEqual({
      smtp_send: "smtp.hostinger.com",
      "imap_mailbox:m1": "imap.gmail.com",
    });
  });
});

describe("activityProviderKey", () => {
  it("uses the Amekit Sales and Collect logo for platform sends and env routes", () => {
    expect(activityProviderKey({ connectionKey: "managed_send", usedPlatformFallback: false })).toBe("platform");
    expect(activityProviderKey({ connectionKey: "resend_send", usedPlatformFallback: true })).toBe("platform");
    expect(activityProviderKey({ connectionKey: "platform_resend_send", usedPlatformFallback: false })).toBe("platform");
    expect(activityProviderKey({ connectionKey: "env_smtp", usedPlatformFallback: false })).toBe("platform");
  });

  it("uses the route's own provider for company routes, outbound and inbound", () => {
    expect(activityProviderKey({ connectionKey: "resend_send", usedPlatformFallback: false })).toBe("resend");
    expect(activityProviderKey({ connectionKey: "resend_receiving", usedPlatformFallback: false })).toBe("resend");
    expect(activityProviderKey({ connectionKey: "gmail_send", usedPlatformFallback: false })).toBe("gmail");
    expect(activityProviderKey({ connectionKey: "gmail_mailbox", usedPlatformFallback: false })).toBe("gmail");
    expect(activityProviderKey({ connectionKey: "smtp_send", usedPlatformFallback: false })).toBe("smtp");
    expect(activityProviderKey({ connectionKey: "outlook_send", usedPlatformFallback: false })).toBe("outlook");
    expect(activityProviderKey({ connectionKey: "imap_mailbox:abc", usedPlatformFallback: false })).toBe("imap");
  });

  it("falls back to the custom monogram for an unknown route", () => {
    expect(activityProviderKey({ connectionKey: "something_new", usedPlatformFallback: false })).toBe("custom");
  });
});

describe("groupActivityByDay", () => {
  it("groups under Today, Yesterday and older calendar days in the company zone", () => {
    const groups = groupActivityByDay(rows, NOW_MS);
    expect(groups.map((group) => group.labelKey)).toEqual([
      "emailOrg.activity.today",
      "emailOrg.activity.yesterday",
      null,
    ]);
    expect(groups[0]!.rows.map((row) => row.id)).toEqual(["a", "b"]);
    expect(groups[1]!.rows.map((row) => row.id)).toEqual(["c"]);
    expect(groups[2]!.dateLabel).toBe("05 Nov 2026");
  });

  it("keeps input order inside and across groups", () => {
    const groups = groupActivityByDay(rows, NOW_MS);
    expect(groups.flatMap((group) => group.rows.map((row) => row.id))).toEqual(["a", "b", "c", "d"]);
  });

  it("returns no groups for no rows", () => {
    expect(groupActivityByDay([], NOW_MS)).toEqual([]);
  });

  it("does not throw on an invalid timestamp", () => {
    const groups = groupActivityByDay([{ id: "x", createdAt: "not-a-date" }], NOW_MS);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.dateLabel).toBe("");
  });
});

describe("activityRouteHosts: SMTP send mailboxes", () => {
  it("gives each SMTP mailbox its own saved host, so its logo and name come from its provider", () => {
    const BOX = "11111111-2222-4333-8444-555555555555";
    const view = {
      smtp: null,
      outlookSmtp: null,
      mailboxes: [],
      routes: [{ connectionKey: `smtp_send:${BOX}`, smtpSettings: { host: "smtp.hostinger.com" } }],
    } as unknown as Pick<OrgEmailView, "smtp" | "outlookSmtp" | "mailboxes" | "routes">;
    expect(activityRouteHosts(view)).toEqual({ [`smtp_send:${BOX}`]: "smtp.hostinger.com" });
  });
});
