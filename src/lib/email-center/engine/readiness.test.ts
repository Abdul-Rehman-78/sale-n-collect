import { describe, expect, it } from "vitest";
import { CONNECTION_HEALTH, type ConnectionHealth, type ConnectionStateRow } from "../contracts";
import {
  assertTransition,
  canTransition,
  deriveActiveSendRoute,
  InvalidConnectionTransitionError,
  pickImplicitActiveSendRoute,
} from "./readiness";

describe("canTransition", () => {
  it.each<[ConnectionHealth, ConnectionHealth]>([
    ["not_configured", "needs_verification"],
    ["needs_verification", "verifying"],
    ["verifying", "ready"],
    ["verifying", "needs_verification"],
    ["verifying", "blocked"],
    ["ready", "degraded"],
    ["ready", "blocked"],
    ["degraded", "ready"],
    ["degraded", "blocked"],
    ["blocked", "needs_verification"],
    ["expired", "needs_verification"],
    ["pending_approval", "ready"],
    ["pending_approval", "blocked"],
  ])("allows %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each<[ConnectionHealth, ConnectionHealth]>([
    ["not_configured", "ready"],
    ["needs_verification", "ready"],
    ["ready", "verifying"],
    ["blocked", "ready"],
    ["degraded", "pending_approval"],
    ["expired", "ready"],
  ])("rejects %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it("allows disconnect from every state except not_configured itself", () => {
    for (const from of CONNECTION_HEALTH) {
      expect(canTransition(from, "not_configured")).toBe(from !== "not_configured");
    }
  });

  it("treats a same-state move as not a transition", () => {
    expect(canTransition("ready", "ready")).toBe(false);
  });
});

describe("assertTransition", () => {
  it("returns the target state when valid", () => {
    expect(assertTransition("verifying", "ready")).toBe("ready");
  });

  it("throws InvalidConnectionTransitionError when invalid", () => {
    expect(() => assertTransition("blocked", "ready")).toThrow(InvalidConnectionTransitionError);
  });
});

type Row = Pick<ConnectionStateRow, "connectionKey" | "capabilities" | "active" | "health">;

function sendRow(connectionKey: string, active: boolean, health: ConnectionHealth = "ready"): Row {
  return { connectionKey, capabilities: ["send"], active, health };
}

describe("deriveActiveSendRoute", () => {
  it("returns null when no send row is active", () => {
    expect(deriveActiveSendRoute([sendRow("resend_send", false)])).toBeNull();
  });

  it("returns the single active send key", () => {
    expect(
      deriveActiveSendRoute([sendRow("resend_send", false), sendRow("smtp_send", true)]),
    ).toBe("smtp_send");
  });

  it("returns null when more than one send row is active", () => {
    expect(
      deriveActiveSendRoute([sendRow("resend_send", true), sendRow("smtp_send", true)]),
    ).toBeNull();
  });

  it("ignores active mailbox rows", () => {
    const mailbox: Row = {
      connectionKey: "gmail_mailbox",
      capabilities: ["mailbox_read"],
      active: true,
      health: "ready",
    };
    expect(deriveActiveSendRoute([mailbox, sendRow("resend_send", true)])).toBe("resend_send");
  });
});

describe("pickImplicitActiveSendRoute", () => {
  it("picks the only ready send row when nothing is active", () => {
    expect(
      pickImplicitActiveSendRoute([
        sendRow("resend_send", false, "ready"),
        sendRow("smtp_send", false, "needs_verification"),
      ]),
    ).toBe("resend_send");
  });

  it("returns null when more than one send row is ready", () => {
    expect(
      pickImplicitActiveSendRoute([
        sendRow("resend_send", false, "ready"),
        sendRow("smtp_send", false, "ready"),
      ]),
    ).toBeNull();
  });

  it("returns null when a route is already active", () => {
    expect(pickImplicitActiveSendRoute([sendRow("resend_send", true, "ready")])).toBeNull();
  });
});
