import { describe, expect, it } from "vitest";
import type { CompanyEmailSettingsRow } from "@/lib/email-center/contracts";
import { MAX_SYNC_KEYWORDS, autoReplyBlocker, buildSyncRulesRow, normalizeKeywords } from "./inbound-rules";

const BASE: CompanyEmailSettingsRow = {
  tenantId: "t1",
  managementMode: "superadmin_managed",
  allowGmailOAuth: true,
  allowReadyRouteSelection: false,
  senderName: "Sales",
  senderEmail: "sales@example.com",
  replyTo: "",
  defaultCc: [],
  defaultBcc: [],
  signature: "Thanks",
  bankDetails: "",
  syncLookbackMinutes: 1440,
  syncKeywords: ["old"],
  activeSendKey: "resend_send",
  updatedBy: "someone@example.com",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("normalizeKeywords", () => {
  it("trims, drops blanks and removes exact duplicates", () => {
    expect(normalizeKeywords(["  invoice ", "", "invoice", "refund"])).toEqual(["invoice", "refund"]);
  });

  it("refuses more than the keyword limit or an over-long keyword", () => {
    const many = Array.from({ length: MAX_SYNC_KEYWORDS + 1 }, (_, index) => `k${index}`);
    expect(normalizeKeywords(many)).toBeNull();
    expect(normalizeKeywords(["x".repeat(101)])).toBeNull();
  });
});

describe("buildSyncRulesRow", () => {
  it("writes the keywords and lookback, keeps the access and sender fields, and stamps the actor", () => {
    const result = buildSyncRulesRow(
      BASE,
      { syncLookbackMinutes: 60, syncKeywords: [" quote ", "quote", "order"] },
      "superadmin@example.com",
      "2026-02-02T00:00:00.000Z",
    );
    expect(result).toEqual({
      ok: true,
      row: {
        ...BASE,
        syncLookbackMinutes: 60,
        syncKeywords: ["quote", "order"],
        updatedBy: "superadmin@example.com",
        updatedAt: "2026-02-02T00:00:00.000Z",
      },
    });
  });

  it("keeps the stored lookback when none is sent", () => {
    const result = buildSyncRulesRow(BASE, { syncKeywords: [] }, "a@example.com", "now");
    expect(result.ok && result.row.syncLookbackMinutes).toBe(1440);
    expect(result.ok && result.row.syncKeywords).toEqual([]);
  });

  it("rejects a lookback that is not one of the presets", () => {
    expect(buildSyncRulesRow(BASE, { syncLookbackMinutes: 7, syncKeywords: [] }, "a@example.com", "now")).toEqual({
      ok: false,
      error: "invalid_lookback",
    });
  });

  it("rejects too many keywords without writing", () => {
    const many = Array.from({ length: MAX_SYNC_KEYWORDS + 1 }, (_, index) => `k${index}`);
    expect(buildSyncRulesRow(BASE, { syncKeywords: many }, "a@example.com", "now")).toEqual({
      ok: false,
      error: "invalid_keywords",
    });
  });
});

describe("autoReplyBlocker", () => {
  const send = { capabilities: ["send"] as const, active: true, health: "ready" as const, outboundIdentityVerifiedAt: "2026-01-01" };
  const receive = { capabilities: ["webhook_receive"] as const, active: true, health: "ready" as const, outboundIdentityVerifiedAt: null };

  it("is clear when the send route, a receive route and the From identity are ready", () => {
    expect(autoReplyBlocker([send, receive])).toBeNull();
  });

  it("names the first missing piece", () => {
    expect(autoReplyBlocker([receive])).toBe("send");
    expect(autoReplyBlocker([{ ...send, health: "degraded" }, receive])).toBe("send");
    expect(autoReplyBlocker([send])).toBe("receive");
    expect(autoReplyBlocker([send, { ...receive, health: "needs_verification" }])).toBe("receive");
    expect(autoReplyBlocker([{ ...send, outboundIdentityVerifiedAt: null }, receive])).toBe("from");
  });
});
