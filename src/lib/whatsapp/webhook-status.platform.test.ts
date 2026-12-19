import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  usageTenant: null as string | null,
  billingTenant: null as string | null,
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  pricingCalls: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cpu-meter", () => ({ meterCpu: async (_label: string, fn: () => unknown) => fn() }));
vi.mock("@/lib/collections/whatsapp-billing/service", () => ({
  applyBillingStatusUpdate: vi.fn(),
  redactStoredError: (value: string) => value,
  rememberPendingReceipt: vi.fn(),
}));
vi.mock("@/lib/whatsapp/pricing/usage-events", () => ({
  updateInboxReceiptPricing: async (args: unknown) => {
    state.pricingCalls.push(args);
  },
  updateWhatsAppUsageEventStatus: vi.fn(),
}));
vi.mock("@/lib/whatsapp/inbox/server", () => ({
  check: <T,>(result: { data: T; error: { message: string } | null }) => {
    if (result.error) throw new Error(result.error.message);
    return result.data;
  },
  sb: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      return { data: true, error: null };
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        limit: () => builder,
        maybeSingle: async () => {
          const tenantId = table === "WhatsAppApiUsageEvent" ? state.usageTenant : state.billingTenant;
          return { data: tenantId ? { tenantId } : null, error: null };
        },
      };
      return builder;
    },
  }),
}));

import { applyPlatformInboxStatus } from "./webhook-status";

const input = {
  phoneNumberId: "platform-phone",
  providerMessageId: "wamid.1",
  status: "delivered",
  at: "2026-12-11T10:00:00.000Z",
};

describe("applyPlatformInboxStatus", () => {
  beforeEach(() => {
    state.usageTenant = null;
    state.billingTenant = null;
    state.rpcCalls = [];
    state.pricingCalls = [];
  });

  it("finds the company from the send's usage event and updates its inbox receipt", async () => {
    state.usageTenant = "tenant-a";
    await applyPlatformInboxStatus(input);
    expect(state.rpcCalls).toEqual([
      {
        fn: "receipt_whatsapp_inbox",
        args: { p_tenant: "tenant-a", p_phone: "platform-phone", p_wamid: "wamid.1", p_status: "delivered" },
      },
    ]);
  });

  it("falls back to the billing message when there is no usage event", async () => {
    state.billingTenant = "tenant-b";
    await applyPlatformInboxStatus(input);
    expect(state.rpcCalls[0]?.args).toMatchObject({ p_tenant: "tenant-b" });
  });

  it("skips messages that belong to no company, such as sign-in codes", async () => {
    await applyPlatformInboxStatus(input);
    expect(state.rpcCalls).toHaveLength(0);
  });

  it("marks a number that is not on WhatsApp so the inbox can show it", async () => {
    state.usageTenant = "tenant-a";
    await applyPlatformInboxStatus({ ...input, status: "failed", recipientId: "923001234567", notOnWhatsApp: true });
    expect(state.rpcCalls.map((call) => call.fn)).toEqual(["receipt_whatsapp_inbox", "mark_whatsapp_not_on_whatsapp"]);
    expect(state.rpcCalls[1]?.args).toMatchObject({ p_tenant: "tenant-a", p_recipient: "923001234567" });
  });

  it("records Meta pricing on the inbox receipt", async () => {
    state.usageTenant = "tenant-a";
    await applyPlatformInboxStatus({ ...input, pricing: { billable: true, category: "utility", model: "PMP" } });
    expect(state.pricingCalls).toHaveLength(1);
  });
});
