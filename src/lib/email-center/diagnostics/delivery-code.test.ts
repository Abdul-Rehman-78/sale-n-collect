import { beforeEach, describe, expect, it } from "vitest";
import { DELIVERY_CODE_SUBJECT_PREFIX } from "@/lib/email-center/inbound/challenge";
import {
  confirmDeliveryCode,
  hashDeliveryCode,
  issueDeliveryCode,
  normalizeDeliveryInbox,
  verifyDeliveryCode,
} from "./delivery-code";
import { DELIVERY_CODE_TTL_MS, DELIVERY_COOLDOWN_MS } from "./state";
import { createFakeWorld, rowKey, stateRow, TEST_SECRET, T0, type FakeWorld } from "./test-fakes";

const TENANT = "acme-tenant";
const KEY = "resend_send";

let world: FakeWorld;

/** A run is live at delivery_confirmation for resend_send: auth and from_domain already passed. */
function seedLiveRun(extra: Partial<Parameters<typeof stateRow>[0]> = {}) {
  world.states.set(
    rowKey(TENANT, KEY),
    stateRow({
      tenantId: TENANT,
      connectionKey: KEY,
      health: "verifying",
      currentDiagnosticToken: "tok-live",
      diagnosticStartedAt: new Date(T0).toISOString(),
      diagnosticExpiresAt: new Date(T0 + 60 * 60 * 1000).toISOString(),
      diagnosticStages: [
        { id: "auth", status: "passed", checkedAt: new Date(T0).toISOString() },
        { id: "from_domain", status: "passed", checkedAt: new Date(T0).toISOString() },
        { id: "delivery_confirmation", status: "running", checkedAt: new Date(T0).toISOString() },
      ],
      ...extra,
    }),
  );
}

beforeEach(() => {
  world = createFakeWorld();
});

describe("normalizeDeliveryInbox", () => {
  it("accepts a custom-domain address and lowercases it", () => {
    expect(normalizeDeliveryInbox(" Owner@Acme.COM ")).toEqual({ ok: true, email: "owner@acme.com" });
  });

  it("refuses public mail providers", () => {
    for (const address of ["a@gmail.com", "b@yahoo.com", "c@outlook.com", "d@hotmail.com", "e@icloud.com"]) {
      expect(normalizeDeliveryInbox(address)).toMatchObject({ ok: false, code: "DELIVERY_INBOX_PUBLIC_DOMAIN" });
    }
  });

  it("refuses malformed addresses", () => {
    expect(normalizeDeliveryInbox("not-an-email")).toMatchObject({ ok: false, code: "DELIVERY_INBOX_INVALID" });
    expect(normalizeDeliveryInbox("")).toMatchObject({ ok: false, code: "DELIVERY_INBOX_INVALID" });
  });
});

describe("hashing and verification", () => {
  it("stores an HMAC digest, never the code", () => {
    const hash = hashDeliveryCode("123456", TEST_SECRET);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("123456");
  });

  it("checks code, digest and expiry", () => {
    const hash = hashDeliveryCode("654321", TEST_SECRET);
    const base = { storedHash: hash, expiresAtMs: T0 + 1000, nowMs: T0, secret: TEST_SECRET };
    expect(verifyDeliveryCode({ ...base, code: "654321" })).toBe(true);
    expect(verifyDeliveryCode({ ...base, code: "000000" })).toBe(false);
    expect(verifyDeliveryCode({ ...base, code: "654321", nowMs: T0 + 2000 })).toBe(false);
    expect(verifyDeliveryCode({ ...base, code: "654321", secret: "other" })).toBe(false);
  });
});

describe("issueDeliveryCode", () => {
  it("mails a six-digit code on the system lane and stores only its digest", async () => {
    seedLiveRun();
    world.codes.push("123456");

    const result = await issueDeliveryCode(TENANT, KEY, "Owner@Acme.com", world.deps);

    expect(result.status).toBe("sent");
    expect(world.sent).toHaveLength(1);
    const mail = world.sent[0]!;
    expect(mail).toMatchObject({
      tenantId: TENANT,
      lane: "system",
      platformOnly: true,
      purpose: "delivery_confirmation",
      to: "owner@acme.com",
    });
    expect(mail.subject).toBe(`${DELIVERY_CODE_SUBJECT_PREFIX} 123456`);
    const stored = world.states.get(rowKey(TENANT, KEY))!;
    expect(stored.deliveryCodeHash).toBe(hashDeliveryCode("123456", TEST_SECRET));
    expect(stored.deliveryCodeHash).not.toContain("123456");
    expect(stored.deliveryCodeExpiresAt).toBe(new Date(T0 + DELIVERY_CODE_TTL_MS).toISOString());
    expect(stored.deliveryInboxEmail).toBe("owner@acme.com");
    expect(stored.diagnosticStages.find((stage) => stage.id === "delivery_confirmation")?.status).toBe("running");
  });

  it("refuses a public mail inbox without sending", async () => {
    seedLiveRun();
    const result = await issueDeliveryCode(TENANT, KEY, "owner@gmail.com", world.deps);
    expect(result).toMatchObject({ status: "refused", code: "DELIVERY_INBOX_PUBLIC_DOMAIN" });
    expect(world.sent).toHaveLength(0);
  });

  it("applies a 30 second cooldown between codes for the same run", async () => {
    seedLiveRun();
    world.codes.push("111111", "222222");
    expect((await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps)).status).toBe("sent");

    world.clock.ms = T0 + 10_000;
    const early = await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);
    expect(early).toMatchObject({ status: "refused", code: "DELIVERY_COOLDOWN" });
    if (early.status === "refused") expect(early.retryAfterSeconds).toBe(20);
    expect(world.sent).toHaveLength(1);

    world.clock.ms = T0 + DELIVERY_COOLDOWN_MS + 1000;
    expect((await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps)).status).toBe("sent");
    expect(world.sent).toHaveLength(2);
  });

  it("refuses when no verification run is live", async () => {
    world.states.set(rowKey(TENANT, KEY), stateRow({ tenantId: TENANT, connectionKey: KEY, health: "needs_verification" }));
    expect(await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps)).toMatchObject({
      status: "refused",
      code: "DELIVERY_NO_ACTIVE_RUN",
    });
  });

  it("reports a send failure as a refusal with the provider's failure code", async () => {
    seedLiveRun();
    world.setSendResult({
      ok: false,
      messageId: null,
      code: "PLATFORM_UNAVAILABLE",
      message: "Platform outbound email is not ready.",
      retryable: false,
    });
    expect(await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps)).toMatchObject({
      status: "refused",
      code: "PLATFORM_UNAVAILABLE",
    });
  });
});

describe("confirmDeliveryCode", () => {
  it("accepts the correct code, single-uses it, and marks the delivery stage passed", async () => {
    seedLiveRun();
    world.codes.push("246810");
    await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);

    const result = await confirmDeliveryCode(TENANT, KEY, " 246810 ", world.deps);

    expect(result.status).toBe("confirmed");
    if (result.status === "confirmed") expect(result.ready).toBe(true);
    const row = world.states.get(rowKey(TENANT, KEY))!;
    expect(row.health).toBe("ready");
    expect(row.lastVerifiedAt).toBe(new Date(T0).toISOString());
    expect(row.currentDiagnosticToken).toBeNull();
    expect(row.deliveryCodeHash).toBe("");

    expect(await confirmDeliveryCode(TENANT, KEY, "246810", world.deps)).toMatchObject({
      status: "refused",
      code: "DELIVERY_NO_ACTIVE_RUN",
    });
  });

  it("rejects a wrong code and keeps the run waiting", async () => {
    seedLiveRun();
    world.codes.push("246810");
    await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);

    const result = await confirmDeliveryCode(TENANT, KEY, "000000", world.deps);

    expect(result).toMatchObject({ status: "rejected", code: "DELIVERY_CONFIRMATION_REJECTED" });
    expect(world.states.get(rowKey(TENANT, KEY))!.health).toBe("verifying");
  });

  it("counts wrong codes in the stage message and clears the digest on the fifth", async () => {
    seedLiveRun();
    world.codes.push("246810");
    await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);
    const stage = () => world.states.get(rowKey(TENANT, KEY))!.diagnosticStages.find((item) => item.id === "delivery_confirmation");

    expect(await confirmDeliveryCode(TENANT, KEY, "000001", world.deps)).toMatchObject({
      status: "rejected",
      code: "DELIVERY_CONFIRMATION_REJECTED",
      message: "Incorrect code. 4 attempts left.",
    });
    expect(stage()).toMatchObject({ status: "running", attempts: 1, message: "Incorrect code. 4 attempts left." });

    await confirmDeliveryCode(TENANT, KEY, "000002", world.deps);
    await confirmDeliveryCode(TENANT, KEY, "000003", world.deps);
    expect(stage()).toMatchObject({ attempts: 3, message: "Incorrect code. 2 attempts left." });
    await confirmDeliveryCode(TENANT, KEY, "000004", world.deps);
    expect(stage()).toMatchObject({ attempts: 4, message: "Incorrect code. 1 attempt left." });

    expect(await confirmDeliveryCode(TENANT, KEY, "000005", world.deps)).toMatchObject({
      status: "rejected",
      code: "DELIVERY_CODE_ATTEMPTS_EXCEEDED",
    });
    expect(stage()).toMatchObject({ attempts: 5, message: "Too many wrong codes. Send a new code to keep verifying." });
    expect(world.states.get(rowKey(TENANT, KEY))!.deliveryCodeHash).toBe("");

    // The correct code no longer works until a new one is requested.
    expect(await confirmDeliveryCode(TENANT, KEY, "246810", world.deps)).toMatchObject({
      status: "rejected",
      code: "DELIVERY_CODE_MISSING",
    });
    expect(world.states.get(rowKey(TENANT, KEY))!.health).toBe("verifying");
  });

  it("accepts the right code before the limit is reached", async () => {
    seedLiveRun();
    world.codes.push("246810");
    await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);
    for (const wrong of ["000001", "000002", "000003", "000004"]) {
      await confirmDeliveryCode(TENANT, KEY, wrong, world.deps);
    }

    expect(await confirmDeliveryCode(TENANT, KEY, "246810", world.deps)).toMatchObject({ status: "confirmed", ready: true });
  });

  it("issues a fresh code after the limit, with the attempt count reset", async () => {
    seedLiveRun();
    world.codes.push("246810", "135790");
    await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);
    for (const wrong of ["000001", "000002", "000003", "000004", "000005"]) {
      await confirmDeliveryCode(TENANT, KEY, wrong, world.deps);
    }

    world.clock.ms = T0 + DELIVERY_COOLDOWN_MS + 1_000;
    expect(await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps)).toMatchObject({ status: "sent" });
    expect(world.states.get(rowKey(TENANT, KEY))!.diagnosticStages.find((item) => item.id === "delivery_confirmation")).not.toHaveProperty("attempts");

    expect(await confirmDeliveryCode(TENANT, KEY, "135790", world.deps)).toMatchObject({ status: "confirmed" });
  });

  it("rejects anything that is not exactly six digits", async () => {
    seedLiveRun();
    world.codes.push("246810");
    await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);
    for (const code of ["12345", "1234567", "12a456", ""]) {
      expect(await confirmDeliveryCode(TENANT, KEY, code, world.deps)).toMatchObject({ status: "rejected" });
    }
  });

  it("rejects an expired code", async () => {
    seedLiveRun();
    world.codes.push("246810");
    await issueDeliveryCode(TENANT, KEY, "owner@acme.com", world.deps);

    world.clock.ms = T0 + DELIVERY_CODE_TTL_MS + 1;
    expect(await confirmDeliveryCode(TENANT, KEY, "246810", world.deps)).toMatchObject({
      status: "rejected",
      code: "DELIVERY_CONFIRMATION_REJECTED",
    });
  });

  it("refuses when no delivery code was issued", async () => {
    seedLiveRun();
    expect(await confirmDeliveryCode(TENANT, KEY, "246810", world.deps)).toMatchObject({ status: "rejected" });
  });

  it("refuses connection keys that have no delivery stage", async () => {
    world.states.set(rowKey(TENANT, "resend_receiving"), stateRow({ tenantId: TENANT, connectionKey: "resend_receiving" }));
    expect(await issueDeliveryCode(TENANT, "resend_receiving", "owner@acme.com", world.deps)).toMatchObject({
      status: "refused",
      code: "VERIFY_INVALID_STATE",
    });
  });
});
