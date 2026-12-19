import { Webhook } from "svix";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveReceivingWebhookSecret = vi.fn();
const createInboundDeps = vi.fn();
const processResendInboundEvent = vi.fn();

vi.mock("@/lib/email-center/webhooks/secret-resolver", () => ({
  resolveReceivingWebhookSecret: (tenantId: string) => resolveReceivingWebhookSecret(tenantId),
  resolveResendApiKeys: vi.fn(async () => []),
}));

vi.mock("@/lib/email-center/webhooks/inbound-deps", () => ({
  createInboundDeps: () => createInboundDeps(),
}));

const getConnectionState = vi.fn().mockResolvedValue(null);

vi.mock("@/lib/email-center/store", () => ({
  createEmailCenterStores: () => ({
    connections: { getConnectionState: (...args: unknown[]) => getConnectionState(...args) },
  }),
}));

vi.mock("@/lib/email-center/inbound/resend-inbound", () => ({
  processResendInboundEvent: (args: unknown) => processResendInboundEvent(args),
}));

const { POST } = await import("./route");

const SECRET = `whsec_${Buffer.from("company-a-receiving-secret").toString("base64")}`;
const WRONG_SECRET = `whsec_${Buffer.from("company-b-receiving-secret").toString("base64")}`;
const RECEIVED = JSON.stringify({ type: "email.received", data: { email_id: "in_1", to: ["support@acme.example"] } });
const SENTINEL_DEPS = { sentinel: "inbound-deps" };

function signed(body: string, secret: string, msgId = "msg_in_1") {
  const timestamp = new Date();
  return {
    "svix-id": msgId,
    "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign(msgId, timestamp, body),
  };
}

function makeRequest(body: string, headers: Record<string, string>) {
  return new Request("https://erp.example.com/api/webhooks/resend-inbound/tenant_a", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

const context = { params: Promise.resolve({ tenantId: "tenant_a" }) };

beforeEach(() => {
  vi.clearAllMocks();
  resolveReceivingWebhookSecret.mockResolvedValue(SECRET);
  createInboundDeps.mockReturnValue(SENTINEL_DEPS);
  processResendInboundEvent.mockResolvedValue({ outcome: "imported", messageId: "m1" });
});

describe("POST /api/webhooks/resend-inbound/[tenantId]", () => {
  it("returns 503 without processing when the company receiving secret is not configured", async () => {
    resolveReceivingWebhookSecret.mockResolvedValueOnce(null);
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, SECRET)), context);

    expect(response.status).toBe(503);
    expect(resolveReceivingWebhookSecret).toHaveBeenCalledWith("tenant_a");
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("returns 400 for a signature made with another secret", async () => {
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, WRONG_SECRET)), context);
    expect(response.status).toBe(400);
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("returns 400 when the signing headers are missing", async () => {
    const response = await POST(makeRequest(RECEIVED, {}), context);
    expect(response.status).toBe(400);
  });

  it("skips events other than email.received without processing", async () => {
    const body = JSON.stringify({ type: "email.delivered", data: { email_id: "x" } });
    const response = await POST(makeRequest(body, signed(body, SECRET)), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, skipped: true, reason: "event_type" });
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("returns 400 when a received event has no email_id", async () => {
    const body = JSON.stringify({ type: "email.received", data: {} });
    const response = await POST(makeRequest(body, signed(body, SECRET)), context);
    expect(response.status).toBe(400);
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("returns 503 when inbound processing dependencies are not wired, so Resend retries", async () => {
    createInboundDeps.mockReturnValueOnce(null);
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, SECRET)), context);

    expect(response.status).toBe(503);
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("passes the URL tenant, the narrowed payload and the deps to the inbound processor", async () => {
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, SECRET)), context);

    expect(response.status).toBe(200);
    expect(processResendInboundEvent).toHaveBeenCalledTimes(1);
    const args = processResendInboundEvent.mock.calls[0]?.[0] as {
      tenantId: string;
      payload: { email_id: string };
      deps: unknown;
      fetchBody: unknown;
    };
    expect(args.tenantId).toBe("tenant_a");
    expect(args.payload.email_id).toBe("in_1");
    expect(args.deps).toBe(SENTINEL_DEPS);
    expect(typeof args.fetchBody).toBe("function");
  });

  it("returns 404 for the platform id", async () => {
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, SECRET)), {
      params: Promise.resolve({ tenantId: "platform" }),
    });
    expect(response.status).toBe(404);
  });
});
