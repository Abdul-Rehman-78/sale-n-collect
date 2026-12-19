/**
 * Inbound rules and automation for one company, as the superadmin edits them. PURE.
 *
 * The same limits and readiness rule as the company screen (saveSyncRulesAction and
 * saveAutoReplyAction), without the session: the caller passes the company row.
 */

import type { CompanyEmailSettingsRow, ConnectionCapability, ConnectionHealth } from "@/lib/email-center/contracts";
import { isValidLookbackMinutes } from "@/components/email-center/org/view-model";

export const MAX_SYNC_KEYWORDS = 50;
export const MAX_SYNC_KEYWORD_LENGTH = 100;

/** Trims, drops blanks and removes exact duplicates. Null when a limit is exceeded. */
export function normalizeKeywords(input: readonly string[]): string[] | null {
  const keywords = input
    .map((keyword) => keyword.trim())
    .filter((keyword, index, all) => keyword !== "" && all.indexOf(keyword) === index);
  if (keywords.length > MAX_SYNC_KEYWORDS) return null;
  if (keywords.some((keyword) => keyword.length > MAX_SYNC_KEYWORD_LENGTH)) return null;
  return keywords;
}

export type SyncRulesInput = {
  /** Manual sync lookback in minutes. Omit to keep the stored value. */
  syncLookbackMinutes?: number;
  syncKeywords: string[];
};

export type SyncRulesRowResult =
  | { ok: true; row: CompanyEmailSettingsRow }
  | { ok: false; error: "invalid_lookback" | "invalid_keywords" };

/** Settings row to write for an inbound rules save. Access and sender fields are kept from the base row. */
export function buildSyncRulesRow(
  base: CompanyEmailSettingsRow,
  input: SyncRulesInput,
  actorEmail: string,
  now: string,
): SyncRulesRowResult {
  if (input.syncLookbackMinutes !== undefined && !isValidLookbackMinutes(input.syncLookbackMinutes)) {
    return { ok: false, error: "invalid_lookback" };
  }
  const keywords = normalizeKeywords(input.syncKeywords);
  if (!keywords) return { ok: false, error: "invalid_keywords" };
  return {
    ok: true,
    row: {
      ...base,
      syncLookbackMinutes: input.syncLookbackMinutes ?? base.syncLookbackMinutes,
      syncKeywords: keywords,
      updatedBy: actorEmail,
      updatedAt: now,
    },
  };
}

export type AutoReplyBlocker = "send" | "receive" | "from";

export type AutoReplyReadinessInput = {
  capabilities: readonly ConnectionCapability[];
  active: boolean;
  health: ConnectionHealth;
  outboundIdentityVerifiedAt: string | null;
};

/**
 * Auto-reply on first inbound mail needs the active send route ready, a ready receive
 * route, and a verified From identity. Returns the first missing piece, or null.
 */
export function autoReplyBlocker(states: readonly AutoReplyReadinessInput[]): AutoReplyBlocker | null {
  const activeSend = states.find((row) => row.active && row.capabilities.includes("send")) ?? null;
  const receiveReady = states.some(
    (row) => row.active && !row.capabilities.includes("send") && row.health === "ready",
  );
  if (!activeSend || activeSend.health !== "ready") return "send";
  if (!receiveReady) return "receive";
  if (!activeSend.outboundIdentityVerifiedAt) return "from";
  return null;
}
