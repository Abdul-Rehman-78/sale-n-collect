import { describe, expect, it, vi } from "vitest";
import type { EmailMessageStatus } from "@/lib/email-center/contracts";
import {
  applySendEvent,
  canTransitionStatus,
  mapResendEventType,
  parseResendSendEvent,
  SendEventPayloadError,
  type MessageLookup,
  type SendWebhookDeps,
} from "./send-events";
import type { VerifiedWebhookEvent } from "./verify";

const NOW = new Date("2026-11-07T10:00:00.000Z");

type FakeMessage = MessageLookup & { tenantId: string; providerMessageId: string };

function makeDeps(messages: FakeMessage[]) {
  const claimed = new Map<string, { result: string }>();
  const store = [...messages];

  const events = {
    claim: vi.fn(async (row: { svixId: string }) => {
      if (claimed.has(row.svixId)) return "duplicate" as const;
      claimed.set(row.svixId, { result: "" });
      return "claimed" as const;
    }),
    complete: vi.fn(async (svixId: string, result: string) => {
      const entry = claimed.get(svixId);
      if (entry) entry.result = result;
    }),
    release: vi.fn(async (svixId: string) => {
      claimed.delete(svixId);
    }),
  };

  const updateMessageStatus = vi.fn(
    async (tenantId: string, id: string, patch: { status: EmailMessageStatus }) => {
      const row = store.find((m) => m.tenantId === tenantId && m.id === id);
      if (row) row.status = patch.status;
    },
  );

  const messagesStore = {
    findByProviderMessageId: vi.fn(async (tenantId: string, providerMessageId: string) => {
      const row = store.find(
        (m) => m.tenantId === tenantId && m.providerMessageId === providerMessageId,
      );
      return row ? { id: row.id, status: row.status, toEmails: row.toEmails } : null;
    }),
    updateMessageStatus,
  };

  const suppressions = { add: vi.fn(async () => undefined) };

  const deps: SendWebhookDeps = {
    events,
    messages: messagesStore,
    suppressions,
    now: () => NOW,
  };

  return { deps, events, messagesStore, updateMessageStatus, suppressions, claimed, store };
}

function event(svixId: string, type: string, extra: Record<string, unknown> = {}): VerifiedWebhookEvent {
  return {
    svixId,
    payload: {
      type,
      created_at: "2026-11-07T10:00:00.000Z",
      data: { email_id: "re_msg_1", to: ["Client@Example.com"], ...extra },
    },
  };
}

const TENANT = "tenant_a";
const MESSAGE: FakeMessage = {
  id: "msg_row_1",
  tenantId: TENANT,
  providerMessageId: "re_msg_1",
  status: "sent",
  toEmails: ["client@example.com"],
};

describe("mapResendEventType", () => {
  it.each([
    ["email.sent", "sent"],
    ["email.delivered", "delivered"],
    ["email.bounced", "bounced"],
    ["email.complained", "complained"],
    ["email.opened", "opened"],
  ] as const)("maps %s to %s", (type, status) => {
    expect(mapResendEventType(type)).toBe(status);
  });

  it.each(["email.delivery_delayed", "email.clicked", "email.received", "email.unknown"])(
    "returns null for %s (no ledger status change)",
    (type) => {
      expect(mapResendEventType(type)).toBeNull();
    },
  );
});

describe("canTransitionStatus", () => {
  it("never lets delivered overwrite bounced or complained", () => {
    expect(canTransitionStatus("bounced", "delivered")).toBe(false);
    expect(canTransitionStatus("complained", "delivered")).toBe(false);
  });

  it("only lets opened follow sent or delivered", () => {
    expect(canTransitionStatus("sent", "opened")).toBe(true);
    expect(canTransitionStatus("delivered", "opened")).toBe(true);
    expect(canTransitionStatus("queued", "opened")).toBe(false);
  });

  it("lets bounce and complaint follow delivery or open", () => {
    expect(canTransitionStatus("delivered", "bounced")).toBe(true);
    expect(canTransitionStatus("opened", "complained")).toBe(true);
  });

  it("never moves a message backwards to sent", () => {
    expect(canTransitionStatus("delivered", "sent")).toBe(false);
  });
});

describe("parseResendSendEvent", () => {
  it("normalizes recipients and reads the provider message id", () => {
    const parsed = parseResendSendEvent({
      type: "email.bounced",
      data: { email_id: " re_9 ", to: ["A@B.com", "a@b.com", "not-an-address"] },
    });
    expect(parsed).toEqual({
      type: "email.bounced",
      providerMessageId: "re_9",
      recipients: ["a@b.com"],
      createdAt: null,
    });
  });

  it("throws SendEventPayloadError when email_id is missing", () => {
    expect(() => parseResendSendEvent({ type: "email.sent", data: {} })).toThrow(SendEventPayloadError);
  });
});

describe("applySendEvent", () => {
  it("applies a delivered event to a sent message", async () => {
    const { deps, updateMessageStatus, events } = makeDeps([{ ...MESSAGE }]);
    const outcome = await applySendEvent({ tenantId: TENANT, event: event("svix_1", "email.delivered"), deps });

    expect(outcome).toBe("applied");
    expect(updateMessageStatus).toHaveBeenCalledWith(TENANT, "msg_row_1", {
      status: "delivered",
      statusUpdatedAt: NOW.toISOString(),
    });
    expect(events.complete).toHaveBeenCalledWith("svix_1", "applied");
  });

  it("returns duplicate for a redelivered svix id without touching the ledger again", async () => {
    const { deps, updateMessageStatus, suppressions } = makeDeps([{ ...MESSAGE }]);
    const first = await applySendEvent({ tenantId: TENANT, event: event("svix_dup", "email.delivered"), deps });
    const second = await applySendEvent({ tenantId: TENANT, event: event("svix_dup", "email.delivered"), deps });

    expect(first).toBe("applied");
    expect(second).toBe("duplicate");
    expect(updateMessageStatus).toHaveBeenCalledTimes(1);
    expect(suppressions.add).not.toHaveBeenCalled();
  });

  it("ignores delivered after bounced so the status stays bounced", async () => {
    const { deps, updateMessageStatus, events, store } = makeDeps([{ ...MESSAGE, status: "bounced" }]);
    const outcome = await applySendEvent({ tenantId: TENANT, event: event("svix_2", "email.delivered"), deps });

    expect(outcome).toBe("ignored");
    expect(updateMessageStatus).not.toHaveBeenCalled();
    expect(events.complete).toHaveBeenCalledWith("svix_2", "ignored_no_transition");
    expect(store[0]?.status).toBe("bounced");
  });

  it("adds each recipient to suppression with reason bounce on a bounced event", async () => {
    const { deps, suppressions, updateMessageStatus } = makeDeps([{ ...MESSAGE, status: "delivered" }]);
    const outcome = await applySendEvent({
      tenantId: TENANT,
      event: event("svix_3", "email.bounced", { to: ["client@example.com", "other@example.com"] }),
      deps,
    });

    expect(outcome).toBe("applied");
    expect(updateMessageStatus).toHaveBeenCalledWith(TENANT, "msg_row_1", expect.objectContaining({ status: "bounced" }));
    expect(suppressions.add).toHaveBeenCalledTimes(2);
    expect(suppressions.add).toHaveBeenCalledWith(TENANT, "client@example.com", "bounce", "msg_row_1");
    expect(suppressions.add).toHaveBeenCalledWith(TENANT, "other@example.com", "bounce", "msg_row_1");
  });

  it("adds suppression with reason complaint on a complained event", async () => {
    const { deps, suppressions } = makeDeps([{ ...MESSAGE, status: "delivered" }]);
    await applySendEvent({ tenantId: TENANT, event: event("svix_4", "email.complained"), deps });
    expect(suppressions.add).toHaveBeenCalledWith(TENANT, "client@example.com", "complaint", "msg_row_1");
  });

  it("falls back to the ledger recipients when the event carries none", async () => {
    const { deps, suppressions } = makeDeps([{ ...MESSAGE, status: "delivered", toEmails: ["Fallback@Example.com"] }]);
    await applySendEvent({ tenantId: TENANT, event: event("svix_5", "email.bounced", { to: [] }), deps });
    expect(suppressions.add).toHaveBeenCalledWith(TENANT, "fallback@example.com", "bounce", "msg_row_1");
  });

  it("records unknown_message when no ledger row matches", async () => {
    const { deps, updateMessageStatus, suppressions, events } = makeDeps([{ ...MESSAGE }]);
    const outcome = await applySendEvent({
      tenantId: TENANT,
      event: { svixId: "svix_6", payload: { type: "email.bounced", data: { email_id: "re_unknown", to: ["x@y.com"] } } },
      deps,
    });

    expect(outcome).toBe("unknown_message");
    expect(updateMessageStatus).not.toHaveBeenCalled();
    expect(suppressions.add).not.toHaveBeenCalled();
    expect(events.complete).toHaveBeenCalledWith("svix_6", "unknown_message");
  });

  it("scopes the lookup and the update to the tenant", async () => {
    const otherTenantMessage: FakeMessage = { ...MESSAGE, id: "msg_other", tenantId: "tenant_b" };
    const { deps, messagesStore, updateMessageStatus } = makeDeps([otherTenantMessage]);

    const outcome = await applySendEvent({ tenantId: TENANT, event: event("svix_7", "email.delivered"), deps });

    expect(messagesStore.findByProviderMessageId).toHaveBeenCalledWith(TENANT, "re_msg_1");
    expect(outcome).toBe("unknown_message");
    expect(updateMessageStatus).not.toHaveBeenCalled();
  });

  it("treats delivery_delayed as informational and changes nothing", async () => {
    const { deps, updateMessageStatus, events } = makeDeps([{ ...MESSAGE }]);
    const outcome = await applySendEvent({ tenantId: TENANT, event: event("svix_8", "email.delivery_delayed"), deps });

    expect(outcome).toBe("ignored");
    expect(updateMessageStatus).not.toHaveBeenCalled();
    expect(events.complete).toHaveBeenCalledWith("svix_8", "ignored_informational");
  });

  it("applies opened after delivered but ignores sent after delivered", async () => {
    const { deps, store } = makeDeps([{ ...MESSAGE, status: "delivered" }]);

    expect(await applySendEvent({ tenantId: TENANT, event: event("svix_9", "email.sent"), deps })).toBe("ignored");
    expect(store[0]?.status).toBe("delivered");

    expect(await applySendEvent({ tenantId: TENANT, event: event("svix_10", "email.opened"), deps })).toBe("applied");
    expect(store[0]?.status).toBe("opened");
  });

  it("releases the claim and rethrows when processing fails, so the provider retries", async () => {
    const { deps, events, claimed } = makeDeps([{ ...MESSAGE }]);
    deps.messages.updateMessageStatus = vi.fn(async () => {
      throw new Error("database unavailable");
    });

    await expect(
      applySendEvent({ tenantId: TENANT, event: event("svix_11", "email.delivered"), deps }),
    ).rejects.toThrow("database unavailable");
    expect(events.release).toHaveBeenCalledWith("svix_11");
    expect(claimed.has("svix_11")).toBe(false);
  });

  it("rejects an unusable payload before claiming the svix id", async () => {
    const { deps, events } = makeDeps([{ ...MESSAGE }]);
    await expect(
      applySendEvent({ tenantId: TENANT, event: { svixId: "svix_12", payload: { type: "email.sent" } }, deps }),
    ).rejects.toBeInstanceOf(SendEventPayloadError);
    expect(events.claim).not.toHaveBeenCalled();
  });
});
