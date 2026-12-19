import { Webhook } from "svix";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveSendWebhookSecret = vi.fn();
const createSendWebhookDeps = vi.fn();

vi.mock("@/lib/email-center/webhooks/secret-resolver", () => ({
  resolveSendWebhookSecret: (tenantId: string) => resolveSendWebhookSecret(tenantId),
  resolveSendWebhookSecrets: async (tenantId: string) => {
    const secret = await resolveSendWebhookSecret(tenantId);
    return secret ? [secret] : [];
  },
}));

vi.mock("@/lib/email-center/webhooks/store", () => ({
  createSendWebhookDeps: () => createSendWebhookDeps(),
  resolveTenantForProviderMessage: vi.fn(async () => null),
}));

const { POST } = await import("./route");

const SECRET = `whsec_${Buffer.from("company-a-send-secret-material").toString("base64")}`;
const WRONG_SECRET = `whsec_${Buffer.from("company-b-send-secret-material").toString("base64")}`;
const BODY = JSON.stringify({ type: "email.delivered", data: { email_id: "re_1", to: ["c@example.com"] } });

function signed(body: string, secret: string, msgId = "msg_route_1") {
  const timestamp = new Date();
  return {
    "svix-id": msgId,
    "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign(msgId, timestamp, body),
  };
}

function makeRequest(body: string, headers: Record<string, string>) {
  return new Request("https://erp.example.com/api/webhooks/resend-send/tenant_a", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

function makeDeps() {
  const claimed = new Set<string>();
  return {
    events: {
      claim: vi.fn(async ({ svixId }: { svixId: string }) => {
        if (claimed.has(svixId)) return "duplicate" as const;
        claimed.add(svixId);
        return "claimed" as const;
      }),
      complete: vi.fn(async () => undefined),
      release: vi.fn(async () => undefined),
    },
    messages: {
      findByProviderMessageId: vi.fn(async () => ({ id: "row_1", status: "sent" as const, toEmails: [] })),
      updateMessageStatus: vi.fn(async () => undefined),
    },
    suppressions: { add: vi.fn(async () => undefined) },
  };
}

const context = { params: Promise.resolve({ tenantId: "tenant_a" }) };

beforeEach(() => {
  vi.clearAllMocks();
  resolveSendWebhookSecret.mockResolvedValue(SECRET);
  createSendWebhookDeps.mockReturnValue(makeDeps());
});

describe("POST /api/webhooks/resend-send/[tenantId]", () => {
  it("returns 404 for the platform id, which has its own route", async () => {
    const response = await POST(makeRequest(BODY, signed(BODY, SECRET)), {
      params: Promise.resolve({ tenantId: "platform" }),
    });
    expect(response.status).toBe(404);
    expect(resolveSendWebhookSecret).not.toHaveBeenCalled();
  });

  it("returns 503 without processing when the company secret is not configured", async () => {
    resolveSendWebhookSecret.mockResolvedValueOnce(null);
    const response = await POST(makeRequest(BODY, signed(BODY, SECRET)), context);

    expect(response.status).toBe(503);
    expect(resolveSendWebhookSecret).toHaveBeenCalledWith("tenant_a");
    expect(createSendWebhookDeps).not.toHaveBeenCalled();
  });

  it("returns 400 for a signature made with another company's secret", async () => {
    const response = await POST(makeRequest(BODY, signed(BODY, WRONG_SECRET)), context);
    expect(response.status).toBe(400);
    expect(createSendWebhookDeps).not.toHaveBeenCalled();
  });

  it("returns 400 when the signing headers are missing", async () => {
    const response = await POST(makeRequest(BODY, {}), context);
    expect(response.status).toBe(400);
  });

  it("returns 200 and applies the event for a correctly signed delivery", async () => {
    const deps = makeDeps();
    createSendWebhookDeps.mockReturnValueOnce(deps);

    const response = await POST(makeRequest(BODY, signed(BODY, SECRET)), context);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true, outcome: "applied" });
    expect(deps.messages.updateMessageStatus).toHaveBeenCalledWith(
      "tenant_a",
      "row_1",
      expect.objectContaining({ status: "delivered" }),
    );
  });

  it("returns 200 with outcome duplicate on a redelivery", async () => {
    const deps = makeDeps();
    createSendWebhookDeps.mockReturnValue(deps);
    const headers = signed(BODY, SECRET, "msg_same");

    await POST(makeRequest(BODY, headers), context);
    const response = await POST(makeRequest(BODY, headers), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, outcome: "duplicate" });
  });

  it("returns 400 for a verified body without email_id", async () => {
    const body = JSON.stringify({ type: "email.delivered", data: {} });
    const response = await POST(makeRequest(body, signed(body, SECRET)), context);
    expect(response.status).toBe(400);
  });

  it("returns 500 when processing fails, so the provider retries", async () => {
    const deps = makeDeps();
    deps.events.claim.mockRejectedValueOnce(new Error("connection refused"));
    createSendWebhookDeps.mockReturnValueOnce(deps);

    const response = await POST(makeRequest(BODY, signed(BODY, SECRET)), context);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("connection refused");
  });
});
