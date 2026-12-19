import { describe, expect, it } from "vitest";
import {
  firstInvalidOnboardField,
  hasOnboardErrors,
  isValidEmailAddress,
  validateOnboardDraft,
  type OnboardDraft,
} from "@/lib/onboard-teammate-validation";

function draft(overrides: Partial<OnboardDraft> = {}): OnboardDraft {
  return {
    mode: "create",
    email: "teammate@company.com",
    name: "Moiz Khan",
    password: "Secret123",
    confirm: "Secret123",
    phone: "",
    moduleIds: ["sales"],
    requiresModules: true,
    existingEmails: new Set(),
    ...overrides,
  };
}

describe("isValidEmailAddress", () => {
  it("accepts ordinary addresses and trims whitespace", () => {
    expect(isValidEmailAddress("a@b.co")).toBe(true);
    expect(isValidEmailAddress("  name.last@company.pk ")).toBe(true);
  });

  it("rejects addresses without a real domain", () => {
    expect(isValidEmailAddress("a@b")).toBe(false);
    expect(isValidEmailAddress("a@b.c")).toBe(false);
    expect(isValidEmailAddress("a b@company.com")).toBe(false);
    expect(isValidEmailAddress("no-at-sign.com")).toBe(false);
    expect(isValidEmailAddress("")).toBe(false);
    expect(isValidEmailAddress(null)).toBe(false);
  });
});

describe("validateOnboardDraft (create mode)", () => {
  it("passes a complete, valid draft", () => {
    const errors = validateOnboardDraft(draft());
    expect(errors).toEqual({});
    expect(hasOnboardErrors(errors)).toBe(false);
  });

  it("requires email, name, password and confirmation", () => {
    const errors = validateOnboardDraft(draft({ email: "", name: "  ", password: "", confirm: "" }));
    expect(errors.email).toBeTruthy();
    expect(errors.name).toBeTruthy();
    expect(errors.password).toBeTruthy();
    expect(errors.confirm).toBeTruthy();
  });

  it("flags a malformed email", () => {
    expect(validateOnboardDraft(draft({ email: "moiz@company" })).email).toMatch(/valid email/);
  });

  it("flags an email that already belongs to a company account, case-insensitively", () => {
    const errors = validateOnboardDraft(
      draft({ email: "Teammate@Company.com", existingEmails: new Set(["teammate@company.com"]) }),
    );
    expect(errors.email).toBe("An account with this email already exists.");
  });

  it("flags a name longer than the limit", () => {
    expect(validateOnboardDraft(draft({ name: "x".repeat(81) })).name).toMatch(/under 80/);
    expect(validateOnboardDraft(draft({ name: "x".repeat(80) })).name).toBeUndefined();
  });

  it("applies the password policy and the confirmation match", () => {
    expect(validateOnboardDraft(draft({ password: "short1", confirm: "short1" })).password).toMatch(
      /at least 8/,
    );
    expect(validateOnboardDraft(draft({ password: "onlyletters", confirm: "onlyletters" })).password).toMatch(
      /number/,
    );
    expect(validateOnboardDraft(draft({ confirm: "Secret124" })).confirm).toBe("Passwords do not match.");
  });

  it("requires at least one module for a staff teammate when the picker is shown", () => {
    expect(validateOnboardDraft(draft({ moduleIds: [] })).modules).toBeTruthy();
    expect(validateOnboardDraft(draft({ moduleIds: [], requiresModules: false })).modules).toBeUndefined();
  });

  it("ignores phone in create mode", () => {
    expect(validateOnboardDraft(draft({ phone: "not a number" })).phone).toBeUndefined();
  });
});

describe("validateOnboardDraft (invite mode)", () => {
  const invite = (overrides: Partial<OnboardDraft> = {}) =>
    draft({ mode: "invite", name: "", password: "", confirm: "", ...overrides });

  it("passes with a valid email and no phone", () => {
    expect(validateOnboardDraft(invite())).toEqual({});
  });

  it("flags an email that already has a pending invitation, but only in invite mode", () => {
    const pendingInviteEmails = new Set(["teammate@company.com"]);
    expect(validateOnboardDraft(invite({ pendingInviteEmails })).email).toMatch(/already pending/);
    expect(validateOnboardDraft(draft({ pendingInviteEmails })).email).toBeUndefined();
  });

  it("prefers the existing-account message when the email already has an account", () => {
    const errors = validateOnboardDraft(
      invite({ existingEmails: new Set(["teammate@company.com"]), pendingInviteEmails: new Set(["teammate@company.com"]) }),
    );
    expect(errors.email).toBe("An account with this email already exists.");
  });

  it("accepts Pakistan and international mobiles and rejects a malformed one", () => {
    expect(validateOnboardDraft(invite({ phone: "0335 2003588" })).phone).toBeUndefined();
    expect(validateOnboardDraft(invite({ phone: "+971 50 123 4567" })).phone).toBeUndefined();
    expect(validateOnboardDraft(invite({ phone: "0044 7911 123456" })).phone).toBeUndefined();
    expect(validateOnboardDraft(invite({ phone: "12345" })).phone).toMatch(/valid mobile number/i);
  });

  it("does not require name or password", () => {
    const errors = validateOnboardDraft(invite());
    expect(errors.name).toBeUndefined();
    expect(errors.password).toBeUndefined();
    expect(errors.confirm).toBeUndefined();
  });
});

describe("firstInvalidOnboardField", () => {
  it("returns the first invalid field in form order so focus lands on it", () => {
    const errors = validateOnboardDraft(draft({ email: "", password: "x", confirm: "" }));
    expect(firstInvalidOnboardField(errors)).toBe("email");
    expect(firstInvalidOnboardField({})).toBeUndefined();
  });
});
