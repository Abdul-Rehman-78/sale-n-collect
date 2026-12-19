import { describe, expect, it, vi } from "vitest";
import type { EmailMessageRow, SendEmailInput } from "../contracts";
import { confirmDeliveryCode } from "../diagnostics/delivery-code";
import { startVerification } from "../diagnostics/run";
import { createFakeWorld, rowKey, settingsRow, stateRow, json } from "../diagnostics/test-fakes";
import { sendEmail, type GatewayTransports, type SendGatewayDeps } from "./gateway";

const TENANT = "acme-tenant";
const INBOX = "owner@acme.com";
const PLATFORM_FROM = "hi@platform.test";
const SUPPORT = "support@platform.test";
const ACTOR = { userId: "u1", email: "admin@acme.com" };

const MANUAL: SendEmailInput = {
  tenantId: TENANT,
  lane: "manual",
  purpose: "document",
  to: "buyer@example.test",
  subject: "Invoice SI-1",
  html: "<p>Invoice</p>",
  idempotencyKey: "idem-key-0001",
};

/**
 * Gateway deps built on the diagnostics in-memory world, so the send reads the same settings
 * and provider rows the verification wrote. Only the transport is a mock.
 */
function gatewayOn(world: ReturnType<typeof createFakeWorld>) {
  const rows: EmailMessageRow[] = [];
  const resendSend = vi.fn<(payload: Record<string, unknown>) => Promise<{ providerMessageId: string; rfcMessageId: string }>>(
    async () => ({ providerMessageId: "pm_1", rfcMessageId: "<rfc-1@resend.test>" }),
  );
  const transports: GatewayTransports = {
    resend: { transport: "resend", send: resendSend as GatewayTransports["resend"]["send"] },
    smtp: { transport: "smtp", send: vi.fn(async () => ({ providerMessageId: "s", rfcMessageId: "<s@x>" })) },
    gmail: { transport: "gmail", send: vi.fn(async () => ({ providerMessageId: "g", rfcMessageId: "<g@x>" })) },
  };
  const deps: SendGatewayDeps = {
    settings: world.deps.settings,
    providers: world.deps.providers,
    connections: world.deps.states,
    messages: {
      findByIdempotencyKey: vi.fn(async (tenantId: string, key: string) =>
        rows.find((row) => row.tenantId === tenantId && row.idempotencyKey === key) ?? null,
      ),
      insertMessage: vi.fn(async (row: EmailMessageRow) => {
        rows.push({ ...row });
      }),
      updateMessageStatus: vi.fn(async (tenantId: string, id: string, patch: Record<string, unknown>) => {
        const row = rows.find((candidate) => candidate.id === id && candidate.tenantId === tenantId);
        if (row) Object.assign(row, patch);
      }),
      listForDomain: vi.fn(async () => []),
    },
    suppression: {
      isSuppressed: vi.fn(async () => false),
      add: vi.fn(async () => {}),
    },
    quota: null,
    transports,
    platformFromEmail: PLATFORM_FROM,
    supportEmail: SUPPORT,
    now: () => "2026-11-07T10:00:00.000Z",
    newId: () => "msg_1",
    env: {},
  };
  return { deps, resendSend };
}

/** Company resend_send route that is already active and ready, with a saved Resend key. */
function readyRoute(world: ReturnType<typeof createFakeWorld>) {
  world.companyProviders.set(rowKey(TENANT, "resend"), {
    usePlatformDefaults: false,
    enabled: true,
    credentials: { apiKeys: ["re_acme_key_1234"] },
  });
  world.states.set(
    rowKey(TENANT, "resend_send"),
    stateRow({
      tenantId: TENANT,
      connectionKey: "resend_send",
      capabilities: ["send"],
      active: true,
      health: "ready",
      deliveryInboxEmail: INBOX,
    }),
  );
}

describe("resend_send sends use the saved identity", () => {
  it("before the verification save, a company send with no saved sender goes from the platform address", async () => {
    const world = createFakeWorld();
    readyRoute(world);
    world.settings.set(TENANT, settingsRow(TENANT, ""));
    const { deps, resendSend } = gatewayOn(world);

    const result = await sendEmail(MANUAL, deps);

    expect(result.ok).toBe(true);
    expect(resendSend.mock.calls[0]?.[0]).toMatchObject({ from: `Team <${PLATFORM_FROM}>` });
  });

  it("after the from-domain check saves the confirmed inbox, the send is from that inbox through buildFromIdentity", async () => {
    const world = createFakeWorld();
    world.codes.push("135790");
    world.companyProviders.set(rowKey(TENANT, "resend"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_acme_key_1234"] },
    });
    world.states.set(
      rowKey(TENANT, "resend_send"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_send", health: "needs_verification", deliveryInboxEmail: INBOX }),
    );
    world.setFetch((url, init) => {
      if (url.endsWith("/emails") && init?.method === "POST") return new Response("{}", { status: 422 });
      if (url.endsWith("/domains")) return json({ data: [{ id: "d1", name: "acme.com", status: "verified" }] });
      return new Response("{}", { status: 404 });
    });
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);
    await confirmDeliveryCode(TENANT, "resend_send", "135790", world.deps);
    const verified = await startVerification(TENANT, "resend_send", ACTOR, world.deps);
    expect(verified.status).toBe("verified");
    expect(world.settings.get(TENANT)?.senderEmail).toBe(INBOX);
    // Verification leaves the route ready; the user activates it as a separate step.
    await world.deps.states.activateSendRoute(TENANT, "resend_send");

    const { deps, resendSend } = gatewayOn(world);
    const result = await sendEmail(MANUAL, deps);

    expect(result.ok).toBe(true);
    expect(resendSend).toHaveBeenCalledTimes(1);
    expect(resendSend.mock.calls[0]?.[0]).toMatchObject({ from: `Team <${INBOX}>` });
  });
});
