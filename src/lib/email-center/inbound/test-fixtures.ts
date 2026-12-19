/**
 * Shared in-memory fakes and MIME builders for inbound and mailbox tests.
 * Test-only: not exported from index.ts.
 */

import type { EmailMessageRow } from "@/lib/email-center/contracts";
import type {
  DomainLinker,
  InboundMessageStore,
  ChallengeSink,
} from "./process-message";
import type { ChallengeKind } from "./challenge";

export const TENANT = "tenant-1";

export function outboundRow(overrides: Partial<EmailMessageRow> = {}): EmailMessageRow {
  return {
    id: "out-row-1",
    tenantId: TENANT,
    direction: "outbound",
    lane: "manual",
    purpose: "document",
    connectionKey: "resend_send",
    provider: "resend",
    status: "sent",
    fromEmail: "billing@acme.test",
    toEmails: ["buyer@example.com"],
    ccEmails: [],
    bccEmails: [],
    subject: "Invoice SI-0024",
    providerMessageId: "prov-1",
    rfcMessageId: "out1@acme.test",
    inReplyTo: "",
    referencesHeader: "",
    externalMessageId: "",
    idempotencyKey: "",
    domainType: "sale_invoice",
    domainId: "doc-1",
    usedPlatformFallback: false,
    errorCode: "",
    errorMessage: "",
    sentByUserId: "",
    sentAt: "2026-11-01T00:00:00.000Z",
    statusUpdatedAt: "2026-11-01T00:00:00.000Z",
    createdAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

export type FakeMessageStore = InboundMessageStore & {
  rows: EmailMessageRow[];
  inserted: EmailMessageRow[];
};

/** In-memory ledger. Pass `failInsert` to make insertMessage throw (for error paths). */
export function fakeMessageStore(
  initial: EmailMessageRow[] = [],
  options: { failInsert?: unknown; failFind?: unknown; failInsertAt?: number } = {},
): FakeMessageStore {
  const rows: EmailMessageRow[] = [...initial];
  const inserted: EmailMessageRow[] = [];
  let insertCalls = 0;
  const store: FakeMessageStore = {
    rows,
    inserted,
    async findByIdempotencyKey() {
      return null;
    },
    async insertMessage(row) {
      insertCalls += 1;
      const failNow =
        options.failInsert !== undefined ||
        (options.failInsertAt !== undefined && insertCalls === options.failInsertAt);
      if (failNow) {
        throw options.failInsert ?? new Error("insert failed");
      }
      inserted.push(row);
      rows.push(row);
    },
    async updateMessageStatus() {},
    async listForDomain() {
      return [];
    },
    async findByExternalMessageId(tenantId, provider, externalMessageId) {
      if (options.failFind !== undefined) throw options.failFind;
      return (
        rows.find(
          (r) =>
            r.tenantId === tenantId &&
            r.provider === provider &&
            r.externalMessageId === externalMessageId,
        ) ?? null
      );
    },
    async findOutboundByRfcMessageId(tenantId, rfcMessageId) {
      return (
        rows.find(
          (r) =>
            r.tenantId === tenantId &&
            r.direction === "outbound" &&
            r.rfcMessageId === rfcMessageId,
        ) ?? null
      );
    },
  };
  return store;
}

export type FakeDomains = DomainLinker & {
  links: Array<{ tenantId: string; domainType: string; domainId: string; messageId: string }>;
  tokenLookups: string[];
};

/** Domain linker that resolves tokens from a fixed map. */
export function fakeDomains(tokens: Record<string, { domainType: string; domainId: string }> = {}): FakeDomains {
  const links: FakeDomains["links"] = [];
  const tokenLookups: string[] = [];
  return {
    links,
    tokenLookups,
    async linkToDomain(args) {
      links.push(args);
    },
    async resolveTokenToDomain(_tenantId, token) {
      tokenLookups.push(token);
      return tokens[token] ?? null;
    },
  };
}

export type FakeChallenges = ChallengeSink & {
  consumed: Array<{ tenantId: string; kind: ChallengeKind; token?: string }>;
};

export function fakeChallenges(options: { fail?: unknown } = {}): FakeChallenges {
  const consumed: FakeChallenges["consumed"] = [];
  return {
    consumed,
    async consume(args) {
      if (options.fail !== undefined) throw options.fail;
      consumed.push(args);
    },
  };
}

/** Build a raw RFC 822 message from headers and a body. */
export function mimeMessage(headers: Record<string, string>, body: string): Buffer {
  const head = Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\r\n");
  return Buffer.from(`${head}\r\n\r\n${body}`, "utf8");
}

/** Plain-text inbound message from a buyer, with a Message-ID. */
export function buyerMail(overrides: Record<string, string> = {}, body = "Please send the invoice copy."): Buffer {
  return mimeMessage(
    {
      From: "Buyer <buyer@example.com>",
      To: "billing@acme.test",
      Subject: "Question about invoice",
      "Message-ID": "<abc@example.com>",
      "Content-Type": "text/plain; charset=utf-8",
      ...overrides,
    },
    body,
  );
}
