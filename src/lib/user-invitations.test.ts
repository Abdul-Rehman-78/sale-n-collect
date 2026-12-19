import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { invitationStatusMessage } from "@/lib/user-invitations";

describe("invitationStatusMessage", () => {
  it("returns distinct copy for expired and accepted tokens", () => {
    expect(invitationStatusMessage("expired")).toMatch(/expired/i);
    expect(invitationStatusMessage("accepted")).toMatch(/already been used/i);
    expect(invitationStatusMessage("not_found")).toMatch(/not valid/i);
  });
});

export function isUserInvitationExpired(expiresAt: string, nowMs = Date.now()): boolean {
  return new Date(expiresAt).getTime() < nowMs;
}

describe("isUserInvitationExpired", () => {
  it("treats past expiry as expired", () => {
    expect(isUserInvitationExpired("2020-01-01T00:00:00.000Z", Date.now())).toBe(true);
    expect(isUserInvitationExpired("2099-01-01T00:00:00.000Z", Date.now())).toBe(false);
  });
});
