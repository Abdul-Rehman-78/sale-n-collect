import { describe, expect, it } from "vitest";
import {
  conversationDisplayName,
  filterAndRankConversationsLocally,
  highlightSearchSegments,
  matchConversationLocally,
  normalizeInboxSearchQuery,
  normalizeWhatsAppSearchDigits,
} from "./search";
import type { Conversation } from "./types";

function makeConversation(overrides: Partial<Conversation>): Conversation {
  return {
    id: "conv-1",
    recipient: "923454378830",
    profileName: "",
    lastMessageAt: "2026-11-28T10:00:00.000Z",
    lastInboundAt: "2026-11-28T10:00:00.000Z",
    preview: "Dear Muhammad Nazir, Thank you for your payment.",
    unread: 0,
    ...overrides,
  };
}

describe("WhatsApp inbox search helpers", () => {
  it("normalizes Pakistani, Saudi, and international phone inputs", () => {
    expect(normalizeWhatsAppSearchDigits("0345-4378830")).toBe("923454378830");
    expect(normalizeWhatsAppSearchDigits("+92 345 4378830")).toBe("923454378830");
    expect(normalizeWhatsAppSearchDigits("0092 345 4378830")).toBe("923454378830");
    expect(normalizeWhatsAppSearchDigits("0345")).toBe("92345");
    expect(normalizeWhatsAppSearchDigits("0512345678")).toBe("966512345678");
    expect(normalizeWhatsAppSearchDigits("8830")).toBe("8830");
    expect(normalizeWhatsAppSearchDigits("rehan")).toBe("");
  });

  it("extracts tokens and phone digits from search queries", () => {
    expect(normalizeInboxSearchQuery("  Rehan   Khan  ")).toMatchObject({
      trimmed: "Rehan   Khan",
      tokens: ["rehan", "khan"],
      phoneDigits: "",
    });
    expect(normalizeInboxSearchQuery("0345-437 8830")).toMatchObject({
      phoneDigits: "923454378830",
      rawDigits: "03454378830",
    });
  });

  it("uses partyName when profileName is blank or punctuation-only", () => {
    expect(conversationDisplayName(makeConversation({ profileName: ".", partyName: "Waseem Humayun" }))).toBe("Waseem Humayun");
    expect(conversationDisplayName(makeConversation({ profileName: "", partyName: "Muhammad Nazir" }))).toBe("Muhammad Nazir");
    expect(conversationDisplayName(makeConversation({ profileName: "Iffat Kayani", partyName: "Iffat" }))).toBe("Iffat Kayani");
    expect(conversationDisplayName(makeConversation({ profileName: "", partyName: null }))).toBe("+923454378830");
  });

  it("matches local phone formats, multi-word queries, party names, and snippets", () => {
    const conv = makeConversation({
      profileName: ".",
      partyName: "Rehan Ahmad Khan",
      recipient: "923227476315",
      preview: "Thank you for your payment",
    });

    expect(matchConversationLocally(conv, "0322-7476315")).toMatchObject({ matched: true, source: "phone", rank: 1 });
    expect(matchConversationLocally(conv, "+92 322 747 6315")).toMatchObject({ matched: true, source: "phone", rank: 1 });
    expect(matchConversationLocally(conv, "6315")).toMatchObject({ matched: true, source: "phone", rank: 2 });
    expect(matchConversationLocally(conv, "rehan khan")).toMatchObject({ matched: true, source: "name" });
    expect(matchConversationLocally(conv, "rehan payment")).toMatchObject({ matched: true, source: "preview" });
    expect(matchConversationLocally(conv, "nonexistent")).toMatchObject({ matched: false });
  });

  it("ranks exact/prefix name matches ahead of preview matches", () => {
    const newerPreviewHit = makeConversation({
      id: "conv-preview",
      profileName: "Ahmed",
      recipient: "923001111111",
      preview: "Please forward to Sana",
      lastMessageAt: "2026-11-29T01:00:00.000Z",
    });
    const olderNameHit = makeConversation({
      id: "conv-name",
      profileName: "Sana Khan",
      recipient: "923002222222",
      preview: "Thanks",
      lastMessageAt: "2026-11-28T01:00:00.000Z",
    });

    const ranked = filterAndRankConversationsLocally([newerPreviewHit, olderNameHit], "sana");
    expect(ranked.map((c) => c.id)).toEqual(["conv-name", "conv-preview"]);
  });

  it("highlights matching tokens and normalized phone digits safely", () => {
    expect(highlightSearchSegments("Dear Muhammad Nazir", "nazir")).toEqual([
      { text: "Dear Muhammad ", highlight: false },
      { text: "Nazir", highlight: true },
    ]);
    expect(highlightSearchSegments("+923454378830", "0345-437")).toEqual([
      { text: "+", highlight: false },
      { text: "92345437", highlight: true },
      { text: "8830", highlight: false },
    ]);
    // Escapes regex metacharacters cleanly
    expect(highlightSearchSegments("A+B (test)", "(test)")).toEqual([
      { text: "A+B ", highlight: false },
      { text: "(test)", highlight: true },
    ]);
  });
});
