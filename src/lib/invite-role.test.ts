import { describe, expect, it } from "vitest";
import { resolveInviteRole } from "@/lib/invite-role";

describe("resolveInviteRole", () => {
  it("lets an admin grant admin and staff", () => {
    expect(resolveInviteRole({ requestedRole: "admin", callerCanGrantAdmin: true })).toEqual({
      ok: true,
      role: "admin",
    });
    expect(resolveInviteRole({ requestedRole: "staff", callerCanGrantAdmin: true })).toEqual({
      ok: true,
      role: "staff",
    });
  });

  it("refuses a staff caller who requests the admin role", () => {
    const result = resolveInviteRole({ requestedRole: "admin", callerCanGrantAdmin: false });
    expect(result.ok).toBe(false);
  });

  it("refuses a staff caller who omits the role (no silent admin default)", () => {
    const result = resolveInviteRole({ requestedRole: undefined, callerCanGrantAdmin: false });
    expect(result).toEqual({ ok: true, role: "staff" });
  });

  it("refuses an unrecognised role for a staff caller instead of granting admin", () => {
    const result = resolveInviteRole({ requestedRole: "owner", callerCanGrantAdmin: false });
    expect(result.ok).toBe(false);
  });

  it("keeps the admin default for admin and platform bootstrap callers", () => {
    expect(resolveInviteRole({ requestedRole: undefined, callerCanGrantAdmin: true })).toEqual({
      ok: true,
      role: "admin",
    });
  });
});
