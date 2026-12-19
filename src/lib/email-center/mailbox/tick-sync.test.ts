import { describe, expect, it, vi } from "vitest";
import type { ConnectionStateRow } from "@/lib/email-center/contracts";
import { stateRow, T0 } from "@/lib/email-center/diagnostics/test-fakes";
import {
  isMailboxSyncCandidate,
  MAILBOX_TICK_MAX_MAILBOXES,
  MAILBOX_TICK_MAX_MS,
  runMailboxSyncTick,
  type MailboxTickDeps,
} from "./tick-sync";

function route(
  connectionKey: string,
  partial: Partial<ConnectionStateRow> = {},
  tenantId = "tenant-a",
): ConnectionStateRow {
  return stateRow({ tenantId, connectionKey, capabilities: ["mailbox_read"], ...partial });
}

function tickDeps(overrides: Partial<MailboxTickDeps> & Pick<MailboxTickDeps, "listRoutes">): MailboxTickDeps {
  return {
    syncRoute: vi.fn(async () => "synced" as const),
    now: () => T0,
    maxMailboxes: MAILBOX_TICK_MAX_MAILBOXES,
    maxMs: MAILBOX_TICK_MAX_MS,
    ...overrides,
  };
}

describe("isMailboxSyncCandidate", () => {
  it("syncs a mailbox whose challenge run is live, even before it is ready", () => {
    expect(isMailboxSyncCandidate(route("imap_mailbox:box1", { health: "verifying", currentDiagnosticToken: "tok-1" }))).toBe(true);
    expect(isMailboxSyncCandidate(route("gmail_mailbox", { health: "verifying", currentDiagnosticToken: "tok-2" }))).toBe(true);
  });

  it("syncs a ready mailbox only while it is active", () => {
    expect(isMailboxSyncCandidate(route("imap_mailbox:box1", { health: "ready", active: true }))).toBe(true);
    expect(isMailboxSyncCandidate(route("imap_mailbox:box1", { health: "ready", active: false }))).toBe(false);
  });

  it("skips verifying rows with no live run, other health states, and non-mailbox keys", () => {
    expect(isMailboxSyncCandidate(route("imap_mailbox:box1", { health: "verifying", currentDiagnosticToken: null }))).toBe(false);
    expect(isMailboxSyncCandidate(route("imap_mailbox:box1", { health: "needs_verification" }))).toBe(false);
    expect(isMailboxSyncCandidate(route("resend_send", { health: "ready", active: true, capabilities: ["send"] }))).toBe(false);
  });
});

describe("runMailboxSyncTick", () => {
  it("returns zero counts when no mailbox is a candidate", async () => {
    const deps = tickDeps({ listRoutes: async () => [route("resend_send", { health: "ready", active: true })] });
    await expect(runMailboxSyncTick(deps)).resolves.toEqual({ candidates: 0, synced: 0, skipped: 0, failed: 0, deferred: 0 });
    expect(deps.syncRoute).not.toHaveBeenCalled();
  });

  it("keeps syncing the other mailboxes after one fails", async () => {
    const syncRoute = vi.fn(async ({ connectionKey }: { connectionKey: string }) => {
      if (connectionKey === "imap_mailbox:bad") throw new Error("connect refused");
      return "synced" as const;
    });
    const deps = tickDeps({
      listRoutes: async () => [
        route("imap_mailbox:bad", { health: "verifying", currentDiagnosticToken: "t1" }),
        route("gmail_mailbox", { health: "ready", active: true }),
        route("imap_mailbox:box2", { health: "verifying", currentDiagnosticToken: "t2" }),
      ],
      syncRoute,
    });

    const counts = await runMailboxSyncTick(deps);

    expect(counts).toEqual({ candidates: 3, synced: 2, skipped: 0, failed: 1, deferred: 0 });
    expect(syncRoute.mock.calls.map(([route]) => route.connectionKey)).toEqual(["imap_mailbox:bad", "gmail_mailbox", "imap_mailbox:box2"]);
  });

  it("starts at most the mailbox limit per tick and defers the rest", async () => {
    const routes = Array.from({ length: 12 }, (_, index) =>
      route(`imap_mailbox:box${index}`, { health: "verifying", currentDiagnosticToken: `t${index}` }),
    );
    const deps = tickDeps({ listRoutes: async () => routes, maxMailboxes: 10 });

    const counts = await runMailboxSyncTick(deps);

    expect(counts).toEqual({ candidates: 12, synced: 10, skipped: 0, failed: 0, deferred: 2 });
    expect(deps.syncRoute).toHaveBeenCalledTimes(10);
  });

  it("starts no new mailbox once the time budget is used up", async () => {
    let nowMs = T0;
    const routes = Array.from({ length: 5 }, (_, index) =>
      route(`imap_mailbox:box${index}`, { health: "verifying", currentDiagnosticToken: `t${index}` }),
    );
    const deps = tickDeps({
      listRoutes: async () => routes,
      syncRoute: vi.fn(async () => {
        nowMs += 30_000;
        return "synced" as const;
      }),
      now: () => nowMs,
      maxMs: 60_000,
    });

    const counts = await runMailboxSyncTick(deps);

    expect(counts.synced).toBe(2);
    expect(counts.deferred).toBe(3);
    expect(deps.syncRoute).toHaveBeenCalledTimes(2);
  });

  it("counts an engine error as failed", async () => {
    const deps = tickDeps({
      listRoutes: async () => [route("imap_mailbox:box1", { health: "ready", active: true })],
      syncRoute: async () => "failed",
    });
    await expect(runMailboxSyncTick(deps)).resolves.toMatchObject({ synced: 0, skipped: 0, failed: 1 });
  });

  it("counts a busy lock as skipped, not synced", async () => {
    const deps = tickDeps({
      listRoutes: async () => [route("imap_mailbox:box1", { health: "ready", active: true })],
      syncRoute: async () => "skipped",
    });
    await expect(runMailboxSyncTick(deps)).resolves.toMatchObject({ synced: 0, skipped: 1, failed: 0 });
  });
});
