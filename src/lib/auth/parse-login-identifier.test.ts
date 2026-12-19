import { describe, expect, it } from "vitest";
import { parseLoginIdentifier } from "./parse-login-identifier";

describe("parseLoginIdentifier", () => {
  it("accepts an email", () => {
    expect(parseLoginIdentifier("  User@Example.com ")).toEqual({
      ok: true,
      kind: "email",
      value: "user@example.com",
    });
  });

  it("normalizes a Pakistan mobile to E.164", () => {
    expect(parseLoginIdentifier("03001234567")).toEqual({
      ok: true,
      kind: "phone",
      value: "+923001234567",
    });
    expect(parseLoginIdentifier("+92 300 1234567")).toEqual({
      ok: true,
      kind: "phone",
      value: "+923001234567",
    });
  });

  it("normalizes a non-Pakistan mobile when the country code is included", () => {
    expect(parseLoginIdentifier("+966 565098327")).toEqual({
      ok: true,
      kind: "phone",
      value: "+966565098327",
    });
  });

  it("rejects an empty value, a bad email, and a number that is not a mobile", () => {
    expect(parseLoginIdentifier("  ").ok).toBe(false);
    expect(parseLoginIdentifier("not-an-email").ok).toBe(false);
    expect(parseLoginIdentifier("user@").ok).toBe(false);
    expect(parseLoginIdentifier("123").ok).toBe(false);
  });
});
