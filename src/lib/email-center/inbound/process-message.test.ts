import { describe, expect, it } from "vitest";
import {
  bodyTextFromFields,
  htmlToPlainText,
  isAutomatedHeaders,
  isAutomatedSender,
  extractBareEmail,
  processInboundMessage,
  type ParsedInboundFields,
} from "./process-message";
import {
  buyerMail,
  fakeChallenges,
  fakeDomains,
  fakeMessageStore,
  mimeMessage,
  outboundRow,
  TENANT,
} from "./test-fixtures";

const NOW = Date.parse("2026-11-07T10:00:00.000Z");

function deps(
  overrides: Partial<Parameters<typeof processInboundMessage>[0]["deps"]> = {},
) {
  let seq = 0;
  return {
    messages: fakeMessageStore(),
    domains: fakeDomains(),
    challenges: fakeChallenges(),
    newId: () => `row-${++seq}`,
    now: () => NOW,
    ...overrides,
  };
}

function input(
  raw: Buffer,
  overrides: Partial<Parameters<typeof processInboundMessage>[0]> = {},
): Parameters<typeof processInboundMessage>[0] {
  return {
    tenantId: TENANT,
    connectionKey: "imap_mailbox:box-1",
    provider: "imap",
    source: { raw },
    keywords: [],
    deps: deps(),
    ...overrides,
  };
}

describe("processInboundMessage: import and dedupe", () => {
  it("imports a new message as an inbound, received ledger row", async () => {
    const d = deps();
    const outcome = await processInboundMessage(input(buyerMail(), { deps: d }));

    expect(outcome).toEqual({ outcome: "imported", messageId: "row-1" });
    const messages = d.messages as ReturnType<typeof fakeMessageStore>;
    expect(messages.inserted).toHaveLength(1);
    const row = messages.inserted[0];
    expect(row).toMatchObject({
      tenantId: TENANT,
      direction: "inbound",
      status: "received",
      provider: "imap",
      connectionKey: "imap_mailbox:box-1",
      fromEmail: "buyer@example.com",
      subject: "Question about invoice",
      externalMessageId: "abc@example.com",
      domainType: "",
      domainId: "",
      createdAt: "2026-11-07T10:00:00.000Z",
    });
    expect(row.toEmails).toEqual(["billing@acme.test"]);
  });

  it("returns duplicate when the provider message id is already stored", async () => {
    const existing = {
      ...outboundRow(),
      id: "old",
      direction: "inbound" as const,
      provider: "imap",
      externalMessageId: "abc@example.com",
    };
    const d = deps({ messages: fakeMessageStore([existing]) });
    const outcome = await processInboundMessage(input(buyerMail(), { deps: d }));

    expect(outcome).toEqual({ outcome: "duplicate" });
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted).toHaveLength(0);
  });

  it("does not treat the same id from another provider as a duplicate", async () => {
    const existing = {
      ...outboundRow(),
      direction: "inbound" as const,
      provider: "resend",
      externalMessageId: "abc@example.com",
    };
    const d = deps({ messages: fakeMessageStore([existing]) });
    const outcome = await processInboundMessage(input(buyerMail(), { deps: d }));
    expect(outcome.outcome).toBe("imported");
  });

  it("maps a unique-key race on insert to duplicate", async () => {
    const d = deps({
      messages: fakeMessageStore([], { failInsert: Object.assign(new Error("dup"), { code: "23505" }) }),
    });
    const outcome = await processInboundMessage(input(buyerMail(), { deps: d }));
    expect(outcome).toEqual({ outcome: "duplicate" });
  });

  it("uses the fallback id when the message has no Message-ID", async () => {
    const raw = mimeMessage(
      { From: "buyer@example.com", Subject: "Hi", "Content-Type": "text/plain" },
      "Hello there",
    );
    const d = deps();
    const outcome = await processInboundMessage(
      input(raw, { fallbackExternalId: "imap-uid-42", deps: d }),
    );
    expect(outcome.outcome).toBe("imported");
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted[0].externalMessageId).toBe(
      "imap-uid-42",
    );
  });

  it("returns a retryable error when the dedupe lookup fails", async () => {
    const d = deps({ messages: fakeMessageStore([], { failFind: new Error("db down") }) });
    const outcome = await processInboundMessage(input(buyerMail(), { deps: d }));
    expect(outcome).toEqual({ outcome: "error", retryable: true, message: "db down" });
  });

  it("returns a retryable error when the insert fails", async () => {
    const d = deps({ messages: fakeMessageStore([], { failInsert: new Error("write failed") }) });
    const outcome = await processInboundMessage(input(buyerMail(), { deps: d }));
    expect(outcome).toEqual({ outcome: "error", retryable: true, message: "write failed" });
  });
});

describe("processInboundMessage: skip paths", () => {
  it("skips mail whose body and subject miss the keywords", async () => {
    const d = deps();
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "Hello" }, "Just saying hi"), {
        keywords: ["invoice"],
        deps: d,
      }),
    );
    expect(outcome).toEqual({ outcome: "skipped_keyword" });
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted).toHaveLength(0);
  });

  it("matches a keyword that appears only in the body", async () => {
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "Hello" }, "Please check the Invoice total"), {
        keywords: ["invoice"],
      }),
    );
    expect(outcome.outcome).toBe("imported");
  });

  it("imports everything when the keyword list is empty", async () => {
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "Hello" }, "Anything"), { keywords: [] }),
    );
    expect(outcome.outcome).toBe("imported");
  });

  it("skips automated senders such as noreply", async () => {
    const outcome = await processInboundMessage(
      input(buyerMail({ From: "No-Reply <noreply@example.com>" })),
    );
    expect(outcome).toEqual({ outcome: "skipped", reason: "automated_sender" });
  });

  it("skips mail from the mailbox's own address", async () => {
    const outcome = await processInboundMessage(
      input(buyerMail({ From: "billing@acme.test" }), { mailboxAddress: "Billing <billing@acme.test>" }),
    );
    expect(outcome).toEqual({ outcome: "skipped", reason: "own_mailbox" });
  });

  it("skips auto-submitted mail", async () => {
    const outcome = await processInboundMessage(
      input(buyerMail({ "Auto-Submitted": "auto-replied" })),
    );
    expect(outcome).toEqual({ outcome: "skipped", reason: "automated_message" });
  });

  it("skips mail with no sender address", async () => {
    const outcome = await processInboundMessage(input(buyerMail({ From: "Nobody" })));
    expect(outcome).toEqual({ outcome: "skipped", reason: "invalid_sender" });
  });

  it("reports missing source", async () => {
    const outcome = await processInboundMessage({
      ...input(Buffer.alloc(0)),
      source: { raw: Buffer.alloc(0) },
    });
    expect(outcome).toEqual({ outcome: "skipped", reason: "missing_source" });
  });
});

describe("processInboundMessage: challenges", () => {
  it("consumes a mailbox sync challenge and imports nothing", async () => {
    const d = deps();
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "[Amekit Sales and Collect] Mailbox sync check" }), { deps: d }),
    );
    expect(outcome).toEqual({ outcome: "challenge", kind: "mailbox_sync_check", token: undefined });
    expect((d.challenges as ReturnType<typeof fakeChallenges>).consumed).toEqual([
      { tenantId: TENANT, kind: "mailbox_sync_check", token: undefined },
    ]);
    expect((d.messages as ReturnType<typeof fakeMessageStore>).inserted).toHaveLength(0);
  });

  it("consumes a diagnostic challenge with its token from the header", async () => {
    const d = deps();
    const outcome = await processInboundMessage(
      input(
        buyerMail({ "X-JadeedX-Email-Diagnostic": "tok-123" }),
        { deps: d },
      ),
    );
    expect(outcome).toEqual({ outcome: "challenge", kind: "resend_receiving", token: "tok-123" });
    expect((d.challenges as ReturnType<typeof fakeChallenges>).consumed[0]).toMatchObject({
      kind: "resend_receiving",
      token: "tok-123",
    });
  });

  it("returns a retryable error when consuming the challenge fails", async () => {
    const d = deps({ challenges: fakeChallenges({ fail: new Error("state write failed") }) });
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "[Amekit Sales and Collect] Mailbox sync check" }), { deps: d }),
    );
    expect(outcome).toEqual({ outcome: "error", retryable: true, message: "state write failed" });
  });
});

describe("processInboundMessage: reply attachment", () => {
  it("attaches a thread reply to the outbound document and reports merged", async () => {
    const d = deps({
      messages: fakeMessageStore([outboundRow({ rfcMessageId: "out1@acme.test", domainId: "doc-1" })]),
    });
    const outcome = await processInboundMessage(
      input(
        buyerMail({ "In-Reply-To": "<out1@acme.test>", Subject: "Re: Invoice" }),
        { deps: d },
      ),
    );
    expect(outcome).toEqual({
      outcome: "merged",
      messageId: "row-1",
      domain: { domainType: "sale_invoice", domainId: "doc-1" },
    });
    const domains = d.domains as ReturnType<typeof fakeDomains>;
    expect(domains.links).toEqual([
      { tenantId: TENANT, domainType: "sale_invoice", domainId: "doc-1", messageId: "row-1" },
    ]);
    const row = (d.messages as ReturnType<typeof fakeMessageStore>).inserted[0];
    expect(row).toMatchObject({ domainType: "sale_invoice", domainId: "doc-1", inReplyTo: "out1@acme.test" });
  });

  it("attaches via the subject token when there is no thread match", async () => {
    const d = deps({
      domains: fakeDomains({ "SI-0024": { domainType: "sale_invoice", domainId: "doc-24" } }),
    });
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "Re: Invoice [SI-0024]" }), { deps: d }),
    );
    expect(outcome).toEqual({
      outcome: "merged",
      messageId: "row-1",
      domain: { domainType: "sale_invoice", domainId: "doc-24" },
    });
    expect((d.domains as ReturnType<typeof fakeDomains>).tokenLookups).toEqual(["SI-0024"]);
  });

  it("prefers the thread match over a subject token", async () => {
    const d = deps({
      messages: fakeMessageStore([outboundRow({ rfcMessageId: "out1@acme.test", domainId: "doc-1" })]),
      domains: fakeDomains({ "SI-0024": { domainType: "sale_invoice", domainId: "doc-24" } }),
    });
    const outcome = await processInboundMessage(
      input(
        buyerMail({ "In-Reply-To": "<out1@acme.test>", Subject: "Re: Invoice [SI-0024]" }),
        { deps: d },
      ),
    );
    expect(outcome).toMatchObject({ outcome: "merged", domain: { domainId: "doc-1" } });
    expect((d.domains as ReturnType<typeof fakeDomains>).tokenLookups).toEqual([]);
  });

  it("imports unattached when the token does not resolve", async () => {
    const d = deps();
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "Re: [SI-9999]" }), { deps: d }),
    );
    expect(outcome).toEqual({ outcome: "imported", messageId: "row-1" });
    expect((d.domains as ReturnType<typeof fakeDomains>).links).toHaveLength(0);
  });

  it("still reports merged when the domain link write fails after insert", async () => {
    const domains = fakeDomains({ "SI-0024": { domainType: "sale_invoice", domainId: "doc-24" } });
    domains.linkToDomain = async () => {
      throw new Error("link failed");
    };
    const outcome = await processInboundMessage(
      input(buyerMail({ Subject: "Re: [SI-0024]" }), { deps: deps({ domains }) }),
    );
    expect(outcome).toMatchObject({ outcome: "merged" });
  });
});

describe("processInboundMessage: fields input and body text", () => {
  it("accepts already-parsed fields (Resend path)", async () => {
    const fields: ParsedInboundFields = {
      from: "Buyer <buyer@example.com>",
      to: ["billing@acme.test"],
      cc: [],
      subject: "Payment query",
      text: "",
      html: "<p>When will the <b>payment</b> clear?</p>",
      headers: {},
    };
    const d = deps();
    const outcome = await processInboundMessage({
      tenantId: TENANT,
      connectionKey: "resend_receiving",
      provider: "resend",
      source: { fields },
      keywords: ["payment"],
      fallbackExternalId: "email-123",
      deps: d,
    });
    expect(outcome.outcome).toBe("imported");
    const row = (d.messages as ReturnType<typeof fakeMessageStore>).inserted[0];
    expect(row).toMatchObject({ provider: "resend", externalMessageId: "email-123", connectionKey: "resend_receiving" });
  });

  it("converts HTML bodies to plain text and caps length", () => {
    expect(htmlToPlainText("<p>Hello&nbsp;<b>you</b></p><script>x()</script>")).toBe("Hello you");
    const long: ParsedInboundFields = {
      from: "a@b.co",
      to: [],
      cc: [],
      subject: "",
      text: "x".repeat(9000),
      html: "",
      headers: {},
    };
    expect(bodyTextFromFields(long)).toHaveLength(8000);
  });
});

describe("sender and header helpers", () => {
  it("extracts bare addresses", () => {
    expect(extractBareEmail('"Ann" <Ann@Example.com>')).toBe("ann@example.com");
    expect(extractBareEmail("nobody")).toBe("");
    expect(extractBareEmail(undefined)).toBe("");
  });

  it("recognises automated local parts", () => {
    expect(isAutomatedSender("mailer-daemon@example.com")).toBe(true);
    expect(isAutomatedSender("noreply+ticket@example.com")).toBe(true);
    expect(isAutomatedSender("sales@example.com")).toBe(false);
  });

  it("recognises automated headers and allows Auto-Submitted: no", () => {
    expect(isAutomatedHeaders({ precedence: "bulk" })).toBe(true);
    expect(isAutomatedHeaders({ "auto-submitted": "auto-generated" })).toBe(true);
    expect(isAutomatedHeaders({ "auto-submitted": "no" })).toBe(false);
    expect(isAutomatedHeaders({})).toBe(false);
  });
});
