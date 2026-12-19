import { describe, expect, it } from "vitest";
import { decideAutoReply, describeVoiceTopic, unsupportedMessageReason } from "./core";
import { buildAiHandoffPayload, sanitizeTemplateText } from "../templates";

const relevantHit = {
  text: "We are open Monday through Friday, 9 am to 5 pm.",
  score: 0.88,
  source: { documentId: "d1", revisionId: "r1", chunkId: "c1", title: "Hours", excerpt: "Opening hours", score: 0.88 },
};

function decide(overrides: Partial<Parameters<typeof decideAutoReply>[0]> = {}) {
  return decideAutoReply({
    customerMessage: "What are your opening hours?",
    history: [{ direction: "inbound", text: "What are your opening hours?" }],
    hits: [relevantHit],
    confidence: 0.91,
    answer: "We are open Monday through Friday, 9 am to 5 pm.",
    language: "en",
    windowOpen: true,
    paused: false,
    enabled: true,
    ...overrides,
  });
}

function reasonOf(result: ReturnType<typeof decideAutoReply>) {
  if (result.kind !== "handoff") throw new Error(`expected handoff, got ${result.kind}`);
  return result.reason;
}

describe("handoff reasons for media and unreadable messages", () => {
  it.each([
    ["image", "Customer sent an image, possibly a payment receipt."],
    ["audio", "Customer sent a voice message."],
    ["voice", "Customer sent a voice message."],
    ["video", "Customer sent a video."],
    ["document", "Customer sent a document."],
    ["location", "Customer shared a location."],
    ["contacts", "Customer shared a contact card."],
    ["something_new", "Customer sent a message the AI cannot read."],
  ])("explains a %s message in plain language", (type, expected) => {
    expect(unsupportedMessageReason(type)).toBe(expected);
  });

  it("uses the message type when an unreadable inbound message has no text", () => {
    const result = decide({ customerMessage: "", unsupported: true, inboundType: "audio" });
    expect(reasonOf(result)).toBe("Customer sent a voice message.");
  });

  it("uses the message type for the webhook placeholder text", () => {
    const result = decide({ customerMessage: "Unsupported message (location)", unsupported: true, inboundType: "location" });
    expect(reasonOf(result)).toBe("Customer shared a location.");
  });

  it("does not hand off an image or document: a payment slip only needs a thank-you", () => {
    for (const inboundType of ["image", "document"]) {
      expect(decide({ customerMessage: "", unsupported: true, inboundType }).kind).toBe("answer");
    }
  });
});

describe("handoff reasons for text conversations", () => {
  it("explains a provider failure without the vague 'AI provider unavailable' wording", () => {
    const result = decide({ providerFailed: true, customerMessage: "Do you deliver to Lahore?" });
    expect(reasonOf(result)).toBe("AI could not process this message right now. Customer is waiting for a reply.");
  });

  it("explains an escalation request", () => {
    expect(reasonOf(decide({ customerMessage: "I want to speak to a human" }))).toBe("Customer asked to speak with a person.");
  });

  it("explains a complaint", () => {
    expect(reasonOf(decide({ customerMessage: "I am furious, this is a scam" }))).toBe("Customer is unhappy or has raised a complaint.");
  });

  it("explains a missing answer from the knowledge base", () => {
    const result = decide({ answer: "", customerMessage: "Can you explain your warranty terms?" });
    expect(reasonOf(result)).toBe("AI found no reliable answer for this question in the company knowledge.");
  });

  it("explains a private tax document request", () => {
    expect(reasonOf(decide({ customerMessage: "Please send me my tax return PDF" }))).toBe("Customer asked for a private tax filing or return document.");
  });
});

describe("handoff reasons for voice notes", () => {
  const transcript = "Peace be upon you, I need help with my Income Tax Return filing and the invoice you sent.";

  it("names the topic and quotes the voice note when the AI provider fails", () => {
    const reason = reasonOf(decide({ providerFailed: true, customerMessage: transcript, inboundType: "audio" }));
    expect(reason).toContain("Customer sent a voice message about tax return filing.");
    expect(reason).toContain('They said: "Peace be upon you');
    expect(reason).toContain("could not process it right now");
    expect(reason).not.toContain("this message right now");
  });

  it("explains a knowledge gap for a voice note", () => {
    const reason = reasonOf(decide({ answer: "", customerMessage: "Can you explain your warranty terms?", inboundType: "audio" }));
    expect(reason).toContain("Customer sent a voice message.");
    expect(reason).toContain("warranty terms");
    expect(reason).toContain("company knowledge");
  });

  it("keeps the original cause for other handoffs and shortens long transcripts", () => {
    const long = `I want to speak to a human. ${"blah ".repeat(80)}`;
    const reason = reasonOf(decide({ customerMessage: long, inboundType: "voice" }));
    expect(reason).toContain("Customer asked to speak with a person.");
    expect(reason).toContain("…");
    expect(reason.length).toBeLessThan(320);
  });

  it("leaves text conversations unchanged", () => {
    expect(reasonOf(decide({ providerFailed: true, customerMessage: transcript, inboundType: "text" })))
      .toBe("AI could not process this message right now. Customer is waiting for a reply.");
  });

  it("detects common voice topics and returns null when unclear", () => {
    expect(describeVoiceTopic("please send me my NTN registration")).toBe("NTN / FBR registration");
    expect(describeVoiceTopic("what is the balance on my account")).toBe("a payment");
    expect(describeVoiceTopic("hello how are you")).toBeNull();
  });
});

describe("voice handoff reasons stay valid for the WhatsApp handoff template", () => {
  const nasty = [
    "Salam,\n\nmujhe tax return filing karwani hai\t\tplease\r\n   call   back    now",
    "اسلام علیکم میرا انکم ٹیکس ریٹرن فائل کرنا ہے ".repeat(20),
    'He said "pay me" & <b>bold</b> {{handoff_reason}} {{1}} \\ end',
    "word ".repeat(200),
  ];

  it("never contains newlines, tabs, 5+ spaces or empty text, and has bounded length", () => {
    for (const customerMessage of nasty) {
      for (const providerFailed of [true, false]) {
        const result = decide({ customerMessage, inboundType: "audio", providerFailed, answer: "" });
        if (result.kind !== "handoff") continue;
        expect(result.reason).not.toMatch(/[\n\r\t]/);
        expect(result.reason).not.toMatch(/ {5,}/);
        expect(result.reason.trim().length).toBeGreaterThan(10);
        expect(result.reason.length).toBeLessThan(400);
      }
    }
  });

  it("produces a valid Meta template body parameter", () => {
    const result = decide({ customerMessage: nasty[0]!, inboundType: "audio", providerFailed: true });
    const reason = reasonOf(result);
    const payload = buildAiHandoffPayload({ to: "923001234567", templateName: "erp_ai_handoff", contactName: "Sana", customerName: "Ammar", reason });
    const body = JSON.stringify(payload);
    expect(JSON.parse(body)).toBeTruthy();
    const param = sanitizeTemplateText(reason, "Needs a human response");
    expect(param).not.toMatch(/[\n\r\t]| {5,}/);
    expect(param.length).toBeGreaterThan(0);
  });
});
