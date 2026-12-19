import { describe, expect, it } from "vitest";
import {
  buildImapClientConfig,
  mapImapSyncError,
  syncImapMailbox,
  syncImapWindow,
  type ImapClientLike,
  type ImapSyncCheckpoint,
  type SyncImapMailboxArgs,
  type SyncImapMailboxDeps,
  type SyncImapWindowArgs,
} from "./imap-sync";
import { MAILBOX_SYNC_MAX_EXAMINED } from "./budget";
import {
  buyerMail,
  fakeChallenges,
  fakeDomains,
  fakeMessageStore,
  outboundRow,
  TENANT,
} from "../inbound/test-fixtures";

const NOW = Date.parse("2026-11-07T10:00:00.000Z");
const PASSWORD_CREDS = {
  host: "imap.example.test",
  port: 993,
  secure: true,
  username: "billing@acme.test",
  password: "app-password",
};
const XOAUTH_CREDS = { accountEmail: "billing@gmail.test", accessToken: "ya29.token" };

type FakeMessage = { uid: number; raw: Buffer };

function message(uid: number, subject = `Note ${uid}`, body = "Please reply."): FakeMessage {
  return {
    uid,
    raw: buyerMail({ "Message-ID": `<m${uid}@buyer.test>`, Subject: subject }, body),
  };
}

/** Messages named by a UID range ("1:3") or a UID set ("1,4,9"), in UID order. */
function selectUids(messages: FakeMessage[], range: string): FakeMessage[] {
  if (range.includes(",")) {
    const wanted = new Set(range.split(",").map(Number));
    return messages.filter((m) => wanted.has(m.uid)).sort((a, b) => a.uid - b.uid);
  }
  const [from, to] = range.split(":").map(Number);
  return messages.filter((m) => m.uid >= from && m.uid <= to).sort((a, b) => a.uid - b.uid);
}

function fakeImap(opts: {
  messages: FakeMessage[];
  uidValidity?: number;
  uidNext?: number;
  searchUids?: number[];
  connectError?: unknown;
  mailboxMissing?: boolean;
}) {
  const log = {
    connects: 0,
    locks: 0,
    releases: 0,
    logouts: 0,
    fetchRanges: [] as string[],
    searches: 0,
  };
  const highest = Math.max(0, ...opts.messages.map((m) => m.uid));
  const client: ImapClientLike = {
    async connect() {
      log.connects += 1;
      if (opts.connectError !== undefined) throw opts.connectError;
    },
    async getMailboxLock() {
      log.locks += 1;
      return {
        release() {
          log.releases += 1;
        },
      };
    },
    mailbox: opts.mailboxMissing
      ? false
      : { uidValidity: opts.uidValidity ?? 1, uidNext: opts.uidNext ?? highest + 1 },
    async search() {
      log.searches += 1;
      return opts.searchUids ?? [];
    },
    fetch(range) {
      log.fetchRanges.push(range);
      const selected = selectUids(opts.messages, range);
      return (async function* () {
        for (const m of selected) {
          yield { uid: m.uid, source: m.raw };
        }
      })();
    },
    async logout() {
      log.logouts += 1;
    },
  };
  return { client, log };
}

function syncDeps(
  client: ImapClientLike,
  overrides: Partial<SyncImapMailboxDeps> = {},
) {
  const checkpoints: ImapSyncCheckpoint[] = [];
  const messages = fakeMessageStore();
  let seq = 0;
  const deps: SyncImapMailboxDeps = {
    messages,
    domains: fakeDomains(),
    challenges: fakeChallenges(),
    newId: () => `row-${++seq}`,
    now: () => NOW,
    saveCheckpoint: async (cp) => {
      checkpoints.push(cp);
    },
    createClient: () => client,
    ...overrides,
  };
  return { deps, checkpoints, messages };
}

function args(
  overrides: Partial<SyncImapMailboxArgs> & { deps: SyncImapMailboxDeps },
): SyncImapMailboxArgs {
  return {
    tenantId: TENANT,
    connectionKey: "imap_mailbox:box-1",
    credentials: PASSWORD_CREDS,
    syncState: { uidValidity: null, lastUidProcessed: null },
    lookbackMinutes: 60,
    keywords: [],
    ...overrides,
  };
}

describe("syncImapMailbox: cursor and batches", () => {
  it("first run searches the lookback window and imports every message", async () => {
    const { client, log } = fakeImap({
      messages: [message(1), message(2), message(3)],
      searchUids: [1, 2, 3],
    });
    const { deps, checkpoints } = syncDeps(client);

    const result = await syncImapMailbox(args({ deps }));

    expect(result.status).toBe("complete");
    expect(result.stats).toEqual({ examined: 3, imported: 3, skipped: 0, duplicates: 0, merged: 0 });
    expect(result.nextCursor).toBe(3);
    expect(result.uidValidity).toBe(1);
    expect(result.error).toBeUndefined();
    expect(log.searches).toBe(1);
    expect(log.fetchRanges).toEqual(["1:3"]);
    expect(checkpoints.at(-1)).toMatchObject({ status: "complete", lastUidProcessed: 3, uidValidity: 1 });
    expect(log.connects).toBe(1);
    expect(log.locks).toBe(1);
    expect(log.releases).toBe(1);
    expect(log.logouts).toBe(1);
  });

  it("resumes from the stored cursor without a lookback search", async () => {
    const { client, log } = fakeImap({
      messages: [message(1), message(2), message(3), message(4)],
    });
    const { deps } = syncDeps(client);

    const result = await syncImapMailbox(
      args({
        deps,
        syncState: { uidValidity: 1, lastUidProcessed: 2 },
      }),
    );

    expect(log.searches).toBe(0);
    expect(log.fetchRanges).toEqual(["3:4"]);
    expect(result).toMatchObject({ status: "complete", nextCursor: 4 });
    expect(result.stats.imported).toBe(2);
  });

  it("resets the cursor and re-runs the lookback when UIDVALIDITY changed", async () => {
    const { client, log } = fakeImap({
      messages: [message(1), message(2), message(3), message(4), message(5)],
      uidValidity: 9,
      uidNext: 6,
      searchUids: [4, 5],
    });
    const { deps, checkpoints } = syncDeps(client);

    const result = await syncImapMailbox(
      args({
        deps,
        syncState: { uidValidity: 5, lastUidProcessed: 40 },
      }),
    );

    expect(log.searches).toBe(1);
    expect(log.fetchRanges).toEqual(["4:5"]);
    expect(result).toMatchObject({ status: "complete", nextCursor: 5, uidValidity: 9 });
    expect(result.stats.imported).toBe(2);
    expect(checkpoints.at(-1)).toMatchObject({ uidValidity: 9, lastUidProcessed: 5 });
  });

  it("completes immediately when the lookback window holds no messages", async () => {
    const { client, log } = fakeImap({ messages: [message(1), message(2), message(3)], searchUids: [] });
    const { deps } = syncDeps(client);

    const result = await syncImapMailbox(args({ deps }));

    expect(log.fetchRanges).toEqual([]);
    expect(result).toMatchObject({ status: "complete", nextCursor: 3 });
    expect(result.stats.examined).toBe(0);
  });

  it("handles an empty mailbox", async () => {
    const { client } = fakeImap({ messages: [], uidNext: 1, searchUids: [] });
    const { deps } = syncDeps(client);
    const result = await syncImapMailbox(args({ deps }));
    expect(result).toMatchObject({ status: "complete", nextCursor: 0 });
  });

  it("stops with partial status when the time budget is spent, and resumes next run", async () => {
    const messages = [message(1), message(2), message(3), message(4), message(5)];
    // Every clock read advances 20 s, so the 45 s budget runs out after one message.
    let tick = 0;
    const clock = () => (tick += 20_000);
    const first = fakeImap({ messages, searchUids: [1, 2, 3, 4, 5] });
    const firstDeps = syncDeps(first.client, { now: clock });

    const partial = await syncImapMailbox(args({ deps: firstDeps.deps }));

    expect(partial.status).toBe("partial");
    expect(partial.nextCursor).toBe(1);
    expect(partial.stats.imported).toBe(1);
    expect(firstDeps.checkpoints.at(-1)).toMatchObject({ status: "partial", lastUidProcessed: 1, hasMore: true });

    const second = fakeImap({ messages });
    const secondDeps = syncDeps(second.client, { messages: firstDeps.messages });
    const finished = await syncImapMailbox(
      args({
        deps: secondDeps.deps,
        syncState: { uidValidity: partial.uidValidity, lastUidProcessed: partial.nextCursor },
      }),
    );

    expect(second.log.fetchRanges).toEqual(["2:5"]);
    expect(finished).toMatchObject({ status: "complete", nextCursor: 5 });
    expect(finished.stats.imported).toBe(4);
  });
});

describe("syncImapMailbox: processing outcomes", () => {
  it("counts skipped and duplicate messages and still advances past them", async () => {
    const { client } = fakeImap({
      messages: [
        message(1, "Lunch?", "Free tomorrow?"),
        message(2, "Invoice 2", "Please check the invoice."),
        message(3, "Invoice 3", "Another invoice."),
      ],
      searchUids: [1, 2, 3],
    });
    const { deps, messages } = syncDeps(client);
    messages.rows.push(
      outboundRow({
        id: "pre",
        direction: "inbound",
        provider: "imap",
        externalMessageId: "m3@buyer.test",
        status: "received",
      }),
    );

    const result = await syncImapMailbox(args({ deps, keywords: ["invoice"] }));

    expect(result.status).toBe("complete");
    expect(result.stats).toMatchObject({ examined: 3, imported: 1, skipped: 1, duplicates: 1 });
    expect(result.nextCursor).toBe(3);
  });

  it("stops before a UID whose processing fails transiently, so it is retried", async () => {
    const { client, log } = fakeImap({
      messages: [message(1, "Invoice 1"), message(2, "Invoice 2")],
      searchUids: [1, 2],
    });
    const { deps, checkpoints } = syncDeps(client, {
      messages: fakeMessageStore([], { failInsertAt: 2 }),
    });

    const result = await syncImapMailbox(args({ deps }));

    expect(result.status).toBe("error");
    expect(result.error).toEqual({ code: "EMAIL_TRANSPORT_FAILED" });
    expect(result.nextCursor).toBe(1);
    expect(result.stats.imported).toBe(1);
    expect(checkpoints.at(-1)).toMatchObject({ status: "error", lastUidProcessed: 1 });
    expect(log.releases).toBe(1);
    expect(log.logouts).toBe(1);
  });

  it("returns an error without connecting when credentials are missing", async () => {
    const { client, log } = fakeImap({ messages: [] });
    const { deps } = syncDeps(client);
    const result = await syncImapMailbox(
      args({ deps, credentials: { ...PASSWORD_CREDS, password: "" } }),
    );
    expect(result).toMatchObject({ status: "error", error: { code: "IMAP_AUTH_FAILED" } });
    expect(log.connects).toBe(0);
  });
});

describe("syncImapMailbox: error mapping", () => {
  it("maps a password authentication failure to IMAP_AUTH_FAILED", async () => {
    const { client, log } = fakeImap({
      messages: [message(1)],
      connectError: Object.assign(new Error("Invalid credentials (Failure)"), {
        authenticationFailed: true,
      }),
    });
    const { deps, checkpoints } = syncDeps(client);

    const result = await syncImapMailbox(
      args({ deps, syncState: { uidValidity: 1, lastUidProcessed: 0 } }),
    );

    expect(result).toEqual({
      status: "error",
      stats: { examined: 0, imported: 0, skipped: 0, duplicates: 0, merged: 0 },
      nextCursor: 0,
      uidValidity: 1,
      error: { code: "IMAP_AUTH_FAILED" },
    });
    expect(checkpoints.at(-1)).toMatchObject({ status: "error" });
    expect(log.logouts).toBe(1);
    expect(log.releases).toBe(0);
  });

  it("maps an expired Gmail XOAUTH2 token to AUTH_EXPIRED", async () => {
    const { client } = fakeImap({
      messages: [],
      connectError: new Error("[AUTHENTICATIONFAILED] Invalid credentials (invalid_grant)"),
    });
    const { deps } = syncDeps(client);
    const result = await syncImapMailbox(args({ deps, credentials: XOAUTH_CREDS }));
    expect(result).toMatchObject({ status: "error", error: { code: "AUTH_EXPIRED" } });
  });

  it("maps other connection failures to EMAIL_TRANSPORT_FAILED", async () => {
    const { client } = fakeImap({
      messages: [],
      connectError: new Error("connect ECONNREFUSED 127.0.0.1:993"),
    });
    const { deps } = syncDeps(client);
    const result = await syncImapMailbox(args({ deps }));
    expect(result).toMatchObject({ status: "error", error: { code: "EMAIL_TRANSPORT_FAILED" } });
  });

  it("reports a mailbox that did not select as a transport failure", async () => {
    const { client } = fakeImap({ messages: [], mailboxMissing: true });
    const { deps } = syncDeps(client);
    const result = await syncImapMailbox(args({ deps }));
    expect(result).toMatchObject({ status: "error", error: { code: "EMAIL_TRANSPORT_FAILED" } });
  });
});

describe("syncImapMailbox helpers", () => {
  it("uses the Gmail host and XOAUTH2 auth for OAuth credentials", () => {
    expect(buildImapClientConfig(XOAUTH_CREDS)).toEqual({
      host: "imap.gmail.com",
      port: 993,
      secure: true,
      auth: { user: "billing@gmail.test", accessToken: "ya29.token" },
      logger: false,
    });
  });

  it("uses the configured host and password for IMAP credentials", () => {
    expect(buildImapClientConfig(PASSWORD_CREDS)).toMatchObject({
      host: "imap.example.test",
      auth: { user: "billing@acme.test", pass: "app-password" },
    });
  });

  it("maps auth-like messages by credential type", () => {
    expect(mapImapSyncError(new Error("Login failed"), false)).toBe("IMAP_AUTH_FAILED");
    expect(mapImapSyncError(new Error("Login failed"), true)).toBe("AUTH_EXPIRED");
    expect(mapImapSyncError(new Error("socket hang up"), false)).toBe("EMAIL_TRANSPORT_FAILED");
  });
});

function windowArgs(
  overrides: Partial<SyncImapWindowArgs> & { deps: SyncImapMailboxDeps },
): SyncImapWindowArgs {
  return {
    tenantId: TENANT,
    connectionKey: "imap_mailbox:box-1",
    credentials: PASSWORD_CREDS,
    lookbackMinutes: 60,
    keywords: [],
    ...overrides,
  };
}

describe("syncImapWindow: manual Sync now", () => {
  it("checks every message in the window and never writes a checkpoint", async () => {
    const { client, log } = fakeImap({
      messages: [message(1), message(2), message(3)],
      searchUids: [1, 2, 3],
    });
    const { deps, checkpoints } = syncDeps(client);

    const result = await syncImapWindow(windowArgs({ deps }));

    expect(result.status).toBe("complete");
    expect(result.unchecked).toBe(0);
    expect(result.stats).toEqual({ examined: 3, imported: 3, skipped: 0, duplicates: 0, merged: 0 });
    expect(log.fetchRanges).toEqual(["1,2,3"]);
    expect(checkpoints).toEqual([]);
    expect(log.logouts).toBe(1);
  });

  it("imports nothing new on a repeat run, because mail already stored is a duplicate", async () => {
    const { client } = fakeImap({ messages: [message(1), message(2)], searchUids: [1, 2] });
    const { deps } = syncDeps(client);

    await syncImapWindow(windowArgs({ deps }));
    const again = await syncImapWindow(windowArgs({ deps }));

    expect(again.stats).toMatchObject({ imported: 0, duplicates: 2 });
  });

  it("applies keyword rules to the window, the same as the scheduled sync", async () => {
    const { client } = fakeImap({
      messages: [message(1, "Invoice 77"), message(2, "Lunch?")],
      searchUids: [1, 2],
    });
    const { deps } = syncDeps(client);

    const result = await syncImapWindow(windowArgs({ deps, keywords: ["invoice"] }));

    expect(result.stats).toMatchObject({ imported: 1, skipped: 1 });
  });

  it("checks only the newest messages when the window exceeds the per-request cap", async () => {
    const count = MAILBOX_SYNC_MAX_EXAMINED + 5;
    const messages = Array.from({ length: count }, (_, index) => message(index + 1));
    const { client, log } = fakeImap({ messages, searchUids: messages.map((m) => m.uid) });
    const { deps } = syncDeps(client);

    const result = await syncImapWindow(windowArgs({ deps }));

    expect(result.status).toBe("partial");
    expect(result.unchecked).toBe(5);
    expect(result.stats.examined).toBe(MAILBOX_SYNC_MAX_EXAMINED);
    const fetched = log.fetchRanges.join(",").split(",").map(Number);
    expect(Math.min(...fetched)).toBe(6);
  });
});
