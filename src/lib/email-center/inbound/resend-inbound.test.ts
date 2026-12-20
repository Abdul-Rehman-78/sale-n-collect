import { describe, expect, it, vi } from "vitest";
import type {
  CompanyEmailSettingsRow,
  InboundRouteStore,
  SettingsStore,
} from "@/lib/email-center/contracts";
import {
  processResendInboundEvent,
  type ResendInboundDeps,
  type ResendInboundPayload,
} from "./resend-inbound";
import { fakeChallenges, fakeDomains, fakeMessageStore, TENANT } from "./test-fixtures";

const payload: ResendInboundPayload = {
  email_id: "re_email_1",
  from: "Buyer <buyer@example.com>",
  to: ["sales@acme.test"],
  subject: "Question about invoice",
  message_id: "<resend-abc@example.com>",
};

function routes(map: Record<string, string>): InboundRouteStore & {
  calls: string[];
} {
  const calls: string[] = [];
  return {
    calls,
    async findApprovedRouteForAddress(address: string) {
      calls.push(address);
      const tenantId = map[address];
      return tenantId ? { tenantId, channel: "resend_shared" } : null;
    },
    async approvedResendChannelForTenant() {
      return null;
    },
  };
}

function settings(keywords: string[] = []): SettingsStore {
  return {
    async getCompanySettings(tenantId: string): Promise<CompanyEmailSettingsRow | null> {
      return {
        tenantId,
        managementMode: "admin_managed",
        allowGmailOAuth: true,
        allowReadyRouteSelection: true,
        senderName: "",
        senderEmail: "",
        replyTo: "",
        defaultCc: [],
        defaultBcc: [],
        signature: "",
        bankDetails: "",
        syncLookbackMinutes: 10080,
        syncKeywords: keywords,
        activeSendKey: "",
        updatedBy: "",
        updatedAt: "",
      };
    },
    async upsertCompanySettings() {},
  };
}

function deps(over: Partial<ResendInboundDeps> = {}): ResendInboundDeps {
  let seq = 0;
  return {
    messages: fakeMessageStore(),
    domains: fakeDomains(),
    challenges: fakeChallenges(),
    routes: routes({ "sales@acme.test": TENANT }),
    settings: settings(),
    newId: () => `row-${++seq}`,
    now: () => Date.parse("2026-11-07T10:00:00.000Z"),
    ...over,
  };
}

const body = (over: Record<string, unknown> = {}) => ({
  text: "Please send the copy.",
  html: null,
  headers: { "Message-ID": "<resend-abc@example.com>" },
  ...over,
});

describe("processResendInboundEvent: tenant resolution", () => {
  it("resolves the tenant from the recipient address when tenantId is null", async () => {
    const d = deps();
    const fetchBody = vi.fn(async () => body());
    const outcome = await processResendInboundEvent({
      tenantId: null,
      payload,
      fetchBody,
      deps: d,
    });

    expect(outcome.outcome).toBe("imported");
    expect((d.routes as ReturnType<typeof routes>).calls).toEqual(["sales@acme.test"]);
    expect(fetchBody).toHaveBeenCalledWith("re_email_1");
    const inserted = (d.messages as ReturnType<typeof fakeMessageStore>).inserted[0];
    expect(inserted).toMatchObject({
      tenantId: TENANT,
      provider: "resend",
      connectionKey: "resend_receiving",
      externalMessageId: "resend-abc@example.com",
    });
  });

  it("tries each recipient until one has an approved route", async () => {
    const r = routes({ "support@acme.test": "tenant-2" });
    const d = deps({ routes: r });
    const outcome = await processResendInboundEvent({
      tenantId: null,
      payload: { ...payload, to: ["nobody@other.test", "Support <support@acme.test>"] },
      fetchBody: async () => body(),
      deps: d,
    });
    expect(outcome.outcome).toBe("imported");
    expect(r.calls).toEqual(["nobody@other.test", "support@acme.test"]);
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted[0].tenantId).toBe("tenant-2");
  });

  it("skips without fetching the body when no recipient is routed", async () => {
    const fetchBody = vi.fn(async () => body());
    const outcome = await processResendInboundEvent({
      tenantId: null,
      payload: { ...payload, to: "stranger@other.test" },
      fetchBody,
      deps: deps({ routes: routes({}) }),
    });
    expect(outcome).toEqual({ outcome: "skipped", reason: "no_tenant_route" });
    expect(fetchBody).not.toHaveBeenCalled();
  });

  it("uses the given tenant without consulting routes", async () => {
    const d = deps({ routes: routes({}) });
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload,
      fetchBody: async () => body(),
      deps: d,
    });
    expect(outcome.outcome).toBe("imported");
    expect((d.routes as ReturnType<typeof routes>).calls).toEqual([]);
  });

  it("returns a retryable error when route lookup fails", async () => {
    const failing: InboundRouteStore = {
      findApprovedRouteForAddress: async () => {
        throw new Error("route store down");
      },
      approvedResendChannelForTenant: async () => null,
    };
    const outcome = await processResendInboundEvent({
      tenantId: null,
      payload,
      fetchBody: async () => body(),
      deps: deps({ routes: failing }),
    });
    expect(outcome).toEqual({ outcome: "error", retryable: true, message: "route store down" });
  });
});

describe("processResendInboundEvent: body and keywords", () => {
  it("applies the company's sync keywords to the fetched body", async () => {
    const d = deps({ settings: settings(["refund"]) });
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload,
      fetchBody: async () => body({ text: "Hello, nothing relevant." }),
      deps: d,
    });
    expect(outcome).toEqual({ outcome: "skipped_keyword" });
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted).toHaveLength(0);
  });

  it("matches keywords in the body fetched from the API", async () => {
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload,
      fetchBody: async () => body({ text: "I want a REFUND please" }),
      deps: deps({ settings: settings(["refund"]) }),
    });
    expect(outcome.outcome).toBe("imported");
  });

  it("uses the body subject when the webhook payload has none", async () => {
    const d = deps();
    await processResendInboundEvent({
      tenantId: TENANT,
      payload: { ...payload, subject: undefined },
      fetchBody: async () => body({ subject: "From the API" }),
      deps: d,
    });
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted[0].subject).toBe("From the API");
  });

  it("consumes a diagnostic challenge carried in the fetched headers", async () => {
    const d = deps();
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload: { ...payload, subject: "[Amekit Sales and Collect Email Diagnostic] tok-9" },
      fetchBody: async () =>
        body({ headers: { "X-JadeedX-Email-Diagnostic": "tok-9" } }),
      deps: d,
    });
    expect(outcome).toEqual({ outcome: "challenge", kind: "resend_receiving", token: "tok-9" });
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted).toHaveLength(0);
  });

  it("returns a retryable error when the body fetch throws", async () => {
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload,
      fetchBody: async () => {
        throw new Error("Resend 502");
      },
      deps: deps(),
    });
    expect(outcome).toEqual({ outcome: "error", retryable: true, message: "Resend 502" });
  });

  it("returns a retryable error when the body is unavailable", async () => {
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload,
      fetchBody: async () => null,
      deps: deps(),
    });
    expect(outcome.outcome).toBe("error");
    expect(outcome).toMatchObject({ retryable: true });
  });

  it("returns a retryable error when settings cannot be read", async () => {
    const broken: SettingsStore = {
      getCompanySettings: async () => {
        throw new Error("settings down");
      },
      upsertCompanySettings: async () => {},
    };
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload,
      fetchBody: async () => body(),
      deps: deps({ settings: broken }),
    });
    expect(outcome).toEqual({ outcome: "error", retryable: true, message: "settings down" });
  });
});
