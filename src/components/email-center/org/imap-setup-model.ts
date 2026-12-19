/**
 * Pure rules for the custom IMAP mailbox setup dialog. No I/O, no React.
 * Functions return copy keys or structured states; the component calls t().
 */

import type { ImapPresetId } from "@/lib/email-center/imap-presets";

/** Which screen the setup opens on. "choose" only for a new mailbox when SMTP login exists. */
export type ImapSetupMode = "choose" | "reuse" | "manual";

export function initialImapSetupMode(input: { isNew: boolean; smtpLoginAvailable: boolean }): ImapSetupMode {
  return input.isNew && input.smtpLoginAvailable ? "choose" : "manual";
}

/** Server limit text. The server sends "Up to 10 mailboxes can be connected."; the other form is kept for older builds. */
const IMAP_LIMIT_SERVER_PATTERN = /up to \d+ mailboxes can be connected|maximum of \d+ custom imap mailboxes reached/i;

/** True when a server message reports the custom IMAP mailbox limit. */
export function isImapLimitServerMessage(message: string | null | undefined): boolean {
  return Boolean(message && IMAP_LIMIT_SERVER_PATTERN.test(message));
}

/** True when the company already has the maximum number of custom mailboxes (new mailboxes only). */
export function isAtImapMailboxLimit(input: { isNew: boolean; mailboxCount: number; max: number }): boolean {
  return input.isNew && input.mailboxCount >= input.max;
}

export type ImapDraftInput = {
  mode: ImapSetupMode;
  host: string;
  port: string;
  username: string;
  passwordMode: "stored" | "replace" | "removed";
  password: string;
};

/** Client checks before save. Returns a copy key, or null when the draft can be saved. */
export function validateImapDraft(input: ImapDraftInput): string | null {
  if (!input.host.trim()) return "emailOrg.common.required";
  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "emailOrg.common.error";
  if (input.mode === "reuse") return null;
  if (!input.username.trim()) return "emailOrg.common.required";
  if (input.passwordMode !== "stored" && !input.password) return "emailOrg.common.secretNotBlank";
  return null;
}

/** Shape of one verify result the dialog renders (the action result, reduced to what the UI needs). */
export type ImapVerifyInput = {
  status: string;
  message?: string;
  waitingFor?: string;
};

export type ImapVerifyView =
  | { kind: "verified" }
  | { kind: "challenge"; instruction: string }
  | { kind: "waiting"; message: string }
  | { kind: "failed"; message: string };


/** Maps a verify result to what the dialog shows. An IMAP-only check waits on a manual email (imap_challenge). */
export function imapVerifyView(result: ImapVerifyInput): ImapVerifyView {
  const message = result.message ?? "";
  if (result.status === "verified") return { kind: "verified" };
  if (result.status === "waiting" && result.waitingFor === "imap_challenge") {
    return { kind: "challenge", instruction: message };
  }
  if (result.status === "waiting") return { kind: "waiting", message };
  return { kind: "failed", message };
}

/** Copy for each IMAP preset: label plus the help line that matches the form (port 993, TLS on). */
export const IMAP_PRESET_COPY_KEYS: Record<ImapPresetId, { label: string; hint: string }> = {
  hostinger: { label: "emailOrg.imapPreset.hostinger.label", hint: "emailOrg.imapPreset.hostinger.hint" },
  godaddy: { label: "emailOrg.imapPreset.godaddy.label", hint: "emailOrg.imapPreset.godaddy.hint" },
  outlook: { label: "emailOrg.imapPreset.outlook.label", hint: "emailOrg.imapPreset.outlook.hint" },
  gmail: { label: "emailOrg.imapPreset.gmail.label", hint: "emailOrg.imapPreset.gmail.hint" },
  custom: { label: "emailOrg.imapPreset.custom.label", hint: "emailOrg.imapPreset.custom.hint" },
};
