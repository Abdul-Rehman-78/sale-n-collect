import { describe, expect, it, vi } from "vitest";
import { saveAndVerify, setupActivation } from "./setup-panel-model";

describe("setupActivation", () => {
  it("disables Activate for an unverified route and shows the reason", () => {
    expect(setupActivation({ health: "needs_verification", active: false })).toEqual({
      canActivate: false,
      showReason: true,
    });
    expect(setupActivation({ health: "not_configured", active: false })).toEqual({
      canActivate: false,
      showReason: true,
    });
  });

  it("enables Activate for a verified, inactive route and hides the reason", () => {
    expect(setupActivation({ health: "ready", active: false })).toEqual({ canActivate: true, showReason: false });
  });

  it("hides the reason for a route that is already active", () => {
    expect(setupActivation({ health: "ready", active: true })).toEqual({ canActivate: false, showReason: false });
  });
});

describe("saveAndVerify", () => {
  it("runs verify after a successful save, in order", async () => {
    const calls: string[] = [];
    const result = await saveAndVerify(
      async () => {
        calls.push("save");
        return { ok: true as const };
      },
      async () => {
        calls.push("verify");
        return { ok: true as const };
      },
    );
    expect(calls).toEqual(["save", "verify"]);
    expect(result.verified?.ok).toBe(true);
  });

  it("does not verify when the save is refused", async () => {
    const verify = vi.fn(async () => ({ ok: true as const }));
    const result = await saveAndVerify(async () => ({ ok: false as const, message: "Missing key." }), verify);
    expect(verify).not.toHaveBeenCalled();
    expect(result.verified).toBeNull();
    expect(result.saved.ok).toBe(false);
  });

  it("reports a failed verify after a saved draft", async () => {
    const result = await saveAndVerify(
      async () => ({ ok: true as const }),
      async () => ({ ok: false as const, message: "Auth failed." }),
    );
    expect(result.saved.ok).toBe(true);
    expect(result.verified?.ok).toBe(false);
  });
});
