import { describe, expect, it } from "vitest";
import { INVALID_LOGIN_MESSAGE, NO_PASSWORD_MESSAGE, resolvePasswordLogin } from "./password-login";

const user = {
  id: "user-1",
  name: "Amina",
  email: "amina@example.com",
  role: "admin",
  tenantId: "tenant-1",
};

describe("resolvePasswordLogin", () => {
  it("rejects an unknown phone with the same message as a bad password", async () => {
    const result = await resolvePasswordLogin("03009998888", {
      findActiveByEmail: async () => null,
      findActiveById: async () => null,
      verifiedUserIdForPhone: async () => null,
      passwordIsSet: async () => false,
    });
    expect(result).toEqual({
      ok: false,
      code: "invalid",
      message: INVALID_LOGIN_MESSAGE,
      lockKey: "+923009998888",
    });
  });

  it("does not sign in with a phone that is saved but not verified", async () => {
    const result = await resolvePasswordLogin("+923001112233", {
      findActiveByEmail: async () => user,
      findActiveById: async () => user,
      verifiedUserIdForPhone: async () => null,
      passwordIsSet: async () => true,
    });
    expect(result.ok).toBe(false);
    if (!result.ok && result.code !== "invalid_identifier") {
      expect(result.message).toBe(INVALID_LOGIN_MESSAGE);
    }
  });

  it("asks for a verification code when the linked number has no password", async () => {
    const result = await resolvePasswordLogin("03001112233", {
      findActiveByEmail: async () => null,
      findActiveById: async () => user,
      verifiedUserIdForPhone: async () => user.id,
      passwordIsSet: async () => false,
    });
    expect(result).toMatchObject({
      ok: false,
      code: "no_password",
      message: NO_PASSWORD_MESSAGE,
      lockKey: user.email,
    });
  });

  it("returns the account when the linked number has a password", async () => {
    const result = await resolvePasswordLogin("03001112233", {
      findActiveByEmail: async () => null,
      findActiveById: async () => user,
      verifiedUserIdForPhone: async () => user.id,
      passwordIsSet: async () => true,
    });
    expect(result).toEqual({ ok: true, user, lockKey: user.email });
  });
});
