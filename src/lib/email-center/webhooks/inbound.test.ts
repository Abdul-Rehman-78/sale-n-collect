import { beforeEach, describe, expect, it, vi } from "vitest";

const processResendInboundEvent = vi.fn().mockResolvedValue({ outcome: "imported" });
const getConnectionState = vi.fn();
const findApprovedRouteForAddress = vi.fn().mockResolvedValue(null);
const verifySvixWebhook = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/email-center/inbound/resend-inbound", () => ({
  processResendInboundEvent: (args: unknown) => processResendInboundEvent(args),
}));
vi.mock("@/lib/email-center/store", () => ({
  createEmailCenterStores: () => ({
    connections: { getConnectionState: (...args: unknown[]) => getConnectionState(...args) },
    inboundRoutes: { findApprovedRouteForAddress: (address: unknown) => findApprovedRouteForAddress(address) },
  }),
}));
vi.mock("./inbound-deps", () => ({ createInboundDeps: () => ({}) }));
vi.mock("./secret-resolver", () => ({
  resolveReceivingWebhookSecret: async () => "whsec_test",
  resolveResendApiKeys: async () => [],
}));
vi.mock("./verify", () => ({
  verifySvixWebhook: (...args: unknown[]) => verifySvixWebhook(...args),
}));

const { handleInboundRequest } = await import("./inbound");

const RECEIVED = {
  type: "email.received",
  data: { email_id: "em_1", from: "buyer@example.test", to: ["billing@acme.test"], subject: "Hi" },
};

function request(): Request {
  return new Request("https://app.test/api/email-center/inbound", { method: "POST", body: "{}" });
}

function state(health: string, active: boolean) {
  return { health, active };
}

describe("handleInboundRequest: paused receive", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifySvixWebhook.mockReturnValue({ payload: RECEIVED });
    getConnectionState.mockResolvedValue(state("ready", true));
    findApprovedRouteForAddress.mockResolvedValue(null);
  });

  it("acknowledges and drops mail while a ready company route is paused", async () => {
    getConnectionState.mockResolvedValue(state("ready", false));

    const response = await handleInboundRequest(request(), { kind: "company", tenantId: "tenant-a" });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, skipped: true, reason: "receive_paused" });
    expect(getConnectionState).toHaveBeenCalledWith("tenant-a", "resend_receiving");
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });

  it("imports mail while the company route is ready and switched on", async () => {
    const response = await handleInboundRequest(request(), { kind: "company", tenantId: "tenant-a" });

    expect(response.status).toBe(200);
    expect(processResendInboundEvent).toHaveBeenCalledTimes(1);
  });

  it("still accepts the diagnostic challenge while the route is verifying", async () => {
    getConnectionState.mockResolvedValue(state("verifying", false));

    const response = await handleInboundRequest(request(), { kind: "company", tenantId: "tenant-a" });

    expect(response.status).toBe(200);
    expect(processResendInboundEvent).toHaveBeenCalledTimes(1);
  });

  it("does not hold mail for a company that never set up receiving", async () => {
    getConnectionState.mockResolvedValue(null);

    const response = await handleInboundRequest(request(), { kind: "company", tenantId: "tenant-a" });

    expect(response.status).toBe(200);
    expect(processResendInboundEvent).toHaveBeenCalledTimes(1);
  });

  it("checks the platform receive route for shared addresses and drops mail when it is paused", async () => {
    findApprovedRouteForAddress.mockResolvedValue({ channel: "resend_shared", tenantId: "tenant-b" } as never);
    getConnectionState.mockResolvedValue(state("ready", false));

    const response = await handleInboundRequest(request(), { kind: "shared" });

    expect(response.status).toBe(200);
    expect(getConnectionState).toHaveBeenCalledWith(expect.any(String), "platform_resend_receiving");
    expect(processResendInboundEvent).not.toHaveBeenCalled();
  });
});
