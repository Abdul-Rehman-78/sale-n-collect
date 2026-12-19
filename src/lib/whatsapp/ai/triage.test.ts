import { describe, expect, it } from "vitest";
import { decideAutoReply } from "./core";

/** Replays the real inbox conversations that were wrongly handed off or answered with "Sorry, I'm not sure…". */

const NO_KNOWLEDGE = { hits: [] as never[], confidence: null, answer: null };
const CLARIFY = "Sorry, I’m not sure I understood that fully. Could you please clarify what you need?";

function decide(overrides: Partial<Parameters<typeof decideAutoReply>[0]> = {}) {
  return decideAutoReply({
    customerMessage: "",
    history: [],
    ...NO_KNOWLEDGE,
    language: null,
    windowOpen: true,
    paused: false,
    enabled: true,
    ...overrides,
  });
}

function answerOf(result: ReturnType<typeof decideAutoReply>) {
  if (result.kind !== "answer") throw new Error(`expected answer, got ${result.kind}${result.kind === "handoff" ? `: ${result.reason}` : ""}`);
  return result.answer;
}

describe("acknowledgements never trigger a handoff", () => {
  it.each(["Okay", "Ok", "ok", "Okay.", "OK!", "Noted", "Got it", "theek hai", "Acha", "جی", "ٹھیک ہے", "👍", "Alright", "Understood"])(
    "stays silent on a bare %s, even if the AI provider is down",
    (customerMessage) => {
      expect(decide({ customerMessage, providerFailed: true })).toMatchObject({ kind: "skip", reason: "acknowledgement" });
    },
  );

  it.each([
    ["Thanks", /you’re welcome/i],
    ["Thank you so much", /you’re welcome/i],
    ["ok thanks", /you’re welcome/i],
    ["Shukriya", /koi baat nahi/i],
    ["شکریہ", /کوئی بات نہیں/],
  ])("answers thanks (%s) briefly", (customerMessage, expected) => {
    expect(answerOf(decide({ customerMessage, providerFailed: true }))).toMatch(expected);
  });
});

describe("media without text", () => {
  it.each(["image", "document"])("softly acknowledges a captionless %s (a payment slip) instead of handing off", (inboundType) => {
    const text = answerOf(decide({ customerMessage: "", unsupported: true, inboundType }));
    expect(text).toMatch(/noted/i);
    expect(text).not.toMatch(/not sure I understood/i);
  });

  it("stays silent on a sticker", () => {
    expect(decide({ customerMessage: "Unsupported message (sticker)", unsupported: true, inboundType: "sticker" })).toMatchObject({ kind: "skip" });
  });

  it.each(["audio", "video", "location", "contacts"])("still hands a %s to a person, because the AI cannot read it", (inboundType) => {
    expect(decide({ customerMessage: "", unsupported: true, inboundType })).toMatchObject({ kind: "handoff", code: "unsupported_content" });
  });
});

describe("payment references and receipts", () => {
  it.each(["Ref COL-0037 and COL-0038.", "Askari Receipt", "Receipt attached", "Transaction ID 774512", "slip"])(
    "softly acknowledges %s",
    (customerMessage) => {
      const text = answerOf(decide({ customerMessage, providerFailed: true }));
      expect(text).toMatch(/noted/i);
    },
  );

  it("does not mistake a request for bank details for a payment reference", () => {
    const result = decide({ customerMessage: "Please send me the bank details to make payment" });
    expect(result.kind === "answer" ? result.answer : "").not.toMatch(/noted/i);
  });

  it("does not hand off a promise to pay, and does not send bank details for it", () => {
    for (const customerMessage of ["I will pay tomorrow", "I'll send the payment soon", "I will pay the pending invoice tomorrow"]) {
      const result = decide({ customerMessage, bankDetails: "Bank: MCB. Account: 123" });
      const text = answerOf(result);
      expect(text).not.toMatch(/Account: 123/);
      expect(text).toMatch(/due date/i);
    }
  });
});

describe("questions about the customer's own account need a person", () => {
  it("hands off 'Another invoice is pending. Please check Customer name: Sharafat Ali.'", () => {
    const result = decide({ customerMessage: "Another invoice is pending. Please check\nCustomer name: Sharafat Ali." });
    expect(result).toMatchObject({ kind: "handoff", code: "account_question" });
    if (result.kind === "handoff") expect(result.reason).toMatch(/invoice|account/i);
  });

  it.each([
    "My payment has not been received on your side?",
    "Invoice COL-0042 is wrong, please check",
    "The invoice shows unpaid but I paid it last week",
  ])("hands off: %s", (customerMessage) => {
    expect(decide({ customerMessage }).kind).toBe("handoff");
  });

  it("does not hand off 'I have paid' (that is an acknowledgement)", () => {
    expect(answerOf(decide({ customerMessage: "I have already paid the invoice" }))).toMatch(/thank you/i);
  });
});

describe("questions about the bot", () => {
  it("answers 'Are you a chatbot or a human?' honestly without a handoff", () => {
    const text = answerOf(decide({ customerMessage: "Are you a chatbot or a human?" }));
    expect(text).toMatch(/virtual assistant/i);
    expect(text).toMatch(/team member/i);
  });

  it("still hands off when the customer actually asks for a person", () => {
    expect(decide({ customerMessage: "I want to talk to a human" })).toMatchObject({ kind: "handoff", code: "asks_human" });
  });
});

describe("unclear messages", () => {
  it("clarifies once", () => {
    expect(answerOf(decide({ customerMessage: "What about the other thing?", history: [{ direction: "inbound", text: "What about the other thing?" }] }))).toBe(CLARIFY);
  });

  it("escalates instead of repeating the same clarifying question", () => {
    const result = decide({
      customerMessage: "The thing from before",
      history: [
        { direction: "inbound", text: "What about the other thing?" },
        { direction: "outbound", text: CLARIFY },
        { direction: "inbound", text: "The thing from before" },
      ],
    });
    expect(result).toMatchObject({ kind: "handoff", code: "confusion" });
  });
});

describe("the model's own judgement is honoured", () => {
  it("hands off with the model's reason when it asks for a person", () => {
    const result = decide({ customerMessage: "Can I get a discount on the annual plan?", modelWantsHandoff: true, modelHandoffReason: "Customer is asking for a discount." });
    expect(result).toMatchObject({ kind: "handoff", reason: "Customer is asking for a discount." });
  });

  it("falls back to a clarifying question when the model asks for a handoff but gives no reason", () => {
    expect(answerOf(decide({ customerMessage: "Hmm what about it", modelWantsHandoff: true, modelHandoffReason: "" }))).toBe(CLARIFY);
  });

  it("softly acknowledges when the model classifies the message as an acknowledgement of shared info", () => {
    expect(answerOf(decide({ customerMessage: "Here is the transfer confirmation from my accountant", modelWantsAck: true }))).toMatch(/noted/i);
  });

  it("ignores the model's 'unsupported' flag for a normal text message", () => {
    const result = decide({ customerMessage: "Do you open on Sunday?", unsupported: true, inboundType: "text" });
    expect(result.kind).not.toBe("handoff");
  });
});

describe("ordinary messages are not swallowed by the fast paths", () => {
  it.each([
    "What services do you offer?",
    "Okay, what are your opening hours?",
    "Can you send the invoice copy?",
    "Please send me the receipt for last month",
    "Thanks, but I also need the bank details",
    "Do you have a slip for this?",
  ])("%s reaches the normal path", (customerMessage) => {
    const result = decide({ customerMessage, hits: [], providerFailed: false });
    expect(result.kind === "skip" ? result.reason : "").not.toBe("acknowledgement");
    expect(result.kind === "answer" ? result.answer : "").not.toMatch(/noted|you’re welcome/i);
  });

  it("treats a bare 'yes' as an answer to the AI's question, not an acknowledgement", () => {
    const result = decide({
      customerMessage: "yes",
      history: [{ direction: "outbound", text: "Which service would you like to know more about?" }, { direction: "inbound", text: "yes" }],
    });
    expect(result).not.toMatchObject({ kind: "skip", reason: "acknowledgement" });
  });

  it("treats a bare 'yes' as an acknowledgement when the AI did not ask a question", () => {
    const result = decide({ customerMessage: "yes", history: [{ direction: "outbound", text: "We have noted your payment." }, { direction: "inbound", text: "yes" }] });
    expect(result).toMatchObject({ kind: "skip", reason: "acknowledgement" });
  });
});

describe("a reaction is never a message", () => {
  it.each([
    ["Unsupported message (reaction)", "reaction"],
    ["Unsupported message (reaction)", undefined],
    ["", "reaction"],
    ["👍", "reaction"],
  ])("stays silent and does not hand off for %j (type %s)", (customerMessage, inboundType) => {
    expect(decide({ customerMessage, unsupported: true, inboundType })).toMatchObject({ kind: "skip", reason: "reaction" });
  });

  it("stays silent even when the reply window has closed", () => {
    expect(decide({ customerMessage: "", inboundType: "reaction", windowOpen: false })).toMatchObject({ kind: "skip", reason: "reaction" });
  });
});
