/**
 * Which platform Resend account is sending right now. PURE: marks and time arrive as data.
 * The order is the primary, then each fallback. The account in use is the first one not marked
 * out of quota; when every account is marked the primary is shown, because the gateway ignores
 * marks in that case and asks the primary first.
 */

import { fingerprintResendKey } from "../transports/resend";

export type PlatformSendAccount = {
  fromEmail: string;
  /** ISO time the account is asked again, or null when it is not marked out of service. */
  exhaustedUntil: string | null;
  /** Why it is out: its quota is used up, or Resend refused its key or sending domain. */
  issue: "quota" | "fault" | null;
  inUse: boolean;
};

const FAULT_PREFIX = "fault|";

/** A mark for an account whose key or sending domain Resend refused, until the given time. */
export function faultMark(untilIso: string): string {
  return `${FAULT_PREFIX}${untilIso}`;
}

/** Reads a stored mark: until when, and whether it is a quota or a fault mark. */
export function readMark(value: string | undefined): { untilMs: number; issue: "quota" | "fault" } | null {
  if (!value) return null;
  const fault = value.startsWith(FAULT_PREFIX);
  const untilMs = Date.parse(fault ? value.slice(FAULT_PREFIX.length) : value);
  return Number.isNaN(untilMs) ? null : { untilMs, issue: fault ? "fault" : "quota" };
}

export function platformSendAccounts(input: {
  primary: { apiKeys: readonly string[]; fromEmail: string };
  fallbacks: ReadonlyArray<{ apiKeys: readonly string[]; fromEmail: string }>;
  marks: Record<string, string>;
  nowMs: number;
}): PlatformSendAccount[] {
  const chain = [input.primary, ...input.fallbacks];
  const accounts = chain.map((account) => {
    const mark = readMark(input.marks[fingerprintResendKey(account.apiKeys[0] ?? "")]);
    const live = mark !== null && mark.untilMs > input.nowMs ? mark : null;
    return {
      fromEmail: account.fromEmail,
      exhaustedUntil: live ? new Date(live.untilMs).toISOString() : null,
      issue: live ? live.issue : null,
      inUse: false,
    };
  });
  const firstLive = accounts.findIndex((account) => account.exhaustedUntil === null);
  accounts[firstLive === -1 ? 0 : firstLive]!.inUse = true;
  return accounts;
}
