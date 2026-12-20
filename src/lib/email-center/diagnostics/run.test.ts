import { beforeEach, describe, expect, it } from "vitest";
import { consumeChallenge, createChallengeSink } from "./challenge-sink";
import { confirmDeliveryCode } from "./delivery-code";
import { verificationMessage } from "./messages";
import { RUN_TTL_MS } from "./state";
import { startReceivingObservation } from "./approval";
import { startVerification } from "./run";
import { createFakeWorld, FakeWorld, json, rowKey, settingsRow, stateRow, T0 } from "./test-fakes";

const ACTOR = { userId: "u1", email: "admin@acme.com" };
const TENANT = "acme-tenant";

let world: FakeWorld;

/** Company resend_send with a saved key, a From domain, and a delivery inbox. */
function seedResendSend(overrides: { domainStatus?: string; auth?: number; domains?: number } = {}) {
  world.companyProviders.set(rowKey(TENANT, "resend"), {
    usePlatformDefaults: false,
    enabled: true,
    credentials: { apiKeys: ["re_acme_key_1234"] },
  });
  world.settings.set(TENANT, settingsRow(TENANT, "ops@acme.com"));
  world.states.set(
    rowKey(TENANT, "resend_send"),
    stateRow({
      tenantId: TENANT,
      connectionKey: "resend_send",
      health: "needs_verification",
      deliveryInboxEmail: "owner@acme.com",
    }),
  );
  world.setFetch((url, init) => {
    if (url.endsWith("/emails") && init?.method === "POST") return new Response("{}", { status: overrides.auth ?? 422 });
    if (url.endsWith("/domains")) {
      if (overrides.domains) return new Response("{}", { status: overrides.domains });
      return json({ data: [{ id: "d1", name: "acme.com", status: overrides.domainStatus ?? "verified" }] });
    }
    return new Response("{}", { status: 404 });
  });
}

function state(key: string) {
  return world.states.get(rowKey(TENANT, key))!;
}

beforeEach(() => {
  world = createFakeWorld();
  world.codes.push("135790");
});

describe("startVerification for resend_send", () => {
  it("passes auth, then waits for the typed delivery code before the From domain check", async () => {
    seedResendSend();

    const result = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(result.status).toBe("waiting");
    if (result.status === "waiting") expect(result.waitingFor).toBe("delivery_confirmation");
    const row = state("resend_send");
    expect(row.health).toBe("verifying");
    expect(row.currentDiagnosticToken).toBe("tok-1");
    expect(row.diagnosticExpiresAt).toBe(new Date(T0 + RUN_TTL_MS).toISOString());
    expect(row.outboundIdentityEmail).toBe("");
    expect(row.diagnosticStages.map((stage) => [stage.id, stage.status])).toEqual([
      ["auth", "passed"],
      ["delivery_confirmation", "running"],
      ["from_domain", "pending"],
    ]);
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]).toMatchObject({ lane: "system", purpose: "delivery_confirmation", to: "owner@acme.com" });
  });

  it("checks the saved From domain after the code and becomes ready", async () => {
    seedResendSend();
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    const confirmed = await confirmDeliveryCode(TENANT, "resend_send", "135790", world.deps);
    expect(confirmed).toMatchObject({ status: "confirmed", ready: false });
    expect(state("resend_send")).toMatchObject({ health: "verifying", currentDiagnosticToken: "tok-1" });

    const resumed = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(resumed.status).toBe("verified");
    expect(state("resend_send")).toMatchObject({
      health: "ready",
      currentDiagnosticToken: null,
      failureCode: "",
      outboundIdentityEmail: "owner@acme.com",
    });
    expect(state("resend_send").lastVerifiedAt).toBe(new Date(T0).toISOString());
  });

  it("uses the confirmed inbox as the From when no sender is saved", async () => {
    seedResendSend();
    world.settings.set(TENANT, settingsRow(TENANT, ""));
    world.setFetch((url, init) => {
      if (url.endsWith("/emails") && init?.method === "POST") return new Response("{}", { status: 422 });
      if (url.endsWith("/domains")) return json({ data: [{ id: "d1", name: "acme.com", status: "verified" }] });
      return new Response("{}", { status: 404 });
    });
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);
    await confirmDeliveryCode(TENANT, "resend_send", "135790", world.deps);

    const resumed = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(resumed.status).toBe("verified");
    expect(state("resend_send")).toMatchObject({ health: "ready", outboundIdentityEmail: "owner@acme.com" });
  });

  it("continues the run after a code arrives through the inbound challenge path", async () => {
    seedResendSend();
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    const consumed = await consumeChallenge({ tenantId: TENANT, kind: "delivery_code", token: "135790" }, world.deps);

    expect(consumed).toEqual({ consumed: true, connectionKeys: ["resend_send"] });
    expect(state("resend_send")).toMatchObject({ health: "ready", currentDiagnosticToken: null, outboundIdentityEmail: "owner@acme.com" });
  });

  it("fails the From domain step after the code when the domain is unverified, not before", async () => {
    seedResendSend({ domainStatus: "pending" });
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);
    expect(state("resend_send").health).toBe("verifying");

    await confirmDeliveryCode(TENANT, "resend_send", "135790", world.deps);
    const result = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "failed", failedStage: "from_domain", failureCode: "FROM_DOMAIN_UNVERIFIED" });
    expect(state("resend_send").health).toBe("needs_verification");
  });

  it("returns a rejected key (401) to needs_verification, not blocked, and stores the copy, not provider text", async () => {
    seedResendSend({ auth: 401 });

    const result = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "failed", failedStage: "auth", failureCode: "AUTH_REJECTED" });
    const row = state("resend_send");
    expect(row).toMatchObject({ health: "needs_verification", failureCode: "AUTH_REJECTED", currentDiagnosticToken: null });
    expect(row.failureMessage).toBe(verificationMessage("AUTH_REJECTED"));
    expect(row.failureMessage).not.toContain("re_acme_key");
  });

  it("treats a 401 from GET /domains as a permission problem, not an unverified domain", async () => {
    seedResendSend({ domains: 401 });
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);
    await confirmDeliveryCode(TENANT, "resend_send", "135790", world.deps);

    const result = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "failed", failedStage: "from_domain", failureCode: "FROM_DOMAIN_PERMISSION_DENIED" });
    const row = state("resend_send");
    expect(row.health).toBe("needs_verification");
    expect(row.failureMessage).toBe(verificationMessage("FROM_DOMAIN_PERMISSION_DENIED"));
    expect(row.failureMessage).not.toBe(verificationMessage("FROM_DOMAIN_UNVERIFIED"));
  });

  it("sends an unverified From domain to needs_verification, not blocked", async () => {
    seedResendSend({ domainStatus: "pending" });
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);
    await confirmDeliveryCode(TENANT, "resend_send", "135790", world.deps);

    const result = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "failed", failureCode: "FROM_DOMAIN_UNVERIFIED" });
    expect(state("resend_send").health).toBe("needs_verification");
  });

  it("resumes a live run on a second start instead of starting another", async () => {
    seedResendSend();
    expect((await startVerification(TENANT, "resend_send", ACTOR, world.deps)).status).toBe("waiting");
    const token = state("resend_send").currentDiagnosticToken;

    const resumed = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(resumed).toMatchObject({ status: "waiting", waitingFor: "delivery_confirmation" });
    expect(state("resend_send").currentDiagnosticToken).toBe(token);
    expect(world.sent).toHaveLength(1);
  });

  it("refuses a second start when the live run cannot be resumed", async () => {
    seedResendSend();
    world.states.set(
      rowKey(TENANT, "resend_send"),
      stateRow({
        tenantId: TENANT,
        connectionKey: "resend_send",
        health: "verifying",
        currentDiagnosticToken: "stuck",
        diagnosticExpiresAt: null,
      }),
    );

    expect(await startVerification(TENANT, "resend_send", ACTOR, world.deps)).toMatchObject({
      status: "refused",
      code: "VERIFY_STATE_CONFLICT",
    });
    expect(state("resend_send").currentDiagnosticToken).toBe("stuck");
  });

  it("continues a live run from the first stage that never started", async () => {
    seedResendSend();
    world.states.set(
      rowKey(TENANT, "resend_send"),
      stateRow({
        tenantId: TENANT,
        connectionKey: "resend_send",
        health: "verifying",
        deliveryInboxEmail: "owner@acme.com",
        currentDiagnosticToken: "tok-crashed",
        diagnosticExpiresAt: new Date(T0 + RUN_TTL_MS).toISOString(),
        diagnosticStages: [
          { id: "auth", status: "passed", checkedAt: new Date(T0).toISOString() },
          { id: "delivery_confirmation", status: "pending", checkedAt: new Date(T0).toISOString() },
          { id: "from_domain", status: "pending", checkedAt: new Date(T0).toISOString() },
        ],
      }),
    );

    const result = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "waiting", waitingFor: "delivery_confirmation" });
    expect(state("resend_send").currentDiagnosticToken).toBe("tok-crashed");
    expect(world.sent).toHaveLength(1);
  });

  it("closes an expired run and lets a new one start", async () => {
    seedResendSend();
    await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    world.clock.ms = T0 + RUN_TTL_MS + 1;
    const restarted = await startVerification(TENANT, "resend_send", ACTOR, world.deps);

    expect(restarted.status).toBe("waiting");
    expect(state("resend_send").currentDiagnosticToken).toBe("tok-2");
  });

  it("refuses to start from blocked, ready or unconfigured states", async () => {
    seedResendSend();
    world.states.set(rowKey(TENANT, "resend_send"), stateRow({ tenantId: TENANT, connectionKey: "resend_send", health: "blocked" }));
    expect(await startVerification(TENANT, "resend_send", ACTOR, world.deps)).toMatchObject({
      status: "refused",
      code: "VERIFY_INVALID_STATE",
    });
    world.states.set(rowKey(TENANT, "resend_send"), stateRow({ tenantId: TENANT, connectionKey: "resend_send", health: "ready" }));
    expect(await startVerification(TENANT, "resend_send", ACTOR, world.deps)).toMatchObject({ status: "refused" });
    expect(await startVerification(TENANT, "smtp_send", ACTOR, world.deps)).toMatchObject({
      status: "refused",
      code: "VERIFY_NOT_CONFIGURED",
    });
  });

  it("refuses unknown connection keys", async () => {
    expect(await startVerification(TENANT, "sendgrid_send", ACTOR, world.deps)).toMatchObject({
      status: "refused",
      code: "VERIFY_UNKNOWN_CONNECTION",
    });
  });
});

describe("startVerification for SMTP", () => {
  beforeEach(() => {
    world.companyProviders.set(rowKey(TENANT, "smtp"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { host: "smtp.acme.com", port: 587, username: "owner@acme.com", password: "smtp-secret" },
    });
    world.states.set(
      rowKey(TENANT, "smtp_send"),
      stateRow({ tenantId: TENANT, connectionKey: "smtp_send", health: "needs_verification", deliveryInboxEmail: "owner@acme.com" }),
    );
  });

  it("maps an SMTP auth rejection to SMTP_AUTH_FAILED and blocks the route", async () => {
    world.deps.smtpVerify = async () => {
      throw Object.assign(new Error("Invalid login"), { code: "EAUTH" });
    };
    expect(await startVerification(TENANT, "smtp_send", ACTOR, world.deps)).toMatchObject({
      status: "failed",
      failureCode: "SMTP_AUTH_FAILED",
    });
    const row = state("smtp_send");
    expect(row.health).toBe("blocked");
    expect(row.failureMessage).not.toContain("smtp-secret");
  });

  it("keeps a connection timeout at needs_verification", async () => {
    world.deps.smtpVerify = async () => {
      throw Object.assign(new Error("connect ETIMEDOUT smtp-secret"), { code: "ETIMEDOUT" });
    };
    expect(await startVerification(TENANT, "smtp_send", ACTOR, world.deps)).toMatchObject({
      status: "failed",
      failureCode: "EMAIL_TRANSPORT_FAILED",
    });
    expect(state("smtp_send").health).toBe("needs_verification");
  });

  it("waits for the code after a successful SMTP sign-in", async () => {
    expect((await startVerification(TENANT, "smtp_send", ACTOR, world.deps)).status).toBe("waiting");
    expect(world.sent[0]?.to).toBe("owner@acme.com");
    expect(state("smtp_send").outboundIdentityEmail).toBe("owner@acme.com");
  });

  it("refuses a saved route From that is not the SMTP mailbox, before signing in", async () => {
    // The From belongs to the route. The company sender email is not used for this check.
    world.settings.set(TENANT, settingsRow(TENANT, "hi@moizdev.tech"));
    world.states.set(
      rowKey(TENANT, "smtp_send"),
      stateRow({ tenantId: TENANT, connectionKey: "smtp_send", health: "needs_verification", outboundIdentityEmail: "sales@acme.com" }),
    );
    let signedIn = false;
    world.deps.smtpVerify = async () => {
      signedIn = true;
    };

    const result = await startVerification(TENANT, "smtp_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "failed", failedStage: "smtp_auth", failureCode: "FROM_DOMAIN_UNVERIFIED" });
    expect(result.status === "failed" && result.message).toBe("Enter a From email authorized for your SMTP mailbox before verifying.");
    expect(state("smtp_send").failureMessage).toBe("Enter a From email authorized for your SMTP mailbox before verifying.");
    expect(signedIn).toBe(false);
    expect(world.sent).toHaveLength(0);
  });

  it("refuses an SMTP login that is not an email address when no From is saved", async () => {
    world.companyProviders.set(rowKey(TENANT, "smtp"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { host: "smtp.acme.com", port: 587, username: "mailer", password: "smtp-secret" },
    });

    const result = await startVerification(TENANT, "smtp_send", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "failed", failedStage: "smtp_auth", failureCode: "FROM_DOMAIN_UNVERIFIED" });
    expect(state("smtp_send").health).toBe("needs_verification");
  });

  it("does not add a From domain stage to SMTP", async () => {
    await startVerification(TENANT, "smtp_send", ACTOR, world.deps);
    expect(state("smtp_send").diagnosticStages.map((stage) => stage.id)).toEqual(["smtp_auth", "delivery_confirmation"]);
  });

  it("asks for an inbox first when none is saved", async () => {
    world.states.set(rowKey(TENANT, "smtp_send"), stateRow({ tenantId: TENANT, connectionKey: "smtp_send", health: "needs_verification" }));
    const result = await startVerification(TENANT, "smtp_send", ACTOR, world.deps);
    expect(result).toMatchObject({ status: "waiting", waitingFor: "delivery_confirmation" });
    expect(world.sent).toHaveLength(0);
  });
});

describe("startVerification for gmail", () => {
  it("refuses: Gmail OAuth is ready on connect and has no verification run", async () => {
    world.states.set(rowKey(TENANT, "gmail_send"), stateRow({ tenantId: TENANT, connectionKey: "gmail_send", health: "ready" }));
    world.deps.gmailAccess = async () => ({ accountEmail: "owner@acme.com", accessToken: "ya29.token", scopes: ["https://mail.google.com/"] });
    expect(await startVerification(TENANT, "gmail_send", ACTOR, world.deps)).toMatchObject({ status: "refused" });
    expect(await startVerification(TENANT, "gmail_mailbox", ACTOR, world.deps)).toMatchObject({ status: "refused" });
  });
});

describe("startVerification for Resend Receiving before approval", () => {
  function seedOrgKey() {
    world.companyProviders.set(rowKey(TENANT, "resend_receiving"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_receive_key"], webhookSecret: "whsec_test" },
    });
    world.setFetch(() => json({ data: [] }));
    world.states.set(
      rowKey(TENANT, "resend_receiving"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "needs_verification", capabilities: ["webhook_receive"] }),
    );
  }

  it("checks only the key, closes the run, and leaves the connection waiting for approval", async () => {
    seedOrgKey();

    const result = await startVerification(TENANT, "resend_receiving", ACTOR, world.deps);

    expect(result.status).toBe("verified");
    const row = state("resend_receiving");
    expect(row.health).toBe("needs_verification");
    expect(row.currentDiagnosticToken).toBeNull();
    expect(row.diagnosticStages.map((stage) => stage.id)).toEqual(["receiving_credential"]);
    expect(row.diagnosticStages[0]?.status).toBe("passed");
    // No diagnostic mail goes out before a route is approved.
    expect(world.sent).toHaveLength(0);
  });

  it("starts the webhook observation when the approval arrives after the key check", async () => {
    seedOrgKey();
    await startVerification(TENANT, "resend_receiving", ACTOR, world.deps);

    world.approvedResendChannels.set(TENANT, "resend_org");
    const started = await startReceivingObservation(
      { tenantId: TENANT, routeAddress: "receive@acme.com", actor: ACTOR },
      world.deps,
    );

    expect(started).toMatchObject({ status: "waiting", waitingFor: "webhook_observation" });
    expect(state("resend_receiving").health).toBe("verifying");
    expect(world.sent).toHaveLength(1);
  });
});

describe("startVerification for IMAP and receiving routes", () => {
  it("completes an IMAP mailbox once the inbound challenge is observed", async () => {
    world.mailboxes.set(rowKey(TENANT, "box1"), {
      host: "imap.acme.com",
      port: 993,
      secure: true,
      username: "inbox@acme.com",
      password: "imap-secret",
    });
    world.states.set(
      rowKey(TENANT, "imap_mailbox:box1"),
      stateRow({ tenantId: TENANT, connectionKey: "imap_mailbox:box1", health: "needs_verification", capabilities: ["mailbox_read"] }),
    );

    const waiting = await startVerification(TENANT, "imap_mailbox:box1", ACTOR, world.deps);
    expect(waiting.status).toBe("waiting");
    if (waiting.status === "waiting") {
      expect(waiting.waitingFor).toBe("imap_challenge");
      expect(waiting.message).toContain("inbox@acme.com");
    }
    // The platform sends the check email to the mailbox itself, from the platform sender.
    expect(world.sent).toContainEqual(
      expect.objectContaining({
        platformOnly: true,
        lane: "system",
        to: "inbox@acme.com",
        subject: "[Amekit Sales and Collect Email Diagnostic] tok-1",
      }),
    );

    const consumed = await consumeChallenge({ tenantId: TENANT, kind: "resend_receiving", token: "tok-1" }, world.deps);
    expect(consumed).toEqual({ consumed: true, connectionKeys: ["imap_mailbox:box1"] });
    expect(state("imap_mailbox:box1")).toMatchObject({ health: "ready", currentDiagnosticToken: null });
  });

  it("passes the IMAP check when the check email is found in the junk folder", async () => {
    world.mailboxes.set(rowKey(TENANT, "box1"), {
      host: "imap.acme.com",
      port: 993,
      secure: true,
      username: "inbox@acme.com",
      password: "imap-secret",
    });
    world.states.set(
      rowKey(TENANT, "imap_mailbox:box1"),
      stateRow({ tenantId: TENANT, connectionKey: "imap_mailbox:box1", health: "needs_verification", capabilities: ["mailbox_read"] }),
    );
    const deps = { ...world.deps, findCheckMail: async () => true };

    expect((await startVerification(TENANT, "imap_mailbox:box1", ACTOR, deps)).status).toBe("waiting");
    const resumed = await startVerification(TENANT, "imap_mailbox:box1", ACTOR, deps);
    expect(resumed.status).toBe("verified");
    expect(state("imap_mailbox:box1")).toMatchObject({ health: "ready", currentDiagnosticToken: null });
  });

  it("reads the mailbox on each resume while the check email is awaited, without sending it again", async () => {
    world.mailboxes.set(rowKey(TENANT, "box1"), {
      host: "imap.acme.com",
      port: 993,
      secure: true,
      username: "inbox@acme.com",
      password: "imap-secret",
    });
    world.states.set(
      rowKey(TENANT, "imap_mailbox:box1"),
      stateRow({ tenantId: TENANT, connectionKey: "imap_mailbox:box1", health: "needs_verification", capabilities: ["mailbox_read"] }),
    );
    let reads = 0;
    const deps = { ...world.deps, syncMailbox: async () => void (reads += 1) };

    expect((await startVerification(TENANT, "imap_mailbox:box1", ACTOR, deps)).status).toBe("waiting");
    expect(reads).toBe(0);
    expect((await startVerification(TENANT, "imap_mailbox:box1", ACTOR, deps)).status).toBe("waiting");
    expect(reads).toBe(1);
    expect(world.sent.filter((mail) => mail.purpose === "mailbox_check")).toHaveLength(1);
  });

  it("completes a receiving route when the webhook observation arrives", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend_receiving"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_receive_key"], webhookSecret: "whsec_test" },
    });
    world.setFetch(() => json({ data: [] }));
    world.states.set(
      rowKey(TENANT, "resend_receiving"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "needs_verification", capabilities: ["webhook_receive"] }),
    );

    world.approvedResendChannels.set(TENANT, "resend_org");
    expect((await startVerification(TENANT, "resend_receiving", ACTOR, world.deps)).status).toBe("waiting");
    const sink = createChallengeSink(world.deps);
    await sink.consume({ tenantId: TENANT, kind: "resend_receiving", token: "tok-1" });
    expect(state("resend_receiving").health).toBe("ready");
  });

  it("verifies a shared receiving route with the platform key and secret, not the company's", async () => {
    world.platformProviders.set("resend_receiving", {
      enabled: true,
      credentials: { apiKeys: ["re_platform_key"], webhookSecret: "whsec_platform" },
    });
    world.approvedResendChannels.set(TENANT, "resend_shared");
    world.setFetch(() => json({ data: [] }));
    world.states.set(
      rowKey(TENANT, "resend_receiving"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "needs_verification", capabilities: ["webhook_receive"] }),
    );

    const result = await startVerification(TENANT, "resend_receiving", ACTOR, world.deps);

    expect(result).toMatchObject({ status: "waiting", waitingFor: "webhook_observation" });
    expect(state("resend_receiving").diagnosticStages.find((stage) => stage.id === "receiving_credential")?.status).toBe("passed");
  });

  it("still requires the company's own receiving key for an org route", async () => {
    world.platformProviders.set("resend_receiving", {
      enabled: true,
      credentials: { apiKeys: ["re_platform_key"], webhookSecret: "whsec_platform" },
    });
    world.approvedResendChannels.set(TENANT, "resend_org");
    world.states.set(
      rowKey(TENANT, "resend_receiving"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "needs_verification", capabilities: ["webhook_receive"] }),
    );

    expect(await startVerification(TENANT, "resend_receiving", ACTOR, world.deps)).toMatchObject({
      status: "failed",
      failedStage: "receiving_credential",
      failureCode: "RECEIVING_CREDENTIAL_MISSING",
    });
  });

  it("ignores a receiving challenge whose token does not match the live run", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend_receiving"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_receive_key"], webhookSecret: "whsec_test" },
    });
    world.setFetch(() => json({ data: [] }));
    world.states.set(
      rowKey(TENANT, "resend_receiving"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "needs_verification", capabilities: ["webhook_receive"] }),
    );
    world.approvedResendChannels.set(TENANT, "resend_org");
    await startVerification(TENANT, "resend_receiving", ACTOR, world.deps);

    expect(await consumeChallenge({ tenantId: TENANT, kind: "resend_receiving", token: "stale" }, world.deps)).toEqual({
      consumed: false,
      connectionKeys: [],
    });
    expect(state("resend_receiving").health).toBe("verifying");
  });

  it("matches a token-less mailbox sync check only when exactly one mailbox waits", async () => {
    world.mailboxes.set(rowKey(TENANT, "box1"), { host: "imap.acme.com", port: 993, username: "a@acme.com", password: "p" });
    world.states.set(
      rowKey(TENANT, "imap_mailbox:box1"),
      stateRow({ tenantId: TENANT, connectionKey: "imap_mailbox:box1", health: "needs_verification", capabilities: ["mailbox_read"] }),
    );
    await startVerification(TENANT, "imap_mailbox:box1", ACTOR, world.deps);

    const result = await consumeChallenge({ tenantId: TENANT, kind: "mailbox_sync_check" }, world.deps);
    expect(result.consumed).toBe(true);
    expect(state("imap_mailbox:box1").health).toBe("ready");
  });
});
