import { beforeEach, it, expect, vi } from "vitest";
const state = vi.hoisted(() => ({
  keys: new Set(["whatsapp.inbox.view", "whatsapp.inbox.send"]),
  source: "own",
  phone: "phone-a",
  bypass: false,
  loads: 0,
  webhook: {
    verifiedAt: "2026-10-30",
    phoneNumberId: "phone-a",
    wabaId: "waba-a",
  },
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: { id: "staff-a" },
    permissions: { keys: state.keys, isSuperadminBypass: state.bypass },
  }),
}));
vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: async () => "tenant-a",
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  loadCompanyWhatsAppConnection: async () => {
    state.loads += 1;
    return {
      accountSource: state.source,
      phoneNumberId: "phone-a",
      wabaId: "waba-a",
      accessTokenEncrypted: "encrypted",
    };
  },
  resolveCompanyWhatsAppSendingAccountFromRow: (_tenant: string, row: { phoneNumberId: string }) => ({
    status: "ready",
    source: state.source,
    phoneNumberId: state.phone,
    accessToken: "token",
    rowPhoneNumberId: row.phoneNumberId,
  }),
  resolveCompanyWhatsAppSendingAccount: async () => ({
    status: "ready",
    source: state.source,
    phoneNumberId: state.phone,
    accessToken: "token",
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: state.webhook, error: null }),
      };
      return chain;
    },
  }),
}));
import { access, accessSendOnly, clearInboxConnectionCache, send } from "./server";
beforeEach(() => {
  clearInboxConnectionCache();
  state.keys = new Set(["whatsapp.inbox.view", "whatsapp.inbox.send"]);
  state.source = "own";
  state.phone = "phone-a";
  state.bypass = false;
});
it("reuses the connection row for reads and reloads it for sends", async () => {
  state.loads = 0;
  await access();
  await access();
  expect(state.loads).toBe(1);
  await access(true);
  expect(state.loads).toBe(2);
});
it("reloads the connection row for non-send callers that ask for a fresh one", async () => {
  state.loads = 0;
  await access();
  await access(false, true);
  expect(state.loads).toBe(2);
  await access(false);
  expect(state.loads).toBe(2);
});
it("permits scoped own-account viewing and sending", async () => {
  expect((await access(true)).tenant).toBe("tenant-a");
});
it("requires staff view access", async () => {
  state.keys.clear();
  await expect(access()).rejects.toThrow("Forbidden");
});
it("keeps view-only staff from sending", async () => {
  state.keys.delete("whatsapp.inbox.send");
  expect((await access()).canSend).toBe(false);
  await expect(access(true)).rejects.toThrow("Forbidden");
});
it("enforces own-account eligibility even for acting superadmins", async () => {
  state.bypass = true;
  state.source = "platform";
  await expect(access()).rejects.toThrow("Company-owned");
});
it("refuses a sender changed during credential resolution", async () => {
  state.phone = "phone-b";
  await expect(access(true)).rejects.toThrow("connection changed");
});

it("gives a company on the shared Amekit Sales and Collect number a send-only context", async () => {
  process.env.WHATSAPP_PHONE_NUMBER_ID = "platform-phone";
  process.env.WHATSAPP_ACCESS_TOKEN = "platform-token";
  state.source = "platform";
  const ctx = await accessSendOnly();
  expect(ctx).not.toBeNull();
  expect(ctx).toMatchObject({
    tenant: "tenant-a",
    sendOnly: true,
    canSend: true,
    canAssign: false,
    canConfirmPayment: false,
    verified: false,
  });
  expect(ctx?.row.phoneNumberId).toBe("platform-phone");
  expect(ctx?.account.status).not.toBe("ready");
  // Every other write path still goes through access(), which keeps requiring a company-owned account.
  await expect(access(true)).rejects.toThrow("Company-owned");
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
});
it("lets only a sender with the send permission take the send-only context for an apology", async () => {
  process.env.WHATSAPP_PHONE_NUMBER_ID = "platform-phone";
  process.env.WHATSAPP_ACCESS_TOKEN = "platform-token";
  state.source = "platform";
  state.keys.delete("whatsapp.inbox.send");
  expect((await accessSendOnly())?.canSend).toBe(false);
  await expect(accessSendOnly(true)).rejects.toThrow("Forbidden");
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
});
it("refuses any send from the shared number other than an apology template", async () => {
  process.env.WHATSAPP_PHONE_NUMBER_ID = "platform-phone";
  process.env.WHATSAPP_ACCESS_TOKEN = "platform-token";
  state.source = "platform";
  const ctx = await accessSendOnly();
  const request = {
    conversationId: "conversation-a",
    requestId: "11111111-1111-4111-8111-111111111111",
    payload: { type: "text", text: "hello" },
  } as unknown as Parameters<typeof send>[1];
  if (!ctx) throw new Error("expected a send-only context");
  await expect(send(ctx, request)).rejects.toThrow("Only apology templates");
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
});
it("defers to the normal inbox for a company with its own connected account", async () => {
  process.env.WHATSAPP_PHONE_NUMBER_ID = "platform-phone";
  state.source = "own";
  expect(await accessSendOnly()).toBeNull();
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
});
it("keeps the read-only view behind the inbox view permission", async () => {
  process.env.WHATSAPP_PHONE_NUMBER_ID = "platform-phone";
  state.source = "platform";
  state.keys.clear();
  await expect(accessSendOnly()).rejects.toThrow("Forbidden");
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
});
it("is unavailable when the platform number is not configured", async () => {
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  state.source = "platform";
  await expect(accessSendOnly()).rejects.toThrow("not configured");
});
