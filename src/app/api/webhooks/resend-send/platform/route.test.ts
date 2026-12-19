import { Webhook } from "svix";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveSendWebhookSecret = vi.fn();
const resolveSendWebhookSecrets = vi.fn();
const resolveTenantForProviderMessage = vi.fn();
const createSendWebhookDeps = vi.fn();

vi.mock("@/lib/email-center/webhooks/secret-resolver", () => ({
  resolveSendWebhookSecret: (tenantId: string) => resolveSendWebhookSecret(tenantId),
  resolveSendWebhookSecrets: async (tenantId: string) => {
    const configured = await resolveSendWebhookSecrets(tenantId);
    if (configured) return configured;
    const secret = await resolveSendWebhookSecret(tenantId);
    return secret ? [secret] : [];
  },
}));

vi.mock("@/lib/email-center/webhooks/store", () => ({
  createSendWebhookDeps: () => createSendWebhookDeps(),
  resolveTenantForProviderMessage: (id: string) => resolveTenantForProviderMessage(id),
}));

const { POST } = await import("./route");

const SECRET = `whsec_${Buffer.from("platform-send-secret-material").toString("base64")}`;
const WRONG_SECRET = `whsec_${Buffer.from("not-the-platform-secret").toString("base64")}`;
const BODY = JSON.stringify({ type: "email.bounced", data: { email_id: "re_managed_1", to: ["c@example.com"] } });

function signed(body: string, secret: string, msgId = "msg_platform_1") {
  const timestamp = new Date();
  return {
    "svix-id": msgId,
    "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign(msgId, timestamp, body),
  };
}

function makeRequest(body: string, headers: Record<string, string>) {
  return new Request("https://erp.example.com/api/webhooks/resend-send/platform", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

function makeDeps() {
  return {
    events: {
      claim: vi.fn(async () => "claimed" as const),
      complete: vi.fn(async () => undefined),
      release: vi.fn(async () => undefined),
    },
    messages: {
      findByProviderMessageId: vi.fn(async () => ({ id: "row_managed", status: "sent" as const, toEmails: [] })),
      updateMessageStatus: vi.fn(async () => undefined),
    },
    suppressions: { add: vi.fn(async () => undefined) },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resolveSendWebhookSecret.mockResolvedValue(SECRET);
  resolveTenantForProviderMessage.mockResolvedValue("tenant_owner");
  createSendWebhookDeps.mockReturnValue(makeDeps());
});

describe("POST /api/webhooks/resend-send/platform", () => {
  it("returns 503 without processing when the platform secret is not configured", async () => {
    resolveSendWebhookSecret.mockResolvedValueOnce(null);
    const response = await POST(makeRequest(BODY, signed(BODY, SECRET)));

    expect(response.status).toBe(503);
    expect(resolveSendWebhookSecret).toHaveBeenCalledWith("platform");
    expect(createSendWebhookDeps).not.toHaveBeenCalled();
  });

  it("accepts an event signed with a fallback account's secret", async () => {
    resolveSendWebhookSecret.mockResolvedValue(SECRET);
    const FALLBACK_SECRET = `whsec_${Buffer.from("fallback-account-secret").toString("base64")}`;
    vi.mocked(resolveSendWebhookSecrets).mockResolvedValueOnce([SECRET, FALLBACK_SECRET]);

    const response = await POST(makeRequest(BODY, signed(BODY, FALLBACK_SECRET)));

    expect(response.status).toBe(200);
  });

  it("returns 400 for a signature made with a different secret", async () => {
    const response = await POST(makeRequest(BODY, signed(BODY, WRONG_SECRET)));
    expect(response.status).toBe(400);
    expect(resolveTenantForProviderMessage).not.toHaveBeenCalled();
  });

  it("resolves the owning tenant from the ledger row before applying the event", async () => {
    const deps = makeDeps();
    createSendWebhookDeps.mockReturnValueOnce(deps);

    const response = await POST(makeRequest(BODY, signed(BODY, SECRET)));

    expect(response.status).toBe(200);
    expect(resolveTenantForProviderMessage).toHaveBeenCalledWith("re_managed_1");
    expect(deps.messages.findByProviderMessageId).toHaveBeenCalledWith("tenant_owner", "re_managed_1");
    expect(await response.json()).toEqual({ ok: true, outcome: "applied" });
  });

  it("falls back to the platform tenant when no ledger row matches, and records unknown_message", async () => {
    resolveTenantForProviderMessage.mockResolvedValueOnce(null);
    const deps = makeDeps();
    deps.messages.findByProviderMessageId.mockResolvedValueOnce(null as never);
    createSendWebhookDeps.mockReturnValueOnce(deps);

    const response = await POST(makeRequest(BODY, signed(BODY, SECRET)));

    expect(deps.messages.findByProviderMessageId).toHaveBeenCalledWith("platform", "re_managed_1");
    expect(await response.json()).toEqual({ ok: true, outcome: "unknown_message" });
  });

  it("returns 400 when the verified body has no email_id", async () => {
    const body = JSON.stringify({ type: "email.sent", data: {} });
    const response = await POST(makeRequest(body, signed(body, SECRET)));
    expect(response.status).toBe(400);
  });
});
