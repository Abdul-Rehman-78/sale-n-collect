import { Webhook } from "svix";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveReceivingWebhookSecret = vi.fn();
const findApprovedRouteForAddress = vi.fn();
const createInboundDeps = vi.fn();
const processResendInboundEvent = vi.fn();

vi.mock("@/lib/email-center/webhooks/secret-resolver", () => ({
  resolveReceivingWebhookSecret: (tenantId: string) => resolveReceivingWebhookSecret(tenantId),
  resolveResendApiKeys: vi.fn(async () => []),
}));

vi.mock("@/lib/email-center/store", () => ({
  createEmailCenterStores: () => ({
    connections: { getConnectionState: async () => null },
    inboundRoutes: {
      findApprovedRouteForAddress: (address: string) => findApprovedRouteForAddress(address),
    },
  }),
}));

vi.mock("@/lib/email-center/webhooks/inbound-deps", () => ({
  createInboundDeps: () => createInboundDeps(),
}));

vi.mock("@/lib/email-center/inbound/resend-inbound", () => ({
  processResendInboundEvent: (args: unknown) => processResendInboundEvent(args),
}));

const { POST } = await import("./route");

const PLATFORM_SECRET = `whsec_${Buffer.from("platform-receiving-secret-material").toString("base64")}`;
const WRONG_SECRET = `whsec_${Buffer.from("some-company-receiving-secret").toString("base64")}`;
const RECEIVED = JSON.stringify({
  type: "email.received",
  data: { email_id: "in_shared_1", to: ["Sales Team <sales@shared.example>"], cc: ["ops@shared.example"] },
});
const SENTINEL_DEPS = { sentinel: "inbound-deps" };

function signed(body: string, secret: string, msgId = "msg_shared_1") {
  const timestamp = new Date();
  return {
    "svix-id": msgId,
    "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign(msgId, timestamp, body),
  };
}

function makeRequest(body: string, headers: Record<string, string>) {
  return new Request("https://erp.example.com/api/webhooks/resend-inbound", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resolveReceivingWebhookSecret.mockResolvedValue(PLATFORM_SECRET);
  findApprovedRouteForAddress.mockResolvedValue(null);
  createInboundDeps.mockReturnValue(SENTINEL_DEPS);
  processResendInboundEvent.mockResolvedValue({ outcome: "imported", messageId: "m1" });
});

describe("POST /api/webhooks/resend-inbound", () => {
  it("returns 503 when the platform receiving secret is not configured", async () => {
    resolveReceivingWebhookSecret.mockResolvedValueOnce(null);
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, PLATFORM_SECRET)));

    expect(response.status).toBe(503);
    expect(resolveReceivingWebhookSecret).toHaveBeenCalledWith("platform");
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("returns 400 for a signature that does not match the platform secret", async () => {
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, WRONG_SECRET)));
    expect(response.status).toBe(400);
  });

  it("returns 200 skipped when no approved shared route matches the recipients", async () => {
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, PLATFORM_SECRET)));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, skipped: true, reason: "recipient_not_routed" });
    expect(findApprovedRouteForAddress).toHaveBeenCalledWith("sales@shared.example");
    expect(findApprovedRouteForAddress).toHaveBeenCalledWith("ops@shared.example");
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("ignores a matching route on another channel", async () => {
    findApprovedRouteForAddress.mockResolvedValueOnce({ tenantId: "tenant_org", channel: "resend_org" });
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, PLATFORM_SECRET)));

    expect(await response.json()).toMatchObject({ skipped: true, reason: "recipient_not_routed" });
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("resolves the tenant from the recipient address and processes the event for it", async () => {
    findApprovedRouteForAddress.mockImplementation(async (address: string) =>
      address === "sales@shared.example" ? { tenantId: "tenant_shared", channel: "resend_shared" } : null,
    );

    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, PLATFORM_SECRET)));

    expect(response.status).toBe(200);
    expect(processResendInboundEvent).toHaveBeenCalledTimes(1);
    const args = processResendInboundEvent.mock.calls[0]?.[0] as { tenantId: string; payload: { email_id: string } };
    expect(args.tenantId).toBe("tenant_shared");
    expect(args.payload.email_id).toBe("in_shared_1");
  });

  it("returns 503 when inbound processing dependencies are not wired", async () => {
    findApprovedRouteForAddress.mockResolvedValueOnce({ tenantId: "tenant_shared", channel: "resend_shared" });
    createInboundDeps.mockReturnValueOnce(null);
    const response = await POST(makeRequest(RECEIVED, signed(RECEIVED, PLATFORM_SECRET)));

    expect(response.status).toBe(503);
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("skips non-received events before looking up any route", async () => {
    const body = JSON.stringify({ type: "email.bounced", data: { email_id: "x", to: ["a@b.co"] } });
    const response = await POST(makeRequest(body, signed(body, PLATFORM_SECRET)));

    expect(await response.json()).toMatchObject({ skipped: true, reason: "event_type" });
    expect(findApprovedRouteForAddress).not.toHaveBeenCalled();
  });
});
