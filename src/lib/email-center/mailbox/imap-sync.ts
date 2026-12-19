/**
 * IMAP and Gmail (XOAUTH2) mailbox sync. Resumable by UID cursor.
 *
 * Flow: connect, select INBOX, reconcile UIDVALIDITY, resolve the cursor (a
 * lookback SEARCH on the first run), then fetch UID batches in order. Each
 * message goes through processInboundMessage. The cursor only moves past a
 * message after it is processed, and checkpoints are saved after every batch.
 *
 * The caller holds the sync lock (see withSyncLock) and persists checkpoints
 * through deps.saveCheckpoint. The engine itself never writes the cursor.
 */

import { ImapFlow } from "imapflow";
import type { EmailFailureCode } from "@/lib/email-center/contracts";
import {
  processInboundMessage,
  type InboundOutcome,
  type InboundProcessDeps,
  type InboundProvider,
} from "@/lib/email-center/inbound/process-message";
import {
  MAILBOX_SYNC_BATCH_SIZE,
  MAILBOX_SYNC_MAX_DURATION_MS,
  MAILBOX_SYNC_MAX_EXAMINED,
  planSyncRun,
} from "./budget";
import {
  cursorBaseFromLookbackUids,
  nextUidRange,
  reconcileUidValidity,
  resolveLookbackMinutes,
  sinceForLookback,
  type MailboxCursorState,
} from "./cursor";

/** IMAP username and password (custom IMAP, or Gmail with an app password). */
export type ImapPasswordCredentials = {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
};

/** Gmail OAuth access token, used with IMAP XOAUTH2. Host is imap.gmail.com:993. */
export type GmailXoauthCredentials = {
  accountEmail: string;
  accessToken: string;
};

export type MailboxCredentials = ImapPasswordCredentials | GmailXoauthCredentials;

export type ImapClientConfig = {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass?: string; accessToken?: string };
  logger: false;
};

/** The subset of ImapFlow this engine uses. Tests inject a fake. */
export interface ImapClientLike {
  connect(): Promise<void>;
  getMailboxLock(path: string): Promise<{ release(): void }>;
  readonly mailbox: false | { uidValidity?: number | bigint; uidNext?: number } | undefined;
  search(
    query: { since: Date },
    options: { uid: true },
  ): Promise<readonly number[] | false | undefined>;
  fetch(
    range: string,
    query: { uid: true; source: true; envelope?: true },
    options: { uid: true },
  ): AsyncIterable<{ uid: number; source?: Buffer | undefined }>;
  logout(): Promise<void>;
}

export type ImapSyncStats = {
  examined: number;
  imported: number;
  skipped: number;
  duplicates: number;
  merged: number;
};

export type ImapSyncStatus = "running" | "partial" | "complete" | "error";

/** Written after each batch and once at the end. Stats are for this run only. */
export type ImapSyncCheckpoint = {
  connectionKey: string;
  status: ImapSyncStatus;
  uidValidity: number | null;
  lastUidProcessed: number | null;
  hasMore: boolean;
  stats: ImapSyncStats;
};

export type SyncImapMailboxDeps = InboundProcessDeps & {
  /** Persists the cursor. Required: the engine does not own storage. */
  saveCheckpoint: (checkpoint: ImapSyncCheckpoint) => Promise<void>;
  /** Client factory. Defaults to ImapFlow. */
  createClient?: (config: ImapClientConfig) => ImapClientLike;
  /** Mailbox path. Defaults to INBOX. */
  mailboxPath?: string;
};

export type SyncImapMailboxArgs = {
  tenantId: string;
  connectionKey: string;
  credentials: MailboxCredentials;
  /** Stored cursor state. Pass { uidValidity: null, lastUidProcessed: null } on first sync. */
  syncState: MailboxCursorState;
  /** Window for the first run, in minutes. Non-positive values use the default. */
  lookbackMinutes: number;
  /** Sync keywords. Empty means import everything. */
  keywords: readonly string[];
  /** Ledger provider. Defaults to 'imap' for both password and XOAUTH2 sync (dedupe key stays stable). */
  provider?: InboundProvider;
  deps: SyncImapMailboxDeps;
};

export type SyncImapMailboxResult = {
  status: "complete" | "partial" | "error";
  stats: ImapSyncStats;
  /** Highest UID processed. null when nothing was processed and there is no cursor. */
  nextCursor: number | null;
  uidValidity: number | null;
  error?: { code: EmailFailureCode };
};

export function emptyImapSyncStats(): ImapSyncStats {
  return { examined: 0, imported: 0, skipped: 0, duplicates: 0, merged: 0 };
}

export function isXoauthCredentials(
  credentials: MailboxCredentials,
): credentials is GmailXoauthCredentials {
  return "accessToken" in credentials;
}

/** Client options for ImapFlow. XOAUTH2 uses the Gmail host; password uses the configured host. */
export function buildImapClientConfig(credentials: MailboxCredentials): ImapClientConfig {
  if (isXoauthCredentials(credentials)) {
    return {
      host: "imap.gmail.com",
      port: 993,
      secure: true,
      auth: { user: credentials.accountEmail, accessToken: credentials.accessToken },
      logger: false,
    };
  }
  return {
    host: credentials.host,
    port: credentials.port,
    secure: credentials.secure,
    auth: { user: credentials.username, pass: credentials.password },
    logger: false,
  };
}

/** Default client factory. */
export function createImapFlowClient(config: ImapClientConfig): ImapClientLike {
  return new ImapFlow(
    config as unknown as ConstructorParameters<typeof ImapFlow>[0],
  ) as unknown as ImapClientLike;
}

/**
 * Map a connect, auth or fetch failure to a user-facing code.
 * Auth failures: AUTH_EXPIRED for XOAUTH2 (token expired or revoked), IMAP_AUTH_FAILED for passwords.
 */
export function mapImapSyncError(err: unknown, oauth: boolean): EmailFailureCode {
  const e = err as { authenticationFailed?: unknown; message?: unknown } | null;
  const message = (typeof e?.message === "string" ? e.message : String(err)).toLowerCase();
  const authFailed =
    e?.authenticationFailed === true ||
    /auth|login|invalid credentials|invalid_grant|token expired|invalid token/.test(message);
  if (!authFailed) return "EMAIL_TRANSPORT_FAILED";
  return oauth ? "AUTH_EXPIRED" : "IMAP_AUTH_FAILED";
}

/** Narrows a stored mailbox record to IMAP password credentials. Null when a field is missing or invalid. */
export function parseImapPasswordCredentials(raw: Record<string, unknown> | null): ImapPasswordCredentials | null {
  if (!raw) return null;
  const host = typeof raw.host === "string" ? raw.host.trim() : "";
  const port = Number(raw.port);
  const username = typeof raw.username === "string" ? raw.username.trim() : "";
  const password = typeof raw.password === "string" ? raw.password : "";
  if (!host || !username || !password || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  const secure = typeof raw.secure === "boolean" ? raw.secure : port === 993;
  return { host, port, secure, username, password };
}

function hasUsableCredentials(credentials: MailboxCredentials): boolean {
  if (isXoauthCredentials(credentials)) {
    return Boolean(credentials.accountEmail.trim() && credentials.accessToken.trim());
  }
  return Boolean(credentials.host.trim() && credentials.username.trim() && credentials.password);
}

/**
 * Sync one mailbox. Never throws: failures return status 'error' with a code.
 * Budgets (examined, mutations, time) return status 'partial' with the cursor
 * on the last processed UID, so the next run resumes there.
 */
export async function syncImapMailbox(args: SyncImapMailboxArgs): Promise<SyncImapMailboxResult> {
  const { tenantId, connectionKey, credentials, deps } = args;
  const clock = deps.now ?? Date.now;
  const startedAt = clock();
  const oauth = isXoauthCredentials(credentials);
  const provider: InboundProvider = args.provider ?? "imap";
  const mailboxAddress = oauth ? credentials.accountEmail : credentials.username;
  const mailboxPath = deps.mailboxPath ?? "INBOX";
  const lookbackMinutes = resolveLookbackMinutes(args.lookbackMinutes);
  const stats = emptyImapSyncStats();

  const state: MailboxCursorState = {
    uidValidity: args.syncState.uidValidity ?? null,
    lastUidProcessed: args.syncState.lastUidProcessed ?? null,
  };
  let lastSaved = JSON.stringify(state);
  let hasMore = false;
  let fatal: EmailFailureCode | null = null;

  const checkpoint = async (status: ImapSyncStatus): Promise<void> => {
    const current = JSON.stringify(state);
    if (status === "running" && current === lastSaved) return;
    await deps.saveCheckpoint({
      connectionKey,
      status,
      uidValidity: state.uidValidity,
      lastUidProcessed: state.lastUidProcessed,
      hasMore,
      stats: { ...stats },
    });
    lastSaved = current;
  };

  if (!hasUsableCredentials(credentials)) {
    return {
      status: "error",
      stats,
      nextCursor: state.lastUidProcessed,
      uidValidity: state.uidValidity,
      error: { code: "IMAP_AUTH_FAILED" },
    };
  }

  const client = (deps.createClient ?? createImapFlowClient)(buildImapClientConfig(credentials));
  let lock: { release(): void } | null = null;

  try {
    await client.connect();
    lock = await client.getMailboxLock(mailboxPath);

    const mailbox = client.mailbox;
    if (!mailbox || mailbox.uidValidity == null) {
      throw new Error("Mailbox did not report UIDVALIDITY.");
    }
    const serverUidValidity = Number(mailbox.uidValidity);
    const serverHighestUid = Math.max(0, Number(mailbox.uidNext ?? 1) - 1);

    const reconciled = reconcileUidValidity({
      storedUidValidity: state.uidValidity,
      lastUidProcessed: state.lastUidProcessed,
      serverUidValidity,
    });
    state.uidValidity = reconciled.uidValidity;
    state.lastUidProcessed = reconciled.lastUidProcessed;

    // First run, or UIDVALIDITY changed: start from the lookback window.
    let cursor: number;
    if (state.lastUidProcessed == null || reconciled.resetCursor) {
      const found = await client.search(
        { since: sinceForLookback(new Date(clock()), lookbackMinutes) },
        { uid: true },
      );
      const uids = Array.isArray(found) ? [...found] : [];
      cursor = cursorBaseFromLookbackUids(uids) ?? serverHighestUid;
    } else {
      cursor = state.lastUidProcessed;
    }
    state.lastUidProcessed = cursor;

    let mutations = 0;
    let budgetStop = false;

    batches: while (true) {
      const range = nextUidRange({
        lastUidProcessed: cursor,
        uidValidity: state.uidValidity,
        serverUidValidity,
        serverHighestUid,
        batchSize: MAILBOX_SYNC_BATCH_SIZE,
      });
      if (range.to < range.from) break;

      const atBatchStart = planSyncRun({
        state: { lastUidProcessed: cursor, serverHighestUid },
        now: clock(),
        examinedSoFar: stats.examined,
        mutationsSoFar: mutations,
        startedAt,
      });
      if (!atBatchStart.continue && atBatchStart.reason !== "complete") {
        budgetStop = true;
        break;
      }

      for await (const msg of client.fetch(
        `${range.from}:${range.to}`,
        { uid: true, source: true, envelope: true },
        { uid: true },
      )) {
        if (msg.uid <= cursor) continue;

        const outcome: InboundOutcome = msg.source
          ? await processInboundMessage({
              tenantId,
              connectionKey,
              provider,
              source: { raw: msg.source },
              keywords: args.keywords,
              fallbackExternalId: `imap-uid-${msg.uid}`,
              mailboxAddress,
              deps,
            })
          : { outcome: "skipped", reason: "missing_source" };

        stats.examined += 1;
        if (outcome.outcome === "imported") {
          stats.imported += 1;
          mutations += 1;
        } else if (outcome.outcome === "merged") {
          stats.merged += 1;
          mutations += 1;
        } else if (outcome.outcome === "duplicate") {
          stats.duplicates += 1;
        } else if (outcome.outcome === "error" && outcome.retryable) {
          // Stop before this UID so it is retried next run.
          fatal = "EMAIL_TRANSPORT_FAILED";
          break batches;
        } else {
          // skipped, skipped_keyword, challenge, and non-retryable errors.
          stats.skipped += 1;
        }

        cursor = msg.uid;
        state.lastUidProcessed = cursor;

        const plan = planSyncRun({
          state: { lastUidProcessed: cursor, serverHighestUid },
          now: clock(),
          examinedSoFar: stats.examined,
          mutationsSoFar: mutations,
          startedAt,
        });
        if (!plan.continue && plan.reason !== "complete") {
          budgetStop = true;
          break batches;
        }
      }

      // Whole range consumed: UIDs in it with no message are done too.
      cursor = range.to;
      state.lastUidProcessed = cursor;
      await checkpoint("running");
    }

    if (budgetStop) hasMore = true;
  } catch (err) {
    fatal = mapImapSyncError(err, oauth);
  } finally {
    try {
      lock?.release();
    } catch {
      // Logout below ends the session and releases the lock.
    }
    try {
      await client.logout();
    } catch {
      // Ignore cleanup errors: the sync result is already decided.
    }
  }

  let status: ImapSyncStatus = fatal ? "error" : hasMore ? "partial" : "complete";
  try {
    await checkpoint(status);
  } catch {
    fatal = fatal ?? "EMAIL_TRANSPORT_FAILED";
    status = "error";
  }

  return {
    status: fatal ? "error" : status,
    stats,
    nextCursor: state.lastUidProcessed,
    uidValidity: state.uidValidity,
    ...(fatal ? { error: { code: fatal } } : {}),
  };
}

export type SyncImapWindowArgs = {
  tenantId: string;
  connectionKey: string;
  credentials: MailboxCredentials;
  /** Window to check, in minutes. Non-positive values use the default. */
  lookbackMinutes: number;
  /** Sync keywords. Empty means import everything. */
  keywords: readonly string[];
  /** Ledger provider. Defaults to 'imap', the same as the scheduled sync, so dedupe is shared. */
  provider?: InboundProvider;
  deps: SyncImapMailboxDeps;
};

export type SyncImapWindowResult = {
  status: "complete" | "partial" | "error";
  stats: ImapSyncStats;
  /** Messages in the window beyond the per-request cap. They were not checked this time. */
  unchecked: number;
  error?: { code: EmailFailureCode };
};

/**
 * Manual "Sync now" for one mailbox. Checks every message in the lookback window, newest
 * first, up to MAILBOX_SYNC_MAX_EXAMINED. It never reads or writes the stored cursor, so the
 * scheduled tick keeps its own position. Dedupe on the provider message id makes repeats safe.
 */
export async function syncImapWindow(args: SyncImapWindowArgs): Promise<SyncImapWindowResult> {
  const { tenantId, connectionKey, credentials, deps } = args;
  const clock = deps.now ?? Date.now;
  const startedAt = clock();
  const oauth = isXoauthCredentials(credentials);
  const provider: InboundProvider = args.provider ?? "imap";
  const mailboxAddress = oauth ? credentials.accountEmail : credentials.username;
  const mailboxPath = deps.mailboxPath ?? "INBOX";
  const lookbackMinutes = resolveLookbackMinutes(args.lookbackMinutes);
  const stats = emptyImapSyncStats();
  let unchecked = 0;
  let fatal: EmailFailureCode | null = null;

  if (!hasUsableCredentials(credentials)) {
    return { status: "error", stats, unchecked, error: { code: "IMAP_AUTH_FAILED" } };
  }

  const client = (deps.createClient ?? createImapFlowClient)(buildImapClientConfig(credentials));
  let lock: { release(): void } | null = null;

  try {
    await client.connect();
    lock = await client.getMailboxLock(mailboxPath);

    const found = await client.search(
      { since: sinceForLookback(new Date(clock()), lookbackMinutes) },
      { uid: true },
    );
    const all = Array.isArray(found) ? [...found].sort((a, b) => b - a) : [];
    const capped = all.slice(0, MAILBOX_SYNC_MAX_EXAMINED);
    unchecked = all.length - capped.length;
    // Newest set chosen above; process it oldest first so the order matches the scheduled sync.
    const uids = [...capped].sort((a, b) => a - b);

    for (let offset = 0; offset < uids.length; offset += MAILBOX_SYNC_BATCH_SIZE) {
      if (clock() - startedAt >= MAILBOX_SYNC_MAX_DURATION_MS) {
        unchecked += uids.length - offset;
        break;
      }
      const chunk = uids.slice(offset, offset + MAILBOX_SYNC_BATCH_SIZE);
      for await (const msg of client.fetch(chunk.join(","), { uid: true, source: true, envelope: true }, { uid: true })) {
        const outcome: InboundOutcome = msg.source
          ? await processInboundMessage({
              tenantId,
              connectionKey,
              provider,
              source: { raw: msg.source },
              keywords: args.keywords,
              fallbackExternalId: `imap-uid-${msg.uid}`,
              mailboxAddress,
              deps,
            })
          : { outcome: "skipped", reason: "missing_source" };

        stats.examined += 1;
        if (outcome.outcome === "imported") stats.imported += 1;
        else if (outcome.outcome === "merged") stats.merged += 1;
        else if (outcome.outcome === "duplicate") stats.duplicates += 1;
        else if (outcome.outcome === "error" && outcome.retryable) {
          fatal = "EMAIL_TRANSPORT_FAILED";
          break;
        } else stats.skipped += 1;
      }
      if (fatal) break;
    }
  } catch (err) {
    fatal = mapImapSyncError(err, oauth);
  } finally {
    try {
      lock?.release();
    } catch {
      // Logout below ends the session and releases the lock.
    }
    try {
      await client.logout();
    } catch {
      // The sync result is already decided.
    }
  }

  const status: SyncImapWindowResult["status"] = fatal ? "error" : unchecked > 0 ? "partial" : "complete";
  return { status, stats, unchecked, ...(fatal ? { error: { code: fatal } } : {}) };
}
