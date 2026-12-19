import { createHash, randomBytes } from "node:crypto";

/** PKCE code verifier (RFC 7636): 32 random bytes, base64url, 43 characters. */
export function generateCodeVerifier(): string {
  return randomBytes(32).toString("base64url");
}

/** S256 code challenge for a verifier: base64url(sha256(verifier)). */
export function codeChallengeS256(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}
