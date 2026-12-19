import { describe, expect, it } from "vitest";

import { codeChallengeS256, generateCodeVerifier } from "./pkce";

describe("PKCE helpers", () => {
  it("builds a 43-character base64url verifier", () => {
    const verifier = generateCodeVerifier();
    expect(verifier).toHaveLength(43);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("generates a different verifier on every call", () => {
    expect(generateCodeVerifier()).not.toBe(generateCodeVerifier());
  });

  it("derives the S256 challenge from the verifier (RFC 7636 appendix B vector)", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(codeChallengeS256(verifier)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("produces a challenge that differs from the verifier", () => {
    const verifier = generateCodeVerifier();
    expect(codeChallengeS256(verifier)).not.toBe(verifier);
  });
});
