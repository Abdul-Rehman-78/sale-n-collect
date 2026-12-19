import "server-only";

import { randomBytes } from "node:crypto";

import { resolveDb, throwOnDbError, type EmailDb } from "@/lib/email-center/store/shared";

import { GMAIL_OAUTH_PROVIDER as PROVIDER } from "./config";

const TABLE = "EmailOauthPendingState";

/** A pending sign-in expires ten minutes after it starts. */
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export type OauthStateErrorCode = "state_invalid" | "state_expired";

/** Raised when a callback presents a state that is unknown, already used, or expired. */
export class OauthStateError extends Error {
  readonly code: OauthStateErrorCode;

  constructor(code: OauthStateErrorCode) {
    super(code);
    this.name = "OauthStateError";
    this.code = code;
  }
}

/** Random, URL-safe OAuth state (256 bits). */
export function generateOauthState(): string {
  return randomBytes(32).toString("base64url");
}

export type SavePendingStateInput = {
  tenantId: string;
  createdBy: string;
  state: string;
  codeVerifier: string;
  now?: Date;
};

/** Stores a pending sign-in. Expired rows for the provider are pruned first (best effort). */
export async function savePendingOauthState(input: SavePendingStateInput, client?: EmailDb): Promise<{ expiresAt: string }> {
  const db = resolveDb(client);
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + OAUTH_STATE_TTL_MS).toISOString();

  await db.from(TABLE).delete().eq("provider", PROVIDER).lt("expiresAt", now.toISOString());

  const { error } = await db.from(TABLE).insert({
    state: input.state,
    tenantId: input.tenantId,
    provider: PROVIDER,
    codeVerifier: input.codeVerifier,
    createdBy: input.createdBy,
    createdAt: now.toISOString(),
    expiresAt,
  });
  throwOnDbError(error, "save Gmail sign-in state");
  return { expiresAt };
}

export type ConsumedOauthState = {
  codeVerifier: string;
  createdBy: string;
};

/**
 * Single-use consume. The row is deleted in the same statement that reads it, so a replayed
 * callback finds nothing. Rows for another tenant are left alone and reported as invalid.
 */
export async function consumePendingOauthState(
  input: { state: string; tenantId: string; now?: Date },
  client?: EmailDb,
): Promise<ConsumedOauthState> {
  const state = input.state.trim();
  if (!state) throw new OauthStateError("state_invalid");

  const db = resolveDb(client);
  const now = input.now ?? new Date();
  const { data, error } = await db
    .from(TABLE)
    .delete()
    .eq("state", state)
    .eq("provider", PROVIDER)
    .eq("tenantId", input.tenantId)
    .select("state, codeVerifier, createdBy, expiresAt");
  throwOnDbError(error, "consume Gmail sign-in state");

  const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  if (!row) throw new OauthStateError("state_invalid");

  const expiresAt = Date.parse(typeof row.expiresAt === "string" ? row.expiresAt : "");
  if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) {
    throw new OauthStateError("state_expired");
  }
  const codeVerifier = typeof row.codeVerifier === "string" ? row.codeVerifier : "";
  if (!codeVerifier) throw new OauthStateError("state_invalid");

  return {
    codeVerifier,
    createdBy: typeof row.createdBy === "string" ? row.createdBy : "",
  };
}
