import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const VERSION_PREFIX = "v1";

export class LlmSecretsCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmSecretsCryptoError";
  }
}

function resolveEncryptionKey(): Buffer {
  const raw = process.env.LLM_SECRETS_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new LlmSecretsCryptoError(
      "LLM_SECRETS_ENCRYPTION_KEY is not configured. Set a 32-byte key as base64 or hex."
    );
  }

  const base64Key = Buffer.from(raw, "base64");
  if (base64Key.length === 32) {
    return base64Key;
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  throw new LlmSecretsCryptoError(
    "LLM_SECRETS_ENCRYPTION_KEY must decode to exactly 32 bytes (base64 or 64-char hex)."
  );
}

export function encryptLlmSecret(plaintext: string): string {
  const key = resolveEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    VERSION_PREFIX,
    iv.toString("base64url"),
    encrypted.toString("base64url"),
    tag.toString("base64url"),
  ].join(":");
}

export function decryptLlmSecret(ciphertext: string): string {
  const key = resolveEncryptionKey();
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
    throw new LlmSecretsCryptoError("Invalid LLM secret ciphertext format.");
  }

  const [, ivPart, encryptedPart, tagPart] = parts;
  const iv = Buffer.from(ivPart, "base64url");
  const encrypted = Buffer.from(encryptedPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString("utf8");
}
