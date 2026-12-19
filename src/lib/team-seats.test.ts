import { describe, expect, it } from "vitest";
import { checkSeatAvailable, countTeamSeats, resolveTeamLimit } from "@/lib/team-seats";

describe("resolveTeamLimit", () => {
  it("uses the plan cap when there is no override row", () => {
    expect(resolveTeamLimit({ override: undefined, planMaxTeamMembers: 5 })).toBe(5);
  });

  it("treats a missing plan cap as unlimited", () => {
    expect(resolveTeamLimit({ override: undefined, planMaxTeamMembers: null })).toBeNull();
  });

  it("lets a superadmin override the plan with a custom cap", () => {
    expect(resolveTeamLimit({ override: 12, planMaxTeamMembers: 5 })).toBe(12);
  });

  it("treats an explicit null override as unlimited even when the plan caps seats", () => {
    expect(resolveTeamLimit({ override: null, planMaxTeamMembers: 5 })).toBeNull();
  });
});

describe("countTeamSeats", () => {
  it("adds active members and pending invites", () => {
    expect(countTeamSeats({ activeMembers: 3, pendingInvites: 2 })).toBe(5);
  });

  it("never goes negative", () => {
    expect(countTeamSeats({ activeMembers: -1, pendingInvites: 0 })).toBe(0);
  });
});

describe("checkSeatAvailable", () => {
  it("passes while seats remain", () => {
    expect(checkSeatAvailable({ used: 4, limit: 5 })).toMatchObject({ ok: true, used: 4, limit: 5 });
  });

  it("passes when the last seat is taken exactly", () => {
    expect(checkSeatAvailable({ used: 4, limit: 5, requested: 1 }).ok).toBe(true);
  });

  it("refuses once the cap would be exceeded", () => {
    const result = checkSeatAvailable({ used: 5, limit: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("team_allowance_reached");
      expect(result.message).toMatch(/allowance is full/i);
    }
  });

  it("refuses a multi-seat request that would overflow", () => {
    expect(checkSeatAvailable({ used: 4, limit: 5, requested: 2 }).ok).toBe(false);
  });

  it("never refuses when the limit is unlimited", () => {
    expect(checkSeatAvailable({ used: 999, limit: null })).toMatchObject({ ok: true, limit: null });
  });
});
