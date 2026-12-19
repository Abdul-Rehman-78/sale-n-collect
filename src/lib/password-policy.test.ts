import { describe, expect, it } from "vitest";
import {
  analyzePassword,
  getPasswordStrength,
  isPasswordPolicyMet,
  newPasswordSchema,
  scorePasswordStrength,
  validateNewPassword,
} from "@/lib/password-policy";

describe("password-policy", () => {
  it("requires min length, letter, and number", () => {
    expect(isPasswordPolicyMet("short1")).toBe(false);
    expect(isPasswordPolicyMet("longenough")).toBe(false);
    expect(isPasswordPolicyMet("12345678")).toBe(false);
    expect(isPasswordPolicyMet("Password1")).toBe(true);
  });

  it("analyzePassword reports requirement flags", () => {
    const result = analyzePassword("Password1");
    expect(result.met).toBe(true);
    expect(result.requirements).toEqual({ minLength: true, hasLetter: true, hasNumber: true });
  });

  it("validateNewPassword returns first zod issue", () => {
    expect(validateNewPassword("abc")).toBe("Password must be at least 8 characters");
    expect(validateNewPassword("abcdefgh")).toBe("Password must include a number");
    expect(validateNewPassword("Password1")).toBeNull();
  });

  it("scores strength from length and variety", () => {
    expect(scorePasswordStrength("")).toBe(0);
    expect(scorePasswordStrength("pass1234")).toBeGreaterThanOrEqual(1);
    expect(scorePasswordStrength("Password123!")).toBeGreaterThanOrEqual(3);
  });

  it("getPasswordStrength maps labels", () => {
    expect(getPasswordStrength("").label).toBe("empty");
    expect(getPasswordStrength("pass1234").label).not.toBe("empty");
  });

  it("newPasswordSchema matches policy", () => {
    expect(newPasswordSchema.safeParse("Password1").success).toBe(true);
    expect(newPasswordSchema.safeParse("pass").success).toBe(false);
  });
});
