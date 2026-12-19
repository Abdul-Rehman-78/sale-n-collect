import "server-only";

import { decryptLlmSecret, encryptLlmSecret } from "@/lib/security/llm-secrets-crypto";

/**
 * Email credentials are encrypted with the shared AES-256-GCM helper
 * (LLM_SECRETS_ENCRYPTION_KEY), the same key WhatsApp connections use.
 * Plaintext never leaves server code; UIs receive presence flags only.
 */
export function encryptEmailCredentials(payload: unknown): string {
  return encryptLlmSecret(JSON.stringify(payload));
}

export function decryptEmailCredentials<T>(ciphertext: string): T {
  return JSON.parse(decryptLlmSecret(ciphertext)) as T;
}

/** Fingerprint for change detection without exposing the secret (sha256 hex, first 16 chars). */
export async function fingerprintSecret(value: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}
