import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseServiceRole } from "@/lib/supabase/server";

/** Service-role client type used by every email-center store. */
export type EmailDb = SupabaseClient;

/** Minimal shape of a PostgREST error (the fields the stores read). */
export type DbError = { message: string; code?: string } | null;

/** Store failure with the Postgres error code when one exists (for example 23505 unique violation). */
export class EmailStoreError extends Error {
  readonly code: string;

  constructor(message: string, code = "") {
    super(message);
    this.name = "EmailStoreError";
    this.code = code;
  }
}

/** Resolves the service-role client at call time, so importing a store never reads env. */
export function resolveDb(client?: EmailDb): EmailDb {
  return client ?? getSupabaseServiceRole();
}

/** Trims a required string. A blank value is a programming error, never a wildcard query. */
export function requireText(value: string | null | undefined, label: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) throw new EmailStoreError(`${label} is required.`, "VALIDATION");
  return trimmed;
}

/** Every company query is scoped by this value. Platform rows use tenantId = "platform". */
export function requireTenant(tenantId: string): string {
  return requireText(tenantId, "tenantId");
}

export function throwOnDbError(error: DbError | unknown, context: string): void {
  if (!error) return;
  const { message, code } = error as { message?: unknown; code?: unknown };
  throw new EmailStoreError(
    `${context}: ${typeof message === "string" ? message : "database error"}`,
    typeof code === "string" ? code : "",
  );
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "23505";
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Normalizes a Postgres timestamptz to an ISO string. Unparseable or empty values give null. */
export function toIsoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

export function toIsoOr(value: string | null | undefined, fallback = ""): string {
  return toIsoOrNull(value) ?? fallback;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function textArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Returns value when it is one of the allowed literals, otherwise the fallback. */
export function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}
