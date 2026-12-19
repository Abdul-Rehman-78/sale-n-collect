/**
 * The "Sending order" editor for the platform Resend route: which rows exist, what each one shows, and how
 * an add, edit, remove or move becomes the list of accounts the server saves. PURE.
 */

import { MAX_PLATFORM_FALLBACKS } from "@/lib/email-center/contracts";
import type { ResendFallbackSlotInput, SecretChange } from "./secret-changes";
import type { PlatformRouteCard } from "./view-types";

export type StoredFallback = PlatformRouteCard["fallbacks"][number];
export type SendAccountView = PlatformRouteCard["sendAccounts"][number];

/** What the add and edit dialog holds. An empty key means "keep the saved key". */
export type FallbackDraft = {
  fromEmail: string;
  fromName: string;
  keyText: string;
  webhook: SecretChange;
};

const KEEP: SecretChange = { action: "keep" };

export function emptyDraft(): FallbackDraft {
  return { fromEmail: "", fromName: "", keyText: "", webhook: KEEP };
}

export function draftFromStored(account: StoredFallback): FallbackDraft {
  return { fromEmail: account.fromEmail, fromName: account.fromName, keyText: "", webhook: KEEP };
}

/** Every saved account, unchanged. The server keeps each one's key and webhook secret on Keep. */
export function storedSlots(stored: readonly StoredFallback[]): ResendFallbackSlotInput[] {
  return stored.map((account, index) => ({
    source: index,
    fromEmail: account.fromEmail,
    fromName: account.fromName,
    apiKey: KEEP,
    sendWebhookSecret: KEEP,
  }));
}

function draftSlot(draft: FallbackDraft, source: number | null): ResendFallbackSlotInput {
  return {
    source,
    fromEmail: draft.fromEmail.trim(),
    fromName: draft.fromName,
    apiKey: draft.keyText.trim() ? { action: "replace", value: draft.keyText.trim() } : KEEP,
    sendWebhookSecret: draft.webhook,
  };
}

export function slotsWithAdded(stored: readonly StoredFallback[], draft: FallbackDraft): ResendFallbackSlotInput[] {
  return [...storedSlots(stored), draftSlot(draft, null)];
}

export function slotsWithEdited(
  stored: readonly StoredFallback[],
  index: number,
  draft: FallbackDraft,
): ResendFallbackSlotInput[] {
  return storedSlots(stored).map((slot, i) => (i === index ? draftSlot(draft, index) : slot));
}

export function slotsWithout(stored: readonly StoredFallback[], index: number): ResendFallbackSlotInput[] {
  return storedSlots(stored).filter((_, i) => i !== index);
}

/** The list with one account moved a place up (-1) or down (1). Null when it cannot move that way. */
export function slotsMoved(
  stored: readonly StoredFallback[],
  index: number,
  direction: -1 | 1,
): ResendFallbackSlotInput[] | null {
  const target = index + direction;
  if (index < 0 || index >= stored.length || target < 0 || target >= stored.length) return null;
  const slots = storedSlots(stored);
  [slots[index], slots[target]] = [slots[target]!, slots[index]!];
  return slots;
}

export type FieldErrors = {
  fromEmail?: true;
  fromName?: true;
  apiKey?: true;
  duplicateKey?: true;
  sendWebhookSecret?: true;
};

/** The server's field names ("fallback_2_fromEmail") for one account, as flags for its form. */
export function fieldErrorsFor(fields: readonly string[] | undefined, index: number): FieldErrors {
  const out: FieldErrors = {};
  for (const field of fields ?? []) {
    const match = /^fallback_(\d+)_(\w+)$/.exec(field);
    if (!match || Number(match[1]) !== index) continue;
    if (match[2] === "fromEmail") out.fromEmail = true;
    else if (match[2] === "fromName") out.fromName = true;
    else if (match[2] === "apiKey") out.apiKey = true;
    else if (match[2] === "duplicateKey") out.duplicateKey = true;
    else if (match[2] === "sendWebhookSecret") out.sendWebhookSecret = true;
  }
  return out;
}

export type CheckState = "wait" | "run" | "ok" | "bad";
export type Checklist = { key: CheckState; domain: CheckState; save: CheckState };

/**
 * The checks the dialog lists while an account is added or changed. The server runs them in order and
 * answers once, so while it works the first is shown running and the rest waiting.
 */
export function checklistFor(
  phase: "idle" | "running" | "done" | "failed",
  failedStep?: "key" | "domain",
): Checklist | null {
  if (phase === "idle") return null;
  if (phase === "running") return { key: "run", domain: "wait", save: "wait" };
  if (phase === "done") return { key: "ok", domain: "ok", save: "ok" };
  if (failedStep === "key") return { key: "bad", domain: "wait", save: "wait" };
  if (failedStep === "domain") return { key: "ok", domain: "bad", save: "wait" };
  return null;
}

export type AccountTone = "use" | "standby" | "quota";

export function accountTone(account: SendAccountView | undefined): AccountTone {
  if (account?.exhaustedUntil) return "quota";
  return account?.inUse ? "use" : "standby";
}

/** Whole hours and minutes until an ISO time, never negative. */
export function timeUntil(untilIso: string, nowMs: number): { hours: number; minutes: number } {
  const totalMinutes = Math.max(0, Math.ceil((Date.parse(untilIso) - nowMs) / 60_000));
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/** "2026-11-08T00:00:00.000Z" as "00:00 UTC". */
export function utcClock(iso: string): string {
  return `${iso.slice(11, 16)} UTC`;
}

/** The first empty slot may be added to; later ones wait for it. Slot numbers are 1-based backups. */
export function slotState(backupNumber: number, savedCount: number): "filled" | "addable" | "locked" {
  if (backupNumber <= savedCount) return "filled";
  return backupNumber === savedCount + 1 ? "addable" : "locked";
}

export const BACKUP_SLOTS = MAX_PLATFORM_FALLBACKS;
