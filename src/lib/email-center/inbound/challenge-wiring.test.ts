import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChallengeSink, DomainLinker, InboundMessageStore } from "./process-message";
import { processInboundMessage } from "./process-message";
import type { ResendInboundPayload } from "./resend-inbound";
import { processResendInboundEvent } from "./resend-inbound";
import { createChallengeSink } from "@/lib/email-center/diagnostics/challenge-sink";
import { startVerification } from "@/lib/email-center/diagnostics/run";
import { createFakeWorld, json, rowKey, stateRow, T0, type FakeWorld } from "@/lib/email-center/diagnostics/test-fakes";
import { createInboundDeps } from "@/lib/email-center/webhooks/inbound-deps";
import type { InboundRouteStore } from "@/lib/email-center/contracts";

const TENANT = "acme-tenant";
const ACTOR = { userId: "u1", email: "admin@acme.com" };
const DIAGNOSTIC_SUBJECT = "[Amekit Sales and Collect Email Diagnostic] tok-1";

let world: FakeWorld;

function state(key: string) {
  return world.states.get(rowKey(TENANT, key))!;
}

/** Ledger and domain stubs. A challenge never reaches the ledger, so these must not be called. */
function stores() {
  const messages = {
    insertMessage: vi.fn(),
    findByExternalMessageId: vi.fn(async () => null),
    findOutboundByRfcMessageId: vi.fn(async () => null),
  } as unknown as InboundMessageStore;
  const domains: DomainLinker = {
    linkToDomain: vi.fn(async () => undefined),
    resolveTokenToDomain: vi.fn(async () => null),
  };
  return { messages, domains };
}

beforeEach(() => {
  world = createFakeWorld();
});

describe("inbound challenge wiring", () => {
  it("passes the mailbox's waiting stage when the challenge arrives, and the route becomes ready", async () => {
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
    expect((await startVerification(TENANT, "imap_mailbox:box1", ACTOR, world.deps)).status).toBe("waiting");

    const { messages, domains } = stores();
    const outcome = await processInboundMessage({
      tenantId: TENANT,
      connectionKey: "imap_mailbox:box1",
      provider: "imap",
      source: {
        fields: {
          from: "inbox@acme.com",
          to: ["inbox@acme.com"],
          cc: [],
          subject: DIAGNOSTIC_SUBJECT,
          text: "",
          html: "",
          headers: {},
        },
      },
      keywords: [],
      deps: { messages, domains, challenges: createChallengeSink(world.deps), now: () => T0 },
    });

    expect(outcome).toEqual({ outcome: "challenge", kind: "resend_receiving", token: "tok-1" });
    expect(state("imap_mailbox:box1")).toMatchObject({ health: "ready", currentDiagnosticToken: null });
    expect(messages.insertMessage).not.toHaveBeenCalled();
  });

  it("passes webhook_observation when the signed receiving webhook carries the challenge", async () => {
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

    const { messages, domains } = stores();
    const payload: ResendInboundPayload = {
      email_id: "em_1",
      from: "owner@acme.com",
      to: ["receive@acme.com"],
      subject: DIAGNOSTIC_SUBJECT,
    };
    const outcome = await processResendInboundEvent({
      tenantId: TENANT,
      payload,
      fetchBody: async () => ({ subject: DIAGNOSTIC_SUBJECT, text: "check", html: "" }),
      deps: {
        messages,
        domains,
        routes: { findApprovedRouteForAddress: async () => null } as unknown as InboundRouteStore,
        settings: world.deps.settings,
        challenges: createChallengeSink(world.deps),
      },
    });

    expect(outcome).toEqual({ outcome: "challenge", kind: "resend_receiving", token: "tok-1" });
    expect(state("resend_receiving")).toMatchObject({ health: "ready", currentDiagnosticToken: null });
  });

  it("production inbound dependencies include the challenge sink", () => {
    const deps = createInboundDeps();
    expect(deps.challenges).toBeDefined();
  });

  it("hands a challenge to the sink and never imports it", async () => {
    const { messages, domains } = stores();
    const sink: ChallengeSink = { consume: vi.fn(async () => undefined) };
    const outcome = await processInboundMessage({
      tenantId: TENANT,
      connectionKey: "imap_mailbox:box1",
      provider: "imap",
      source: {
        fields: { from: "a@acme.com", to: [], cc: [], subject: DIAGNOSTIC_SUBJECT, text: "", html: "", headers: {} },
      },
      keywords: [],
      deps: { messages, domains, challenges: sink },
    });
    expect(outcome.outcome).toBe("challenge");
    expect(sink.consume).toHaveBeenCalledWith({ tenantId: TENANT, kind: "resend_receiving", token: "tok-1" });
    expect(messages.insertMessage).not.toHaveBeenCalled();
  });
});
