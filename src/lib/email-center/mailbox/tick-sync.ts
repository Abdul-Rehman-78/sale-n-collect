import "server-only";

import { getGmailAccess } from "@/lib/email-center/oauth/access";
import { isImapMailboxKey } from "@/lib/email-center/diagnostics/stages";
import type { ConnectionStateRow } from "@/lib/email-center/contracts";
import { createInboundProcessDeps } from "@/lib/email-center/webhooks/inbound-deps";
import { createEmailCenterStores } from "@/lib/email-center/store";
import { listMailboxRouteStates } from "@/lib/email-center/store/connection-state-store";
import { createMailboxCheckpointStore, type MailboxCheckpointStore } from "@/lib/email-center/store/mailbox-sync-store";
import { readMailboxCredentials } from "@/lib/email-center/store/imap-store";
import { withSyncLock } from "./lock";
import {
  parseImapPasswordCredentials,
  syncImapMailbox,
  syncImapWindow,
  type MailboxCredentials,
  type SyncImapMailboxResult,
} from "./imap-sync";
import { MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES } from "./budget";

/**
 * Scheduled mailbox sync for the email tick. Runs the IMAP and Gmail mailbox routes that
 * are verifying (a live run waiting for its inbound challenge) or ready and active.
 *
 * Bounded per tick: at most MAILBOX_TICK_MAX_MAILBOXES mailboxes are started, and no new
 * mailbox starts once MAILBOX_TICK_MAX_MS has passed. One mailbox failing never stops the rest.
 */

/** Mailboxes started in one tick. */
export const MAILBOX_TICK_MAX_MAILBOXES = 10;
/** No new mailbox starts after this much time in one tick (one sync itself has a 45 second budget). */
export const MAILBOX_TICK_MAX_MS = 60_000;

export type MailboxSyncTickCounts = {
  candidates: number;
  synced: number;
  skipped: number;
  failed: number;
  /** Candidates left for the next tick because the tick budget was used up. */
  deferred: number;
};

/** synced: the run finished (complete or partial). skipped: no credentials, or the lock was busy. failed: the engine reported an error. */
export type MailboxSyncOutcome = "synced" | "skipped" | "failed";

export type MailboxTickDeps = {
  listRoutes(): Promise<ConnectionStateRow[]>;
  /** Syncs one route. Throws on an unexpected failure. */
  syncRoute(route: { tenantId: string; connectionKey: string }): Promise<MailboxSyncOutcome>;
  now(): number;
  maxMailboxes: number;
  maxMs: number;
};

function isMailboxKey(connectionKey: string): boolean {
  return connectionKey === "gmail_mailbox" || isImapMailboxKey(connectionKey);
}

/** A route is synced while its challenge run is live, or once it is ready and active. */
export function isMailboxSyncCandidate(row: ConnectionStateRow): boolean {
  if (!isMailboxKey(row.connectionKey)) return false;
  if (row.health === "verifying") return row.currentDiagnosticToken !== null;
  if (row.health === "ready") return row.active;
  return false;
}

/** Runs the sync for each candidate in order, within the tick's count and time bounds. */
export async function runMailboxSyncTick(deps: MailboxTickDeps): Promise<MailboxSyncTickCounts> {
  const candidates = (await deps.listRoutes()).filter(isMailboxSyncCandidate);
  const counts: MailboxSyncTickCounts = { candidates: candidates.length, synced: 0, skipped: 0, failed: 0, deferred: 0 };
  const startedMs = deps.now();

  for (let index = 0; index < candidates.length; index += 1) {
    const elapsed = deps.now() - startedMs;
    if (index >= deps.maxMailboxes || elapsed >= deps.maxMs) {
      counts.deferred = candidates.length - index;
      break;
    }
    const route = candidates[index];
    if (!route) continue;
    try {
      const outcome = await deps.syncRoute({ tenantId: route.tenantId, connectionKey: route.connectionKey });
      if (outcome === "synced") counts.synced += 1;
      else if (outcome === "failed") counts.failed += 1;
      else counts.skipped += 1;
    } catch (err) {
      counts.failed += 1;
      // Only the error name is logged: messages can carry provider text.
      console.error(`[email-tick] mailbox sync failed (${route.connectionKey}): ${err instanceof Error ? err.name : "error"}`);
    }
  }
  return counts;
}

/** Credentials for one mailbox route, or null when the route cannot be synced right now. */
async function credentialsFor(tenantId: string, connectionKey: string): Promise<MailboxCredentials | null> {
  if (connectionKey === "gmail_mailbox") {
    const access = await getGmailAccess(tenantId, connectionKey);
    if (!access?.accessToken || !access.accountEmail) return null;
    // A grant without the full mail scope cannot read the mailbox over IMAP.
    if (!access.scopes?.some((scope) => scope.includes("mail.google.com"))) return null;
    return { accountEmail: access.accountEmail, accessToken: access.accessToken };
  }
  const instanceId = connectionKey.slice("imap_mailbox:".length);
  return parseImapPasswordCredentials(await readMailboxCredentials(tenantId, instanceId));
}

/** Production sync for one route: lock, cursor, sync engine, checkpoint. Never throws for sync errors. */
export async function syncMailboxRoute(
  route: { tenantId: string; connectionKey: string },
  checkpoints: MailboxCheckpointStore = createMailboxCheckpointStore(),
): Promise<MailboxSyncOutcome> {
  const { tenantId, connectionKey } = route;
  const credentials = await credentialsFor(tenantId, connectionKey);
  if (!credentials) return "skipped";

  const stores = createEmailCenterStores();
  const settings = await stores.settings.getCompanySettings(tenantId);
  const cursor = await checkpoints.readCursor(tenantId, connectionKey);

  const locked = await withSyncLock(stores.mailboxSync, tenantId, connectionKey, async (): Promise<SyncImapMailboxResult> => {
    const result = await syncImapMailbox({
      tenantId,
      connectionKey,
      credentials,
      syncState: cursor,
      lookbackMinutes: settings?.syncLookbackMinutes ?? MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES,
      keywords: settings?.syncKeywords ?? [],
      deps: {
        ...createInboundProcessDeps(),
        saveCheckpoint: (checkpoint) => checkpoints.saveCheckpoint(tenantId, checkpoint),
      },
    });
    if (result.status === "error" && result.error) {
      await checkpoints.recordSyncError(tenantId, connectionKey, result.error.code);
    }
    return result;
  });
  if (locked.status === "busy") return "skipped";
  return locked.value.status === "error" ? "failed" : "synced";
}

export type SyncNowSummary = {
  /** Live mailboxes (ready and switched on) for the tenant. */
  routes: number;
  /** Mailboxes not started because the time bound was reached. */
  deferred: number;
  /** Mailboxes whose sync lock was held by a scheduled run. */
  busy: number;
  /** Mailboxes that failed (no credentials, or the engine reported an error). */
  failed: number;
  imported: number;
  duplicates: number;
  skipped: number;
  /** Messages in the window beyond the per-request cap. */
  unchecked: number;
};

/**
 * Manual "Sync now" for one tenant. Runs every live mailbox one at a time over the lookback
 * window, within MAILBOX_TICK_MAX_MS. Each mailbox holds the same lock as the scheduled tick,
 * so the two never overlap. The stored cursor is not touched.
 */
export async function syncTenantMailboxesNow(tenantId: string): Promise<SyncNowSummary> {
  const stores = createEmailCenterStores();
  const live = (await stores.connections.listConnectionStates(tenantId)).filter(
    (row) => isMailboxKey(row.connectionKey) && row.health === "ready" && row.active,
  );
  const settings = await stores.settings.getCompanySettings(tenantId);
  const summary: SyncNowSummary = {
    routes: live.length,
    deferred: 0,
    busy: 0,
    failed: 0,
    imported: 0,
    duplicates: 0,
    skipped: 0,
    unchecked: 0,
  };
  const startedMs = Date.now();

  for (let index = 0; index < live.length; index += 1) {
    const row = live[index];
    if (!row) continue;
    if (Date.now() - startedMs >= MAILBOX_TICK_MAX_MS) {
      summary.deferred = live.length - index;
      break;
    }
    const credentials = await credentialsFor(tenantId, row.connectionKey);
    if (!credentials) {
      summary.failed += 1;
      continue;
    }
    const locked = await withSyncLock(stores.mailboxSync, tenantId, row.connectionKey, async () => {
      const result = await syncImapWindow({
        tenantId,
        connectionKey: row.connectionKey,
        credentials,
        lookbackMinutes: settings?.syncLookbackMinutes ?? MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES,
        keywords: settings?.syncKeywords ?? [],
        deps: {
          ...createInboundProcessDeps(),
          saveCheckpoint: async () => {
            // Window sync keeps no cursor; the scheduled sync owns checkpoints.
          },
        },
      });
      if (result.status === "error" && result.error) {
        await createMailboxCheckpointStore().recordSyncError(tenantId, row.connectionKey, result.error.code);
      }
      return result;
    });
    if (locked.status === "busy") {
      summary.busy += 1;
      continue;
    }
    const result = locked.value;
    summary.imported += result.stats.imported + result.stats.merged;
    summary.duplicates += result.stats.duplicates;
    summary.skipped += result.stats.skipped;
    summary.unchecked += result.unchecked;
    if (result.status === "error") summary.failed += 1;
  }
  return summary;
}

/** Scheduled entry point used by the email tick. */
export function runDueMailboxSyncs(): Promise<MailboxSyncTickCounts> {
  return runMailboxSyncTick({
    listRoutes: () => listMailboxRouteStates(),
    syncRoute: (route) => syncMailboxRoute(route),
    now: () => Date.now(),
    maxMailboxes: MAILBOX_TICK_MAX_MAILBOXES,
    maxMs: MAILBOX_TICK_MAX_MS,
  });
}
