import { describe, expect, it } from "vitest";
import { INVALID_MOBILE_MESSAGE } from "@/lib/phone-pk";
import { signupSchema } from "./signup";

const base = {
  name: "Ayesha Khan",
  companyName: "Noor Traders",
  address: "Plot 14, S.I.T.E., Karachi",
  province: "Sindh",
  ntn: "1234567-8",
  strn: "",
  email: "ayesha@example.com",
  password: "secret123",
};

describe("signupSchema phone", () => {
  it("allows a blank phone", () => {
    expect(signupSchema.safeParse({ ...base, phone: "" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, phone: "   " }).success).toBe(true);
    expect(signupSchema.safeParse(base).success).toBe(true);
  });

  it("accepts Pakistan local and any international mobile format", () => {
    expect(signupSchema.safeParse({ ...base, phone: "03001234567" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, phone: "+971 50 123 4567" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, phone: "0044 7911 123456" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, phone: "+1 (236) 881-2555" }).success).toBe(true);
  });

  it("rejects a landline with a field error on phone", () => {
    const result = signupSchema.safeParse({ ...base, phone: "0211111111" });
    expect(result.success).toBe(false);
    if (result.success) return;
    const issue = result.error.issues.find((i) => i.path[0] === "phone");
    expect(issue?.message).toBe(INVALID_MOBILE_MESSAGE);
  });
});
