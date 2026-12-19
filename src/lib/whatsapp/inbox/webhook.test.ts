import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
const mock = vi.hoisted(() => ({
  reaction: vi.fn().mockResolvedValue(true),
  rpc: vi.fn().mockResolvedValue({ data: { inserted: true, aiRunId: "11111111-1111-4111-8111-111111111111" }, error: null }),
  connection: {
    accountSource: "own",
    phoneNumberId: "phone-a",
    wabaId: "waba-a",
    accessTokenEncrypted: "token",
  },
  config: {
    tenantId: "tenant-a",
    appId: "app-a",
    phoneNumberId: "phone-a",
    wabaId: "waba-a",
    appSecretEncrypted: "secret",
    verifyTokenEncrypted: "verify",
  },
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/collections/whatsapp-billing/service", () => ({
  applyBillingStatusUpdate: vi.fn(),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  loadCompanyWhatsAppConnection: () => mock.connection,
}));
vi.mock("@/lib/whatsapp/inbox/server", async () => {
  const signature = await import("./signature");
  return {
    ...signature,
    check: (r: { data: unknown; error: unknown }) => r.data,
    decryptLlmSecret: (s: string) => s,
    copyMedia: vi.fn(),
    recordInboundReaction: mock.reaction,
    sb: () => ({
      rpc: mock.rpc,
      from: () => {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: () => ({ data: mock.config, error: null }),
          update: () => chain,
        };
        return chain;
      },
    }),
  };
});
import { GET, POST } from "@/app/api/whatsapp/webhook/[webhookKey]/route";
const params = {
  params: Promise.resolve({
    webhookKey: "11111111-1111-4111-8111-111111111111",
  }),
};
const textMessage = {
  id: "wamid-1",
  from: "923001234567",
  timestamp: String(Math.floor(Date.now() / 1000)),
  type: "text",
  text: { body: "Hello" },
};
function request(waba = "waba-a", phone = "phone-a", valid = true, message: Record<string, unknown> = textMessage) {
  const raw = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: waba,
        changes: [
          {
            value: {
              metadata: { phone_number_id: phone },
              messages: [message],
            },
          },
        ],
      },
    ],
  });
  return new Request("https://erp.test/webhook", {
    method: "POST",
    headers: {
      "x-hub-signature-256": valid
        ? "sha256=" + createHmac("sha256", "secret").update(raw).digest("hex")
        : "forged",
    },
    body: raw,
  });
}
beforeEach(() => {
  mock.rpc.mockClear();
  mock.reaction.mockClear();
  mock.connection.accountSource = "own";
  mock.config.appId = "app-a";
  mock.config.appSecretEncrypted = "secret";
});
describe("company receiving webhook", () => {
  it("rejects forged signatures", async () => {
    expect(
      (await POST(request(undefined, undefined, false), params)).status,
    ).toBe(403);
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("does not activate a webhook before its Meta credentials are saved", async () => {
    mock.config.appId = "";
    mock.config.appSecretEncrypted = "";
    expect((await POST(request(), params)).status).toBe(403);
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("never ingests platform-account traffic", async () => {
    mock.connection.accountSource = "platform";
    expect((await POST(request(), params)).status).toBe(403);
  });
  it.each([
    ["other-waba", "phone-a"],
    ["waba-a", "other-phone"],
  ])("ignores mismatched WABA/sender %s %s", async (w, p) => {
    expect((await POST(request(w, p), params)).status).toBe(200);
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("routes authenticated inbound to the callback tenant", async () => {
    expect((await POST(request(), params)).status).toBe(200);
    expect(mock.rpc).toHaveBeenCalledWith(
      "ingest_whatsapp_inbox",
      expect.objectContaining({
        p_tenant: "tenant-a",
        p_phone: "phone-a",
        p_recipient: "923001234567",
        p_payload: expect.objectContaining({ text: "Hello" }),
      }),
    );
  });
  it("stores a customer reaction on the reacted-to message instead of ingesting a fake message", async () => {
    const reaction = {
      id: "wamid-react",
      from: "923001234567",
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: "reaction",
      reaction: { message_id: "wamid-target", emoji: "👍" },
    };
    expect((await POST(request(undefined, undefined, true, reaction), params)).status).toBe(200);
    expect(mock.reaction).toHaveBeenCalledWith("tenant-a", "phone-a", "wamid-target", "923001234567", "👍");
    expect(mock.rpc).not.toHaveBeenCalledWith("ingest_whatsapp_inbox", expect.anything());
  });
  it("clears the reaction when the customer removes it", async () => {
    const reaction = {
      id: "wamid-react-2",
      from: "923001234567",
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: "reaction",
      reaction: { message_id: "wamid-target" },
    };
    expect((await POST(request(undefined, undefined, true, reaction), params)).status).toBe(200);
    expect(mock.reaction).toHaveBeenCalledWith("tenant-a", "phone-a", "wamid-target", "923001234567", undefined);
  });
  it("never ingests a reaction, even one that arrives without a target message id", async () => {
    const reaction = {
      id: "wamid-react-3",
      from: "923001234567",
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: "reaction",
      reaction: {},
    };
    expect((await POST(request(undefined, undefined, true, reaction), params)).status).toBe(200);
    expect(mock.reaction).not.toHaveBeenCalled();
    expect(mock.rpc).not.toHaveBeenCalledWith("ingest_whatsapp_inbox", expect.anything());
  });
  it("rejects an incorrect challenge verification token", async () => {
    expect(
      (
        await GET(
          new Request(
            "https://erp.test/webhook?hub.mode=subscribe&hub.verify_token=wrong",
          ),
          params,
        )
      ).status,
    ).toBe(403);
  });
});
