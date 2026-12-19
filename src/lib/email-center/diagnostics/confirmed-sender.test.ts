import { beforeEach, describe, expect, it } from "vitest";
import { confirmDeliveryCode } from "./delivery-code";
import { saveConfirmedInboxAsSender } from "./confirmed-sender";
import { startVerification } from "./run";
import { createFakeWorld, FakeWorld, json, rowKey, settingsRow, stateRow } from "./test-fakes";

const ACTOR = { userId: "u1", email: "admin@acme.com" };
const TENANT = "acme-tenant";
const INBOX = "owner@acme.com";

let world: FakeWorld;

/** Company resend_send with a saved key and a confirmed delivery inbox. The domain status decides the From check. */
function seedResendSend(domainStatus = "verified") {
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
      health: "needs_verification",
      deliveryInboxEmail: INBOX,
    }),
  );
  world.setFetch((url, init) => {
    if (url.endsWith("/emails") && init?.method === "POST") return new Response("{}", { status: 422 });
    if (url.endsWith("/domains")) return json({ data: [{ id: "d1", name: "acme.com", status: domainStatus }] });
    return new Response("{}", { status: 404 });
  });
}

/** Runs the full resend_send flow to its end: start, confirm the typed code, then the From-domain check. */
async function runToEnd() {
  await startVerification(TENANT, "resend_send", ACTOR, world.deps);
  await confirmDeliveryCode(TENANT, "resend_send", "135790", world.deps);
  return startVerification(TENANT, "resend_send", ACTOR, world.deps);
}

beforeEach(() => {
  world = createFakeWorld();
  world.codes.push("135790");
});

describe("saveConfirmedInboxAsSender", () => {
  it("saves the inbox when the company has no settings row yet", async () => {
    const result = await saveConfirmedInboxAsSender(world.deps, TENANT, " Owner@Acme.com ");

    expect(result).toBe("saved");
    expect(world.settings.get(TENANT)).toMatchObject({ tenantId: TENANT, senderEmail: "owner@acme.com" });
  });

  it("keeps a sender the user saved explicitly", async () => {
    world.settings.set(TENANT, settingsRow(TENANT, "ops@acme.com"));

    const result = await saveConfirmedInboxAsSender(world.deps, TENANT, INBOX);

    expect(result).toBe("kept");
    expect(world.settings.get(TENANT)?.senderEmail).toBe("ops@acme.com");
  });

  it("refuses an invalid address and a public mail domain without writing", async () => {
    expect(await saveConfirmedInboxAsSender(world.deps, TENANT, "not-an-email")).toBe("invalid");
    expect(await saveConfirmedInboxAsSender(world.deps, TENANT, "someone@gmail.com")).toBe("invalid");
    expect(world.settings.has(TENANT)).toBe(false);
  });
});

describe("resend_send from-domain stage saves the confirmed inbox", () => {
  it("passing check with no saved sender saves the confirmed inbox as the sender", async () => {
    seedResendSend("verified");
    world.settings.set(TENANT, settingsRow(TENANT, ""));

    const result = await runToEnd();

    expect(result.status).toBe("verified");
    expect(world.settings.get(TENANT)?.senderEmail).toBe(INBOX);
    expect(world.states.get(rowKey(TENANT, "resend_send"))).toMatchObject({
      health: "ready",
      outboundIdentityEmail: INBOX,
    });
  });

  it("passing check when no settings row exists also saves the confirmed inbox", async () => {
    seedResendSend("verified");

    const result = await runToEnd();

    expect(result.status).toBe("verified");
    expect(world.settings.get(TENANT)?.senderEmail).toBe(INBOX);
  });

  it("passing check with a saved sender does not overwrite it", async () => {
    seedResendSend("verified");
    world.settings.set(TENANT, settingsRow(TENANT, "ops@acme.com"));

    const result = await runToEnd();

    expect(result.status).toBe("verified");
    expect(world.settings.get(TENANT)?.senderEmail).toBe("ops@acme.com");
    // The route's From is the confirmed inbox, not the saved company sender.
    expect(world.states.get(rowKey(TENANT, "resend_send"))).toMatchObject({ outboundIdentityEmail: INBOX });
  });

  it("failing check saves nothing", async () => {
    seedResendSend("pending");
    world.settings.set(TENANT, settingsRow(TENANT, ""));

    const result = await runToEnd();

    expect(result).toMatchObject({ status: "failed", failedStage: "from_domain", failureCode: "FROM_DOMAIN_UNVERIFIED" });
    expect(world.settings.get(TENANT)?.senderEmail).toBe("");
  });
});
