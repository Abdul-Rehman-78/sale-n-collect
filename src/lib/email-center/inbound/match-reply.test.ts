import { describe, expect, it, vi } from "vitest";
import type { EmailMessageRow } from "@/lib/email-center/contracts";
import {
  extractReplyToken,
  matchOutboundReply,
  parseMessageIdList,
} from "./match-reply";
import { outboundRow } from "./test-fixtures";

function lookupFrom(rows: EmailMessageRow[]) {
  return vi.fn(async (rfcId: string) => rows.find((r) => r.rfcMessageId === rfcId) ?? null);
}

describe("extractReplyToken", () => {
  it("extracts a bracketed document token from a subject", () => {
    expect(extractReplyToken("Re: Invoice [SI-0024] against PO 5")).toBe("SI-0024");
  });

  it("returns null without a bracketed token", () => {
    expect(extractReplyToken("Re: SI-0024")).toBeNull();
    expect(extractReplyToken("Re: [si-0024]")).toBeNull();
    expect(extractReplyToken("Re: [SI-24]")).toBeNull();
    expect(extractReplyToken(null)).toBeNull();
  });
});

describe("parseMessageIdList", () => {
  it("reads angle-bracketed ids in order", () => {
    expect(parseMessageIdList("<a@x.test> <b@y.test>")).toEqual(["a@x.test", "b@y.test"]);
  });

  it("falls back to whitespace-separated bare ids", () => {
    expect(parseMessageIdList("a@x.test b@y.test")).toEqual(["a@x.test", "b@y.test"]);
    expect(parseMessageIdList(undefined)).toEqual([]);
  });
});

describe("matchOutboundReply", () => {
  it("matches In-Reply-To against rfcMessageId", async () => {
    const row = outboundRow({ rfcMessageId: "out1@acme.test" });
    const lookup = lookupFrom([row]);
    const match = await matchOutboundReply(
      { inReplyTo: "<out1@acme.test>", references: null, subject: "Re: hi" },
      lookup,
    );
    expect(match).toEqual({ kind: "thread", messageRow: row });
    expect(lookup).toHaveBeenCalledWith("out1@acme.test");
  });

  it("falls back to References, nearest ancestor first", async () => {
    const older = outboundRow({ id: "old", rfcMessageId: "root@acme.test" });
    const newer = outboundRow({ id: "new", rfcMessageId: "mid@acme.test" });
    const lookup = lookupFrom([older, newer]);
    const match = await matchOutboundReply(
      {
        inReplyTo: "<unknown@other.test>",
        references: "<root@acme.test> <mid@acme.test>",
        subject: "Re: hi",
      },
      lookup,
    );
    expect(match).toEqual({ kind: "thread", messageRow: newer });
    expect(lookup.mock.calls.map((c) => c[0])).toEqual(["unknown@other.test", "mid@acme.test"]);
  });

  it("prefers a thread match over a subject token", async () => {
    const row = outboundRow({ rfcMessageId: "out1@acme.test", domainId: "doc-1" });
    const match = await matchOutboundReply(
      { inReplyTo: "<out1@acme.test>", subject: "Re: Invoice [SI-0024]" },
      lookupFrom([row]),
    );
    expect(match?.kind).toBe("thread");
  });

  it("uses the subject token when no thread matches", async () => {
    const match = await matchOutboundReply(
      { inReplyTo: "<nothing@x.test>", subject: "Re: Invoice [SI-0024]" },
      lookupFrom([]),
    );
    expect(match).toEqual({ kind: "token", token: "SI-0024" });
  });

  it("returns null when neither thread nor token applies", async () => {
    const match = await matchOutboundReply({ subject: "Hello" }, lookupFrom([]));
    expect(match).toBeNull();
  });

  it("does not look up the same id twice", async () => {
    const lookup = lookupFrom([]);
    await matchOutboundReply(
      { inReplyTo: "<a@x.test>", references: "<a@x.test>", subject: "" },
      lookup,
    );
    expect(lookup).toHaveBeenCalledTimes(1);
  });
});
