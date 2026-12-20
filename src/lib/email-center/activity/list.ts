import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { isRetryableFailureCode } from "@/lib/email-center/engine/errors";
import type { EmailFailureCode } from "@/lib/email-center/contracts";

/**
 * Activity ledger read for the company Email control center. Sent and received
 * mail for one tenant, newest first, with keyset (cursor) pagination.
 */

const TABLE = "EmailMessage";
export const ACTIVITY_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

const COLUMNS = [
  "id",
  "direction",
  "lane",
  "purpose",
  "connectionKey",
  "usedPlatformFallback",
  "status",
  "fromEmail",
  "toEmails",
  "subject",
  "errorCode",
  "createdAt",
  "sentAt",
].join(", ");

export type ActivityRow = {
  id: string;
  direction: "outbound" | "inbound";
  lane: string;
  purpose: string;
  connectionKey: string;
  /** True when the message went out through the Amekit Sales and Collect platform route instead of the company's. */
  usedPlatformFallback: boolean;
  status: string;
  fromEmail: string;
  toEmails: string[];
  subject: string;
  /** Machine failure code. Render through EMAIL_FAILURE_MESSAGES only. */
  errorCode: string;
  createdAt: string;
  sentAt: string | null;
  /** True for a failed outbound row whose failure is transient. */
  retryable: boolean;
};

export type ActivityPage = {
  rows: ActivityRow[];
  nextCursor: string | null;
};

export type ListActivityOptions = {
  cursor?: string | null;
  limit?: number;
};

/** Minimal client surface used here; the service-role client satisfies it. */
export type ActivityDb = Pick<SupabaseClient, "from">;

type Cursor = { createdAt: string; id: string };

const CREATED_AT_PATTERN = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:?\d{2})?$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export function encodeActivityCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify({ c: cursor.createdAt, i: cursor.id }), "utf8").toString("base64url");
}

/** Returns null for anything that does not round-trip, so a tampered cursor cannot reach the filter. */
export function decodeActivityCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const { c, i } = parsed as { c?: unknown; i?: unknown };
    if (typeof c !== "string" || typeof i !== "string") return null;
    if (!CREATED_AT_PATTERN.test(c) || !ID_PATTERN.test(i)) return null;
    return { createdAt: c, id: i };
  } catch {
    return null;
  }
}

export function clampActivityLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return ACTIVITY_PAGE_SIZE;
  return Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(limit)));
}

function textArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toRow(raw: Record<string, unknown>): ActivityRow {
  const direction = raw.direction === "inbound" ? "inbound" : "outbound";
  const status = asText(raw.status);
  const errorCode = asText(raw.errorCode);
  const retryable =
    direction === "outbound" &&
    status === "failed" &&
    errorCode !== "" &&
    isRetryableFailureCode(errorCode as EmailFailureCode);
  return {
    id: asText(raw.id),
    direction,
    lane: asText(raw.lane),
    purpose: asText(raw.purpose),
    connectionKey: asText(raw.connectionKey),
    usedPlatformFallback: raw.usedPlatformFallback === true,
    status,
    fromEmail: asText(raw.fromEmail),
    toEmails: textArray(raw.toEmails),
    subject: asText(raw.subject),
    errorCode,
    createdAt: asText(raw.createdAt),
    sentAt: raw.sentAt ? asText(raw.sentAt) : null,
    retryable,
  };
}

/**
 * One page of the tenant's ledger, newest first. The tenant filter is always
 * applied explicitly because the service-role client bypasses row security.
 */
export async function listActivity(
  tenantId: string,
  options: ListActivityOptions = {},
  client?: ActivityDb,
): Promise<ActivityPage> {
  const tenant = tenantId.trim();
  if (!tenant) throw new Error("listActivity requires a tenantId");

  const limit = clampActivityLimit(options.limit);
  const cursor = decodeActivityCursor(options.cursor);
  const db: ActivityDb = client ?? getSupabaseServiceRole();

  let query = db
    .from(TABLE)
    .select(COLUMNS)
    .eq("tenantId", tenant)
    .order("createdAt", { ascending: false })
    .order("id", { ascending: false });

  if (cursor) {
    query = query.or(
      `createdAt.lt."${cursor.createdAt}",and(createdAt.eq."${cursor.createdAt}",id.lt."${cursor.id}")`,
    );
  }

  const { data, error } = await query.limit(limit + 1);
  if (error) throw new Error(`load email activity: ${error.message}`);

  const records = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  const hasMore = records.length > limit;
  const pageRecords = hasMore ? records.slice(0, limit) : records;
  const rows = pageRecords.map(toRow);
  const last = rows[rows.length - 1];

  return {
    rows,
    nextCursor: hasMore && last ? encodeActivityCursor({ createdAt: last.createdAt, id: last.id }) : null,
  };
}
