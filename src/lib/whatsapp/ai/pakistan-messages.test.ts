import { describe, expect, it } from "vitest";
import { classifyFastPath, decideAutoReply, detectCustomerLanguage, resolveCustomerLanguage } from "./core";

/** Realistic Pakistani customer messages: Roman Urdu, Urdu script, texting shorthand, honorifics, local payment channels. */

function decide(customerMessage: string, overrides: Partial<Parameters<typeof decideAutoReply>[0]> = {}) {
  return decideAutoReply({
    customerMessage,
    history: [],
    hits: [],
    confidence: null,
    answer: null,
    language: null,
    windowOpen: true,
    paused: false,
    enabled: true,
    inboundType: "text",
    ...overrides,
  });
}

function reply(customerMessage: string, overrides: Partial<Parameters<typeof decideAutoReply>[0]> = {}) {
  const result = decide(customerMessage, overrides);
  if (result.kind !== "answer") throw new Error(`expected an answer for "${customerMessage}", got ${result.kind}${result.kind === "handoff" ? ` (${result.code})` : ""}`);
  return result;
}

const SILENT = [
  "Ok sir", "Ok bhai", "Ok ji", "Ji sir", "G", "Jee", "ji theek hai", "Theek hai sir", "Theek hai bhai jaan",
  "جی ٹھیک ہے", "اوکے سر", "ٹھیک ہے جناب", "Allah hafiz", "Khuda hafiz", "اللہ حافظ", "Mashallah", "Inshallah", "Alhamdulillah",
  "Ameen", "Walaikum assalam", "Wa alaikum assalam", "وعلیکم السلام", "Okkk", "ok ok", "Samajh gaya", "Bye", "Good night", "🙏", "👍🏻",
];

describe("Pakistani acknowledgements and farewells stay silent", () => {
  it.each(SILENT)("%s", (message) => {
    expect(decide(message, { providerFailed: true })).toMatchObject({ kind: "skip", reason: "acknowledgement" });
  });
});

describe("thanks in every style gets a short reply in the customer's language", () => {
  it.each([
    ["Thanks bhai", /koi baat nahi|welcome/i],
    ["Shukriya sir", /koi baat nahi/i],
    ["Bohat shukriya", /koi baat nahi/i],
    ["Bahut bahut shukriya", /koi baat nahi/i],
    ["Meharbani", /koi baat nahi/i],
    ["JazakAllah", /koi baat nahi/i],
    ["Jazak Allah Khair", /koi baat nahi/i],
    ["thankssss", /welcome/i],
    ["Thank you so much sir", /welcome/i],
    ["شکریہ جناب", /کوئی بات نہیں/],
    ["بہت شکریہ", /کوئی بات نہیں/],
    ["جزاک اللہ", /کوئی بات نہیں/],
  ])("%s", (message, expected) => {
    expect(reply(message, { providerFailed: true }).answer).toMatch(expected);
  });
});

describe("greetings, including the Islamic greeting in every spelling", () => {
  it.each([
    "Assalamualaikum", "Assalam o alaikum", "Assalam-o-Alaikum", "Assalamu alaikum", "AOA", "Aoa sir", "Salam", "Salam sir", "Salaam bhai",
    "السلام علیکم", "السلام علیکم و رحمۃ اللہ", "Hello sir", "Hi bhai", "Hiii", "Good morning", "Hey",
  ])("answers %s with a greeting, not 'Sorry, I'm not sure…'", (message) => {
    const text = reply(message).answer;
    expect(text).not.toMatch(/not sure I understood|samajh nahi saka|سمجھ نہیں سکا/);
    expect(text).toMatch(/help|madad|مدد/i);
  });

  it("answers the Islamic greeting with 'Walaikum assalam', not by repeating the greeting", () => {
    expect(reply("Assalamualaikum").answer).toMatch(/^Walaikum assalam/i);
    expect(reply("السلام علیکم").answer).toMatch(/^وعلیکم السلام/);
  });
});

describe("a payment that was already made is never answered with 'please pay by the due date'", () => {
  it.each([
    "Payment sent", "Amount transferred", "Paid", "Payment done", "Payment done ✅", "Already paid", "Money sent",
    "I have deposited the money, I have deposited it in the bank, and I have the FBR invoice with me",
    "I have transferred the money to your bank account",
    "The payment has been deposited in the bank",
    "payment kar diya hai", "payment kr di", "Easypaisa se payment kar di", "JazzCash se paise bhej diye", "paise bhej diye", "ho gayi payment",
    "transfer kar dia", "Raast se payment kar di hai", "bill pay kar diya", "ادائیگی کر دی ہے", "میں نے پیسے بھیج دیے", "میں نے بینک میں پیسے جمع کروا دیے ہیں",
  ])("%s", (message) => {
    const text = reply(message, { bankDetails: "Bank: MCB. Account: 123" }).answer;
    expect(text).toMatch(/thank|shukriya|شکریہ/i);
    expect(text).not.toMatch(/due date|due-date|آخری تاریخ|Account: 123/);
  });
});

describe("a promise to pay later gets the polite reminder, in Roman Urdu too", () => {
  it.each([
    "kal payment kar dunga", "Inshallah kal tak payment kar doon ga", "salary aane par payment kar dunga", "kal tak payment ho jayegi",
    "Payment kal bhej dungi", "bhej dunga jaldi", "I'll pay on Friday", "Will clear the dues tomorrow", "کل ادائیگی کر دوں گا",
  ])("%s", (message) => {
    const text = reply(message, { bankDetails: "Bank: MCB. Account: 123" }).answer;
    expect(text).toMatch(/due date|آخری تاریخ/i);
    expect(text).not.toMatch(/Account: 123/);
  });

  it("answers a Roman Urdu promise in Roman Urdu", () => {
    expect(reply("kal payment kar dunga").answer).toMatch(/Bataane ka shukriya/);
  });
});

describe("questions about the customer's own account reach a person, in any language", () => {
  it.each([
    "Another invoice is pending. Please check\nCustomer name: Sharafat Ali.",
    "What is my outstanding balance?",
    "How much do I owe?",
    "Please send my statement",
    "kitna baqaya hai", "mera balance kitna hai", "bill kitna hai", "mera invoice nahi mila", "bill nahi aaya", "statement chahiye", "invoice bhej do",
    "payment nahi mili", "mere paise nahi pohanche", "payment show nahi ho rahi", "ek aur invoice pending hai, check karein", "mera hisab check karein",
    "بقایا کتنا ہے", "میرا بل نہیں ملا", "انوائس بھیج دیں", "ادائیگی نہیں ملی",
  ])("%s", (message) => {
    expect(decide(message)).toMatchObject({ kind: "handoff", code: "account_question" });
  });
});

describe("receipts: shared proof is acknowledged, a request for one is not", () => {
  it.each(["Slip bhej di", "ye lo slip", "Receipt attached", "Askari Receipt", "Transaction ID 774512", "رسید", "ٹرانزیکشن آئی ڈی 774512", "Ref COL-0037 and COL-0038."])(
    "acknowledges %s",
    (message) => {
      expect(reply(message).answer).toMatch(/noted|note kar liya|نوٹ کر لیا/i);
    },
  );

  it.each(["Receipt please", "slip bhejo", "receipt chahiye", "plz send receipt", "رسید بھیجیں", "Receipt do", "slip kahan hai?"])(
    "does not tell someone who asks for %s that it was 'noted'",
    (message) => {
      const result = decide(message);
      expect(result.kind === "answer" ? result.answer : "").not.toMatch(/noted|note kar liya|نوٹ کر لیا/i);
    },
  );
});

describe("neutral Urdu words do not look like a complaint", () => {
  it.each(["واپس کال کرتا ہوں", "میں واپس آتا ہوں", "main wapis call karta hun"])("%s is not a handoff", (message) => {
    expect(decide(message).kind).not.toBe("handoff");
  });

  it.each(["پیسے واپس کریں", "mere paise wapis karo", "I want a refund"])("%s is still a complaint handoff", (message) => {
    expect(decide(message)).toMatchObject({ kind: "handoff", code: "frustration" });
  });
});

describe("asking for a person in Roman Urdu", () => {
  it.each(["manager se baat karwao", "kisi se baat karwa dein", "mujhe call karein", "owner se baat karni hai", "مجھے مینیجر سے بات کرنی ہے"])("%s", (message) => {
    expect(decide(message)).toMatchObject({ kind: "handoff", code: "asks_human" });
  });
});

describe("language follows the customer", () => {
  it.each([
    ["kal payment kar dunga", "ur"],
    ["abhi bhejta hun", "ur"],
    ["Ok bhai", "ur"],
    ["bill nahi aaya", "ur"],
    ["mujhe invoice chahiye", "ur"],
    ["aap ki services kya hain?", "ur"],
    ["ap ka bht shukriya", "ur"],
    ["Another invoice is pending. Please check Customer name: Sharafat Ali.", "en"],
    ["Askari Receipt", "en"],
    ["Khaleeq Hussain sent the payment", "en"],
    ["Are you a chatbot or a human?", "en"],
    ["میں ٹھیک ہوں", "ur-ar"],
  ])("%s is detected as %s", (message, expected) => {
    expect(detectCustomerLanguage(message)).toBe(expected);
  });

  it("answers a short 'Thanks' in Roman Urdu when the customer has been writing Roman Urdu", () => {
    const history = [
      { direction: "inbound", text: "kal payment kar dunga" },
      { direction: "outbound", text: "Bataane ka shukriya." },
      { direction: "inbound", text: "Thanks" },
    ];
    expect(resolveCustomerLanguage("Thanks", history, "en")).toBe("ur");
    expect(reply("Thanks", { history }).answer).toMatch(/Koi baat nahi/);
  });

  it("answers a captionless slip in Roman Urdu when the conversation is in Roman Urdu", () => {
    const history = [{ direction: "inbound", text: "slip bhej raha hun" }];
    const result = decide("", { unsupported: true, inboundType: "image", history });
    expect(result).toMatchObject({ kind: "answer", language: "ur" });
    if (result.kind === "answer") expect(result.answer).toMatch(/note kar liya/);
  });

  it("stays in English for an English conversation", () => {
    const history = [{ direction: "inbound", text: "Please check my invoice" }];
    expect(resolveCustomerLanguage("Thanks", history, "en")).toBe("en");
  });
});

describe("normal questions still reach the model path", () => {
  it.each([
    "Aap ki services kya hain?",
    "Mujhe tax return file karwani hai",
    "What are your office timings?",
    "Aap kahan par hain?",
  ])("%s is not swallowed by a fast path", (message) => {
    expect(classifyFastPath(message)).toBeNull();
  });
});

describe("service questions for a tax and accounting firm are not account questions or document requests", () => {
  it.each([
    "Sales tax return kab file karna hota hai?",
    "How do I file my tax return?",
    "I need to file my income tax return",
    "Mujhe tax return file karwana hai",
    "Do you prepare tax returns for companies?",
    "Balance sheet banwani hai",
    "Financial statements prepare karwane hain",
    "Do you make balance sheets?",
    "Bank statement ke saath kya documents chahiye?",
    "Income statement kaise banta hai?",
  ])("%s goes to the model, not to a person", (message) => {
    const result = decide(message);
    expect(result.kind).not.toBe("handoff");
  });

  it.each([
    "Please send me my tax return PDF",
    "mera tax return ki copy bhejo",
    "I want a copy of my filed tax return",
    "میرے ٹیکس ریٹرن کی کاپی بھیجیں",
  ])("%s still needs a person (a private filed document)", (message) => {
    expect(decide(message)).toMatchObject({ kind: "handoff", code: "asks_human" });
  });

  it("does not send our bank details to someone who wants to open their own bank account", () => {
    for (const message of ["Bank account khulwana hai company ka", "I want to open a bank account for my company", "Company register karwani hai, bank account bhi"]) {
      const result = decide(message, { bankDetails: "Bank: MCB. Account: 123" });
      expect(result.kind === "answer" ? result.answer : "").not.toMatch(/Account: 123/);
    }
  });

  it("still sends bank details when asked for them", () => {
    for (const message of ["Can you share the bank details?", "bank details do", "payment kahan bhejni hai? account number batao"]) {
      expect(reply(message, { bankDetails: "Bank: MCB. Account: 123" }).answer).toMatch(/Account: 123/);
    }
  });
});

describe("known customer balance inquiries reply in English, Roman Urdu, and Urdu script", () => {
  const knownAccount = {
    knownCustomer: true,
    customerName: "Syed Bilal Shah",
    openInvoices: [{ invoiceNo: "RCV-2026-000009", amountTotal: 50_000, amountPaid: 0, outstanding: 50_000, dueDate: null }],
  };

  it("answers English, Roman Urdu, and Urdu balance questions from open invoices", () => {
    const en = reply("what is my due balance", { customerAccount: knownAccount });
    expect(en.language).toBe("en");
    expect(en.answer).toContain("PKR 50,000");
    expect(en.answer).toContain("RCV-2026-000009");

    const ur = reply("kitna baqaya hai", { customerAccount: knownAccount });
    expect(ur.language).toBe("ur");
    expect(ur.answer).toContain("PKR 50,000");
    expect(ur.answer).toContain("RCV-2026-000009");
    expect(ur.answer).toMatch(/Assalam-o-Alaikum/);

    const urWithBank = reply("mera balance kitna hai aur bank details bhej dein", {
      customerAccount: knownAccount,
      bankDetails: "Bank: Meezan Bank\nIBAN: PK00MEZN0000000000000001",
    });
    expect(urWithBank.language).toBe("ur");
    expect(urWithBank.answer).toContain("PKR 50,000");
    expect(urWithBank.answer).toContain("PK00MEZN0000000000000001");

    const urAr = reply("بقایا کتنا ہے", { customerAccount: knownAccount });
    expect(urAr.language).toBe("ur-ar");
    expect(urAr.answer).toContain("PKR 50,000");
    expect(urAr.answer).toContain("RCV-2026-000009");

    const urArWithPay = reply("بقایا کتنا ہے اور ادائیگی کیسے کرنی ہے؟", {
      customerAccount: knownAccount,
      bankDetails: "Bank: Meezan Bank",
    });
    expect(urArWithPay.language).toBe("ur-ar");
    expect(urArWithPay.answer).toContain("PKR 50,000");
    expect(urArWithPay.answer).toContain("Meezan Bank");
  });

  it("handles informal Roman Urdu spellings like 'maynay kitnay pysay dynay han?' and remaining-balance phrases", () => {
    expect(detectCustomerLanguage("maynay kitnay pysay dynay han?")).toBe("ur");
    expect(classifyFastPath("maynay kitnay pysay dynay han?")).toBe("balance_inquiry");

    const informal = reply("maynay kitnay pysay dynay han?", { customerAccount: knownAccount });
    expect(informal.language).toBe("ur");
    expect(informal.answer).toContain("Assalam-o-Alaikum Syed Bilal Shah");
    expect(informal.answer).toContain("PKR 50,000");
    expect(informal.answer).toContain("RCV-2026-000009");

    for (const msg of ["what my pending?", "kitna reh gaya", "kitna rehta hai", "baqaya?"]) {
      const res = reply(msg, { customerAccount: knownAccount });
      expect(res.answer).toContain("PKR 50,000");
      expect(res.answer).toContain("RCV-2026-000009");
    }
  });

  it("keeps service pricing, due dates, already-paid, and payment promises out of balance_inquiry", () => {
    expect(classifyFastPath("What is the due date for sales tax return?")).toBeNull();
    expect(classifyFastPath("Sales tax return ki last date kya hai?")).toBeNull();
    expect(classifyFastPath("tax return filing ke kitne paise")).toBeNull();
    expect(classifyFastPath("Balance sheet banwani hai")).toBeNull();
    expect(classifyFastPath("I already paid my due balance")).toBe("payment_sent");
    expect(classifyFastPath("I will pay the pending amount tomorrow")).toBe("payment_promise");
    expect(classifyFastPath("My pending amount is wrong")).toBe("account_question");
  });

  it("answers Roman Urdu and Urdu script due-date inquiries in the customer's language", () => {
    const datedAccount = {
      knownCustomer: true,
      customerName: "Muhammad Iftikhar Mughal",
      openInvoices: [{ invoiceNo: "COL-0136", amountTotal: 100_000, amountPaid: 0, outstanding: 100_000, dueDate: "2026-11-13" }],
    };

    for (const msg of ["due date kya hai?", "payment kab tak karni hai?", "pysay kab tak dynay han?"]) {
      expect(classifyFastPath(msg)).toBe("due_date_inquiry");
      const res = reply(msg, { customerAccount: datedAccount });
      expect(res.language).toBe("ur");
      expect(res.answer).toContain("Assalam-o-Alaikum Muhammad Iftikhar Mughal");
      expect(res.answer).toContain("COL-0136");
      expect(res.answer).toContain("13 Nov 2026");
    }

    for (const msg of ["آخری تاریخ کیا ہے؟", "ادائیگی کب تک کرنی ہے؟"]) {
      expect(classifyFastPath(msg)).toBe("due_date_inquiry");
      const res = reply(msg, { customerAccount: datedAccount });
      expect(res.language).toBe("ur-ar");
      expect(res.answer).toContain("COL-0136");
      expect(res.answer).toContain("13 Nov 2026");
    }
  });

  it("still hands off true human-needed account issues even when customerAccount is provided", () => {
    for (const msg of [
      "Another invoice is pending. Please check",
      "Please send my statement",
      "mera invoice nahi mila",
      "bill nahi aaya",
      "statement chahiye",
      "invoice bhej do",
      "payment nahi mili",
      "mere paise nahi pohanche",
      "payment show nahi ho rahi",
      "ek aur invoice pending hai, check karein",
      "mera hisab check karein",
      "میرا بل نہیں ملا",
      "انوائس بھیج دیں",
      "ادائیگی نہیں ملی",
    ]) {
      expect(decide(msg, { customerAccount: knownAccount })).toMatchObject({ kind: "handoff", code: "account_question" });
    }
  });
});
