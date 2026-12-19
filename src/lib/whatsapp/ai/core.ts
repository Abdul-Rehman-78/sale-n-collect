export type AiHandoffCode =
  | "asks_human"
  | "frustration"
  | "confusion"
  | "message_threshold"
  | "low_confidence"
  | "low_retrieval_coverage"
  | "unsupported_content"
  | "provider_failure"
  | "policy_violation"
  /** The customer asked about their own invoice, balance or payment. Only a person can check that. */
  | "account_question"
  /** The AI judged that the message needs a person (discount, dispute, commitment) and said why. */
  | "needs_person";

import { classifyFastPath, detectCustomerLanguage, isContextualAmountFollowUp, isPaymentSentAcknowledgement, normalizeApostrophes, resolveCustomerLanguage, type CustomerLanguage, type FastPath } from "./customer-text";

export { classifyFastPath, detectCustomerLanguage, isContextualAmountFollowUp, isPaymentSentAcknowledgement, resolveCustomerLanguage };
export type { CustomerLanguage, FastPath };

export type KnowledgeSource = {
  documentId: string;
  revisionId: string;
  chunkId: string;
  title: string;
  excerpt: string;
  score: number;
};

export type AutoReplyDecision =
  | { kind: "answer"; answer: string; language: string; confidence: number; sources: KnowledgeSource[] }
  | { kind: "handoff"; reason: string; code: AiHandoffCode; confidence: number | null; sources: KnowledgeSource[] }
  | { kind: "skip"; reason: string };

export const DEFAULT_AI_BEHAVIOR = {
  tone: "friendly" as "friendly" | "professional" | "casual" | "formal",
  defaultLanguage: "en" as "en" | "ur" | "ur-ar",
  confidenceThreshold: 0.7,
  retrievalCoverageThreshold: 0.35,
  maxReplyChars: 900,
  longThreadMessageThreshold: 12,
  noPricing: false,
  blockedTopics: [] as string[],
  instructions: "",
  handoffTemplateName: "erp_ai_handoff",
  handoffTemplateLanguage: "en",
  notificationEmails: [] as string[],
  voiceTranscriptionEnabled: true,
  paymentReceiptMode: "assist_confirm" as "off" | "assist_confirm" | "auto_record",
  paymentReceiptAutoConfidence: 0.9,
  handoffSuggestionsEnabled: true,
};

export type AiBehavior = typeof DEFAULT_AI_BEHAVIOR;

export type CustomerBalanceItem = {
  invoiceNo: string;
  amountTotal: number;
  amountPaid: number;
  outstanding: number;
  dueDate: string | null;
  status?: string;
};

export type CustomerAccountBalance = {
  knownCustomer: boolean;
  customerName?: string | null;
  openInvoices: CustomerBalanceItem[];
};

export function toCustomerBalanceItem(candidate: {
  referenceNo: string;
  latestInvoiceNo?: string | null;
  amountTotal: number;
  amountPaid: number;
  outstanding: number;
  dueDate: string | null;
  status?: string;
}): CustomerBalanceItem {
  return {
    invoiceNo: candidate.latestInvoiceNo?.trim() || candidate.referenceNo.trim() || "Open invoice",
    amountTotal: candidate.amountTotal,
    amountPaid: candidate.amountPaid,
    outstanding: candidate.outstanding,
    dueDate: candidate.dueDate,
    status: candidate.status,
  };
}

export function boundReplyHistory(history: Array<{ direction: string; text: string }>, maxChars = 8_000) {
  const recent = history.slice(-12);
  const bounded: Array<{ direction: string; text: string }> = [];
  let used = 0;
  for (let index = recent.length - 1; index >= 0; index--) {
    const item = recent[index]!;
    const text = item.text.slice(0, maxChars);
    if (used + text.length > maxChars) break;
    bounded.push({ direction: item.direction, text });
    used += text.length;
  }
  return bounded.reverse();
}

const ASK_HUMAN = /\b(talk|speak|connect|transfer)\s+(to|with)\s+(a\s+|an\s+|the\s+)?(human|person|agent|representative|staff|team)|\b(human|real person|agent)\s+please\b|\bcall me\b|\bcustomer service\b|کسی انسان|انسان سے بات|آدمی سے بات|agent سے بات|insan se baat|kisi insan|customer service|\b(?:call|phone|fon)\s+(?:kar(?:o|en|ein|na)|kr(?:o|en)|do)\b|\b(?:manager|owner|malik|admin|staff|team|boss|sahab|bande|banda|insan)\s+se\s+(?:baat|bat|bolo|rabta|raabta)|\b(?:baat|bat)\s+karwa\w*|\brabta\s+karwa|(?:مینیجر|مالک|اسٹاف|ٹیم)\s+سے\s+بات|کال\s+کر(?:یں|و)|فون\s+کر(?:یں|و)/i;
/**
 * A request for a private filed tax document needs all three: a tax-filing term, a request cue, and a document noun.
 * Asking HOW to file, or whether the firm prepares returns, is a sales question and must not reach a person.
 */
const TAX_FILING_TERM = /\btax(?:es)?\s+(?:returns?|filings?|pdfs?|documents?|records?|statements?)\b|\b(?:officially\s+)?filed\s+(?:final\s+)?tax(?:es)?\b|\bfinal\s+tax(?:es)?\b|ٹیکس\s*(?:ریٹرن|ریٹرنز|گوشوارے|گوشوارہ)/i;
const DOCUMENT_REQUEST_CUE = /\b(?:send|share|give|provide|forward|e-?mail|mail|bhej\w*|dedo|de\s?do|dein|chahiye|chahie|need|want)\b|مجھے|چاہیے|چاہئے|بھیج/i;
const FILED_DOCUMENT_NOUN = /\b(?:pdfs?|copy|copies|documents?|certificates?|records?|proof|kapi|officially\s+filed|final\s+tax(?:es)?|filed\s+(?:tax\s+)?returns?)\b|کاپی|ریکارڈ|سرٹیفکیٹ|دستاویز/i;
const FRUSTRATION = /\b(frustrated|angry|furious|upset|terrible|awful|scam|unacceptable|complaint|complain|refund|sue|cancel this|ridiculous|useless)\b|غصہ|ناراض|شکایت|(?:پیسے|رقم|ادائیگی)\s*واپس|فراڈ|دھوکہ|بکواس|pareshan|shikayat|ghussa|fraud|dhoka|dhokha|bakwas|(?:paise|raqam|payment)\s+wapis|wapis\s+karo/i;
const CONFUSION = /\b(i don't understand|i do not understand|confused|not clear|unclear|doesn't make sense|what do you mean)\b|سمجھ نہیں|واضح نہیں|samajh nahi|wazeh nahi/i;
const DOCUMENT_REQUEST = /\b(?:send|share|give|provide|need|want|forward)\b.{0,60}\b(?:document|documents|pdf|file|files|statement|records|certificate|tax return|invoice copy)\b|\b(?:document|documents|pdf|file|files|statement|records|certificate|tax return|invoice copy)\b.{0,60}\b(?:send|share|give|provide|need|want|forward)\b/i;
const SENSITIVE_CLAIM = /\b(guarantee[ds]?|promise[ds]?|legally required|refund approved|credit card|cvv|password|otp|wire transfer)\b/i;
const BANK_OR_PAYMENT_REQUEST = /\b(?:bank|account|iban|payment|pay|paid|paying|transfer|deposit|dues)\b|ادائیگی|بینک|اکاؤنٹ|پیسے|bank ki tafseel|account ki tafseel|payment kar|paise/i;
const SERVICE_INQUIRY = /\b(?:(?:kya|kaun\s?si|kon\s?si)\s+services?|services?\s+(?:kya|kaun|konsi|kon\s?si)|aap\s+kya\s+(?:kaam\s+)?karte|kya\s+kaam\s+karte|services?|what else do you (?:offer|provide)|what do you (?:offer|provide)|what can you help me with|what kind of work do you do|what do you do)\b/i;

function byLanguage(language: CustomerLanguage, en: string, ur: string, urAr: string) {
  return language === "ur-ar" ? urAr : language === "ur" ? ur : en;
}

function softAcknowledgement(language: CustomerLanguage) {
  return byLanguage(language,
    "Thank you for sharing this. We’ve noted it.",
    "Shukriya, aap ne yeh share kiya. Hum ne note kar liya hai.",
    "شکریہ، آپ نے یہ شیئر کیا۔ ہم نے نوٹ کر لیا ہے۔");
}

function thanksReply(language: CustomerLanguage) {
  return byLanguage(language,
    "You’re welcome! Let us know if you need anything else.",
    "Koi baat nahi! Kisi aur cheez ki zaroorat ho to zaroor batayein.",
    "کوئی بات نہیں! کسی اور چیز کی ضرورت ہو تو ضرور بتائیں۔");
}

function botQuestionReply(language: CustomerLanguage) {
  return byLanguage(language,
    "I’m the company’s virtual assistant. If you’d like to speak with a team member, just say so and I’ll bring one in.",
    "Main company ka virtual assistant hoon. Agar aap team ke kisi member se baat karna chahte hain to bata dein, main unhein shamil kar doon ga.",
    "میں کمپنی کا ورچوئل اسسٹنٹ ہوں۔ اگر آپ ٹیم کے کسی رکن سے بات کرنا چاہتے ہیں تو بتا دیں، میں انہیں شامل کر دوں گا۔");
}

function paymentPromiseReply(language: CustomerLanguage) {
  return byLanguage(language,
    "Thank you for letting us know. Please take your time; we’d appreciate payment by the agreed due date, as timely payment helps keep services running smoothly.",
    "Bataane ka shukriya. Aap apna waqt lein; hum agreed due date tak payment ke shukr guzaar honge, kyunke waqt par payment se services bila rukawat chalti rehti hain.",
    "بتانے کا شکریہ۔ آپ اپنا وقت لیں؛ ہم طے شدہ آخری تاریخ تک ادائیگی کے شکر گزار ہوں گے، کیونکہ بروقت ادائیگی سے خدمات بلا رکاوٹ جاری رہتی ہیں۔");
}

function paymentSentReply(language: CustomerLanguage) {
  return byLanguage(language,
    "Thank you for letting us know and for doing business with us. We truly appreciate your trust and support. Please let us know if you need anything else.",
    "Hamein batane aur hamare saath business karne ka bohat shukriya. Hum aap ke bharose aur taawun ki qadar karte hain. Agar aap ko kisi aur cheez ki zaroorat ho to zaroor batayein.",
    "آپ کو بتانے اور ہمارے ساتھ کاروبار کرنے کا بہت شکریہ۔ ہم آپ کے اعتماد اور تعاون کی قدر کرتے ہیں۔ اگر آپ کو کسی اور چیز کی ضرورت ہو تو ضرور بتائیں۔");
}

function clarifyingQuestion(language: CustomerLanguage) {
  return byLanguage(language,
    "Sorry, I’m not sure I understood that fully. Could you please clarify what you need?",
    "Maazrat, main aap ki baat poori tarah samajh nahi saka. Kya aap thori mazeed wazahat kar sakte hain?",
    "معذرت، میں آپ کی بات پوری طرح سمجھ نہیں سکا۔ کیا آپ تھوڑی مزید وضاحت کر سکتے ہیں؟");
}

const CLARIFYING_QUESTIONS = new Set((["en", "ur", "ur-ar"] as const).map(clarifyingQuestion));

export function isBasicGreeting(text: string) {
  const kind = classifyFastPath(text);
  return kind === "greeting" || kind === "salam";
}

function greetingReply(language: CustomerLanguage, salam: boolean) {
  if (salam) {
    return byLanguage(language,
      "Walaikum assalam! How can I help you today?",
      "Walaikum assalam! Main aap ki kya madad kar sakta hoon?",
      "وعلیکم السلام! میں آپ کی کیسے مدد کر سکتا ہوں؟");
  }
  return byLanguage(language,
    "Hi! How can I help you today?",
    "Assalam-o-alaikum! Main aap ki kya madad kar sakta hoon?",
    "السلام علیکم! میں آپ کی کیسے مدد کر سکتا ہوں؟");
}

/** True when the message is settled by a fixed reply or a silent skip, so the model and retrieval can be skipped. */
export function isFastPathMessage(text: string, lastOutboundText = "") {
  return classifyFastPath(text, lastOutboundText) !== null;
}

export function isHumanReviewRequest(text: string) {
  const value = text.trim();
  return ASK_HUMAN.test(value) || isSensitiveDocumentRequest(value) || DOCUMENT_REQUEST.test(value) || CONFUSION.test(value);
}

/** Wanting to open, register or set up a bank account is a service question, not a request for our bank details. */
const OPENING_AN_ACCOUNT = /\b(?:open|opening|khol(?:na|wana)?|khulwa\w*|register|registration|banwa\w*|create|setup|set\s+up)\b/i;

const OPENING_BANK_ACCOUNT =
  /\b(?:open|opening|khol(?:na|wana)?|khulwa\w*|register|registration|banwa\w*|create|setup|set\s+up)\b[^.?!\n]{0,25}\b(?:a\s+|an\s+|my\s+|our\s+|company\s+)?(?:bank\s+)?account\b|\b(?:bank\s+)?account\b[^.?!\n]{0,25}\b(?:open|opening|khol(?:na|wana)?|khulwa\w*|register|registration|banwa\w*)\b/i;

const BANK_STATEMENT_TOPIC = /\bbank\s+statements?\b|بینک\s*اسٹیٹمنٹ/i;

/**
 * Specific mobile wallets / digital payment rails and named Pakistani commercial banks.
 * When a customer asks for one of these and it is NOT in `CompanyBankDetails`, the deterministic
 * primary-bank instant rule must not hijack the message; it must fall through to Knowledge Base retrieval + AI.
 */
const NAMED_PAYMENT_CHANNELS: ReadonlyArray<readonly [string, RegExp, RegExp, string]> = [
  [
    "easypaisa",
    /\b(?:easy\s*pais[ae]y?|easy\s*payse|easy\s*pes[ae]|easy\s*pais|share\s*easy(?:\s+money)?|telenor\s+microfinance)\b|ایزی\s*پیس[ہہاےوں]?|عزیزی\s*پیس[ہہاے]?|ایزی\s*پاس[ہہاے]|इज़ी\s*पैसा|ईजी\s*पैसा/i,
    /\b(?:easy\s*paisa|telenor\s+microfinance)\b|ایزی\s*پیس[ہہاے]/i,
    "EasyPaisa",
  ],
  [
    "jazzcash",
    /\b(?:jazz\s*cash|jaz\s*cash|jans\s*cash|jeans\s*cash|jaiz\s*cash|jazz\s*kesh|mobilink\s+microfinance)\b|(?:جاز|جیز|جائز|جانس|جنس|چیز|جاس|جیس)\s*(?:کیش|کشک|کش|قیش)|जैज़\s*कैश|जैज\s*कैश/i,
    /\b(?:jazz\s*cash|mobilink\s+microfinance)\b|جاز\s*کیش|جیز\s*کیش/i,
    "JazzCash",
  ],
  [
    "sadapay",
    /\b(?:sada\s*pay|sada\s*pe)\b|سادہ\s*پے|صدا\s*پے|سدا\s*پے|ساڈا\s*پے/i,
    /\bsada\s*pay\b|سادہ\s*پے/i,
    "SadaPay",
  ],
  [
    "nayapay",
    /\b(?:naya\s*pay|naya\s*pe)\b|نیا\s*پے/i,
    /\bnaya\s*pay\b|نیا\s*پے/i,
    "NayaPay",
  ],
  [
    "raast",
    /\braast\b|راست/i,
    /\braast\b|راست/i,
    "Raast",
  ],
  [
    "upaisa",
    /\b(?:u\s*paisa|u\s*pesa)\b|یو\s*پیس[ہہاے]/i,
    /\bu\s*paisa\b|یو\s*پیس[ہہاے]/i,
    "UPaisa",
  ],
  [
    "zindigi",
    /\bzindigi\b|\bzindagi\s+(?:app|wallet|account)\b|زندگی\s*(?:ایپ|والٹ|اکاؤنٹ)/i,
    /\bzindigi\b/i,
    "Zindigi",
  ],
  [
    "konnect",
    /\bkonnect\b|کنیکٹ/i,
    /\bkonnect\b/i,
    "Konnect",
  ],
  [
    "omni",
    /\b(?:ubl\s+omni|omni\s+(?:account|wallet))\b|اومنی/i,
    /\bomni\b/i,
    "Omni",
  ],
  [
    "mobile_wallet",
    /\b(?:mobile\s+wallet|digital\s+wallet|e-?wallet)\b|موبائل\s*والٹ|ڈیجیٹل\s*والٹ/i,
    /\b(?:easy\s*paisa|jazz\s*cash|sada\s*pay|naya\s*pay|wallet)\b/i,
    "EasyPaisa / JazzCash mobile wallet",
  ],
];

const NAMED_BANKS: ReadonlyArray<readonly [string, RegExp, RegExp, string]> = [
  ["meezan", /\b(?:meezan|mizan|mezan)\b|میزان|مذان|میذان/i, /\b(?:meezan|mezn)\b|میزان/i, "Meezan Bank"],
  ["mcb", /\bmcb\b|ایم\s*سی\s*بی/i, /\b(?:mcb|mcib)\b|ایم\s*سی\s*بی/i, "MCB Bank"],
  ["hbl", /\b(?:hbl|habib\s+bank(?!\s+al))\b|ایچ\s*بی\s*ایل|حبیب\s*بینک/i, /\b(?:hbl|habib\s+bank(?!\s+al)|habb)\b|ایچ\s*بی\s*ایل|حبیب\s*بینک/i, "HBL"],
  ["ubl", /\b(?:ubl|united\s+bank)\b|یو\s*بی\s*ایل|یونائیٹڈ\s*بینک/i, /\b(?:ubl|united\s+bank|unil)\b|یو\s*بی\s*ایل/i, "UBL"],
  ["alfalah", /\b(?:alfalah|alfala)\b|الفلاح/i, /\b(?:alfalah|alfh)\b|الفلاح/i, "Bank Alfalah"],
  ["allied", /\b(?:allied\s+bank|abl)\b|الائیڈ\s*بینک|اے\s*بی\s*ایل/i, /\b(?:allied|abl|abba)\b|الائیڈ/i, "Allied Bank"],
  ["askari", /\baskari\b|عسکری/i, /\b(?:askari|ascmpk)\b|عسکری/i, "Askari Bank"],
  ["bank_al_habib", /\b(?:bank\s+al\s*habib|al\s*habib|bahl)\b|بینک\s*الحبیب|الحبیب/i, /\b(?:al\s*habib|bahl)\b|الحبیب/i, "Bank Al Habib"],
  ["faysal", /\b(?:faysal|faisal\s+bank)\b|فیصل\s*بینک/i, /\b(?:faysal|fays)\b|فیصل/i, "Faysal Bank"],
  ["standard_chartered", /\b(?:standard\s+chartered|scb)\b|اسٹینڈرڈ\s*چارٹرڈ/i, /\b(?:standard\s+chartered|scbl)\b/i, "Standard Chartered"],
  ["habib_metro", /\bhabib\s*metro\b|حبیب\s*میٹرو/i, /\b(?:habib\s*metro|mpbl)\b/i, "HabibMetro"],
  ["bank_islami", /\bbank\s*islami\b|بینک\s*اسلامی/i, /\b(?:bank\s*islami|bkip)\b/i, "BankIslami"],
  ["dubai_islamic", /\b(?:dubai\s+islamic|dib)\b|دبئی\s*اسلامک/i, /\b(?:dubai\s+islamic|duib)\b/i, "Dubai Islamic Bank"],
  ["js_bank", /\bjs\s+bank\b|جے\s*ایس\s*بینک/i, /\b(?:js\s+bank|jsbl)\b/i, "JS Bank"],
  ["soneri", /\bsoneri\b|سونیری/i, /\b(?:soneri|sone)\b/i, "Soneri Bank"],
  ["bop", /\b(?:bank\s+of\s+punjab|bop)\b|بینک\s*آف\s*پنجاب/i, /\b(?:bank\s+of\s+punjab|bop|bpun)\b/i, "Bank of Punjab"],
  ["nbp", /\b(?:national\s+bank|nbp)\b|نیشنل\s*بینک/i, /\b(?:national\s+bank|nbp|nbpa)\b/i, "National Bank"],
];

const ALTERNATIVE_OR_NEGATED_BANK_REQUEST = new RegExp([
  String.raw`\b(?:not|don'?t|do\s+not|cannot|can'?t|instead\s+of|other\s+than|apart\s+from|besides|without)\b[^.?!\n]{0,40}\b(?:bank(?:\s+account)?|iban)\b`,
  String.raw`\b(?:bank(?:\s+account)?|iban)\b[^.?!\n]{0,25}\b(?:not\s+working|is\s+not\s+possible|won'?t\s+work)\b`,
  String.raw`\b(?:another|other|alternate|alternative|different|second)\s+(?:bank|account|payment\s+(?:method|mirrors|options?|channels?|modes?|ways?)|ways?\s+to\s+pay)\b`,
  String.raw`\bwhat\s+other\s+(?:payment|ways?\s+to\s+pay|accounts?|banks?|options?)\b`,
  String.raw`\b(?:bank(?:\s+account)?)\b[^.?!\n]{0,30}\b(?:mein|me|mn|par|pe|pr)?\s*(?:transfer|payment|paise|paisay|jama|send|bhej\w*)?\s*(?:nahi|nahin|nhi|na)\b`,
  String.raw`\b(?:nahi|nahin|nhi)\b[^.?!\n]{0,25}\b(?:bank(?:\s+account)?)\b`,
  String.raw`\b(?:bank(?:\s+account)?)\s+(?:ke|k|kay)\s+(?:ilawa|elawa|alawa)\b`,
  String.raw`\b(?:koi\s+aur|kisi\s+aur|dusra|doosra|alag)\s+(?:bank|account|payment|option|tariqa|tareeqa|number)\b`,
  "(?:بینک(?:\\s*اکاؤنٹ)?)[^.?!؟\\n]{0,35}(?:نہیں|نہ|کے\\s*علاوہ|ٹرس(?:ٹ)?\\s*فنڈ\\s*ہی)",
  "(?:نہیں|نہ)[^.?!؟\\n]{0,25}(?:بینک(?:\\s*اکاؤنٹ)?)",
  "(?:کوئی\\s*اور|کسی\\s*اور|دوسرا|دوسرے|متبادل)\\s*(?:بینک|اکاؤنٹ|طریقہ|آپشن|نمبر)",
].join("|"), "i");

/**
 * True when the customer is asking for a specific mobile wallet / payment channel (EasyPaisa, JazzCash,
 * SadaPay, NayaPay, Raast, etc.), a specific named bank not present in `savedBankDetails`, or an alternative
 * to the bank account. In these cases, the single `CompanyBankDetails` text cannot answer the query and
 * the assistant must consult the Knowledge Base.
 */
export function requestsSpecificOrAlternativePaymentChannel(
  text: string,
  savedBankDetails?: string | null,
): boolean {
  const value = normalizeApostrophes(text.trim());
  if (!value) return false;
  if (ALTERNATIVE_OR_NEGATED_BANK_REQUEST.test(value)) return true;
  const saved = (savedBankDetails ?? "").trim();
  for (const [, requestRe, savedRe] of NAMED_PAYMENT_CHANNELS) {
    if (requestRe.test(value) && (!saved || !savedRe.test(saved))) {
      return true;
    }
  }
  for (const [, requestRe, savedRe] of NAMED_BANKS) {
    if (requestRe.test(value) && (!saved || !savedRe.test(saved))) {
      return true;
    }
  }
  return false;
}

const HOW_TO_PAY_OR_BANK = new RegExp([
  String.raw`\bpayment\s+(?:det\w*|info\w*|method\w*|mode\w*|option\w*|instruction\w*|channel\w*)\b`,
  String.raw`\bhow\s+(?:to|can\s+i|do\s+i|should\s+i|can\s+we|do\s+we)\s+(?:pay|make\s+(?:the\s+)?payment|transfer|deposit|settle|clear)\b`,
  String.raw`\b(?:pay|make\s+(?:the\s+)?payment|transfer|deposit|settle|clear)\b[^.?!\n]{0,30}\b(?:how\s+(?:to|can\s+i|do\s+i|should\s+i|can\s+we|do\s+we)|where\s+(?:to|can\s+i|do\s+i|should\s+i))\b`,
  String.raw`\bwhere\s+(?:to|can\s+i|do\s+i|should\s+i)\s+(?:pay|send\s+(?:the\s+)?(?:payment|money|amount|cash)|transfer|deposit)\b`,
  String.raw`\b(?:bank|iban|jazz\s*cash|jaz\s*cash|jans\s*cash|easy\s*pais[ae]y?|easy\s*payse|easy\s*pes[ae]|sada\s*pay|naya\s*pay|raast)\b`,
  String.raw`\baccount\s+(?:no\.?|number|details?|title|info\w*)\b`,
  String.raw`\b(?:share|send|give|provide|tell(?:\s+me)?|what(?:'s|\s+is|\s+are))\b[^.?!\n]{0,30}\b(?:bank|iban|(?:your|company|the)\s+account(?!\s+balance)|payment\s+(?:det\w*|info\w*|method\w*|mode\w*|option\w*|instruction\w*|channel\w*))\b`,
  String.raw`\b(?:kaise|kesay|kese|kahan|kidhar|kis\s+(?:account|bank|number))\b[^.?!\n]{0,30}\b(?:pay|payment|paise|paisay|raqam|bhej\w*|jama|transfer|ada)\b`,
  String.raw`\b(?:pay|payment|paise|paisay|raqam|bhej\w*|jama|transfer|ada)\b[^.?!\n]{0,30}\b(?:kaise|kesay|kese|kahan|kidhar|kis\s+(?:account|bank|number))\b`,
  String.raw`\b(?:bank|account|iban)\s+(?:ki\s+)?(?:tafseel|tafsil|details?|number|no\.?)\b`,
  "(?:بینک|آئی بی اے این|اکاؤنٹ\\s*(?:نمبر|تفصیل|ڈیٹیل)|جاز\\s*کیش|ایزی\\s*پیس[ہہاے]?)",
  "(?:ادائیگی|پیسے|رقم)[^.?!؟\\n]{0,25}(?:کیسے|کہاں|کس\\s*(?:اکاؤنٹ|بینک|نمبر))",
  "(?:کیسے|کہاں|کس\\s*(?:اکاؤنٹ|بینک|نمبر))[^.?!؟\\n]{0,25}(?:ادائیگی|پیسے|رقم|بھیج)",
].join("|"), "i");

export function asksHowToPayOrBankDetails(text: string): boolean {
  const value = normalizeApostrophes(text.trim());
  return (
    Boolean(value) &&
    HOW_TO_PAY_OR_BANK.test(value) &&
    !OPENING_BANK_ACCOUNT.test(value) &&
    !BANK_STATEMENT_TOPIC.test(value)
  );
}

function extractRequestedPaymentChannelSummary(text: string): string {
  const value = normalizeApostrophes(text.trim());
  if (!value) return "";
  const labels: string[] = [];
  for (const [, requestRe, , label] of NAMED_PAYMENT_CHANNELS) {
    if (requestRe.test(value) && !labels.includes(label)) {
      labels.push(label);
    }
  }
  for (const [, requestRe, , label] of NAMED_BANKS) {
    if (requestRe.test(value) && !labels.includes(label)) {
      labels.push(label);
    }
  }
  if (labels.length > 0) {
    return labels.join(" / ");
  }
  if (ALTERNATIVE_OR_NEGATED_BANK_REQUEST.test(value)) {
    return "EasyPaisa / JazzCash mobile wallet";
  }
  return "";
}

/**
 * Pure payment-details query used to retrieve and generate the payment footer when a balance/due-date
 * inquiry also asks how to pay or for a specific wallet (e.g. JazzCash / EasyPaisa).
 * MUST NEVER embed the customer's balance-question text, otherwise the LLM classifies the follow-up
 * query itself as `balance_inquiry` with `answer: null` instead of returning the account details.
 */
export function kbPaymentDetailsQuery(language: CustomerLanguage, customerMessage?: string): string {
  const channelSummary = customerMessage ? extractRequestedPaymentChannelSummary(customerMessage) : "";
  if (channelSummary) {
    return byLanguage(
      language,
      `What are the company's ${channelSummary} account details (account title and account/mobile number) for payment?`,
      `Payment ke liye company ke ${channelSummary} account details (account title aur account/mobile number) kya hain?`,
      `ادائیگی کے لیے کمپنی کی ${channelSummary} اکاؤنٹ تفصیلات (اکاؤنٹ ٹائٹل اور نمبر) کیا ہیں؟`,
    );
  }
  return byLanguage(
    language,
    "What are the company's bank details and payment methods?",
    "Payment ke liye company ke bank details aur payment methods kya hain?",
    "ادائیگی کے لیے کمپنی کی بینک تفصیلات اور ادائیگی کے طریقے کیا ہیں؟",
  );
}

const OPEN_BALANCE_CONTEXT = /\b(?:pending|due(?!\s+(?:to|date))|dues|outstanding|balance(?!\s+sheet)|baqaya|baqaaya|baqi|baki|bill|invoice)\b|بقایا|بیلنس|بل|انوائس/i;

export function mentionsOpenBalanceContext(text: string): boolean {
  return OPEN_BALANCE_CONTEXT.test(normalizeApostrophes(text.trim()));
}

const MODEL_BALANCE_HANDOFF_REASON =
  /\b(?:asking\s+(?:for|about)|wants?\s+to\s+know|inquir(?:ing|es?)\s+about)\s+(?:the\s+|their\s+)?(?:invoice\s+amount|pending\s+(?:amount|balance)|due\s+(?:amount|balance)|outstanding\s+(?:amount|balance)|balance(?:\s+to\s+pay)?|amount\s+to\s+(?:pay|send|transfer)|how\s+much\s+(?:money\s+|payment\s+|amount\s+)?(?:to\s+(?:pay|send|transfer|make)|they\s+owe))\b/i;

const DISPUTE_OR_COPY_HANDOFF_REASON =
  /\b(?:dispute|wrong|incorrect|duplicate|another\s+invoice|not\s+(?:received|credited|showing|reflected)|missing|pdf|copy|statement|refund|discount)\b/i;

/**
 * True when the LLM chose `handoff` only because an older knowledge-base note told it to ask a team
 * member to confirm invoice amounts, even though the customer is simply asking how much to pay.
 */
export function isModelHandoffForBalanceInquiry(
  reason: string | null | undefined,
  customerMessage: string,
): boolean {
  const r = (reason ?? "").trim();
  if (!r) return false;
  if (DISPUTE_OR_COPY_HANDOFF_REASON.test(r)) return false;
  if (classifyFastPath(customerMessage) === "account_question") return false;
  return MODEL_BALANCE_HANDOFF_REASON.test(r);
}

export function isBankOrPaymentRequest(text: string) {
  const value = text.trim();
  if (!value) return false;
  if (OPENING_AN_ACCOUNT.test(value) || BANK_STATEMENT_TOPIC.test(value)) return false;
  if (isPaymentSentAcknowledgement(value)) return false;
  return BANK_OR_PAYMENT_REQUEST.test(value);
}

/**
 * True only when the message is a request for bank/payment details that can be answered directly
 * by `savedBankDetails` (and is not asking for EasyPaisa, JazzCash, another wallet/bank, or an
 * alternative to the primary bank account).
 */
export function canAnswerWithSavedBankDetails(
  text: string,
  savedBankDetails?: string | null,
): boolean {
  const bank = savedBankDetails?.trim();
  if (!bank) return false;
  if (!isBankOrPaymentRequest(text)) return false;
  if (requestsSpecificOrAlternativePaymentChannel(text, bank)) return false;
  return true;
}

export function isServiceInquiry(text: string) {
  return SERVICE_INQUIRY.test(text.trim());
}

/**
 * True when an inbound message should trigger a live ERP open-receivable lookup for this customer.
 * Applies the exact pre-checks of `decideAutoReply` so escalations, complaints, blocked topics,
 * reactions, and unreadable media never perform unnecessary DB lookups.
 */
export function shouldLookupCustomerBalance(input: {
  customerMessage: string;
  history: Array<{ direction: string; text?: string; isInternalNote?: boolean }>;
  behavior?: Partial<AiBehavior>;
  inboundType?: string | null;
}): boolean {
  const behavior = { ...DEFAULT_AI_BEHAVIOR, ...input.behavior };
  const inboundType = (input.inboundType ?? "").toLowerCase();
  const text = normalizeApostrophes(input.customerMessage.trim());
  if (inboundType === "reaction" || /^unsupported message \(reaction\)/i.test(text)) return false;
  if (!text || /^unsupported message/i.test(text)) return false;
  if (isSensitiveDocumentRequest(text)) return false;
  if (ASK_HUMAN.test(text)) return false;
  if (FRUSTRATION.test(text)) return false;
  if ((behavior.blockedTopics ?? []).some((topic) => topic.trim() && text.toLowerCase().includes(topic.trim().toLowerCase()))) {
    return false;
  }
  const lastOutbound = [...input.history].reverse().find((message) => message.direction === "outbound" && !message.isInternalNote)?.text ?? "";
  const fastPath = classifyFastPath(text, lastOutbound);
  return fastPath === "balance_inquiry" || fastPath === "due_date_inquiry";
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function formatPkrAmount(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(safe);
}

function formatInvoiceDueDate(dueDate: string | null | undefined): string | null {
  if (!dueDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueDate.trim());
  if (!match) return null;
  const month = SHORT_MONTHS[Number(match[2]) - 1];
  const day = Number(match[3]);
  if (!month || !Number.isFinite(day) || day < 1 || day > 31) return null;
  return `${day} ${month} ${match[1]}`;
}

export function buildBalanceInquiryReply(input: {
  account: CustomerAccountBalance;
  language: CustomerLanguage;
  focus?: "balance" | "due_date";
  wantsPaymentDetails?: boolean;
  bankDetails?: string | null;
  kbPaymentDetails?: string | null;
}): string {
  const { account, language, wantsPaymentDetails } = input;
  const focus = input.focus ?? "balance";
  const openInvoices = account.openInvoices.filter((item) => Number.isFinite(item.outstanding) && item.outstanding > 0.005);
  const total = Math.round(openInvoices.reduce((sum, item) => sum + item.outstanding, 0) * 100) / 100;
  const totalText = formatPkrAmount(total);
  const customer = account.customerName?.trim();
  const greeting = byLanguage(
    language,
    customer ? `Hi ${customer},` : "Hi,",
    customer ? `Assalam-o-Alaikum ${customer},` : "Assalam-o-Alaikum,",
    customer ? `السلام علیکم ${customer}،` : "السلام علیکم،",
  );

  let balanceBody: string;
  if (openInvoices.length === 0) {
    balanceBody =
      focus === "due_date"
        ? byLanguage(
            language,
            "You have no open invoices at the moment (due balance: *PKR 0*), so there is no upcoming payment due date.\n\nIf you believe an invoice is missing, please let us know and a team member will double-check.",
            "Is waqt aap ka koi open invoice nahi hai (baqaya balance: *PKR 0*), is liye koi due date pending nahi hai.\n\nAgar aap ko lagta hai ke koi invoice missing hai to zaroor batayein, hamari team check kar legi.",
            "اس وقت آپ کی کوئی اوپن انوائس نہیں ہے (بقایا بیلنس: *PKR 0*)، اس لیے کوئی آخری تاریخ زیرِ التوا نہیں ہے۔\n\nاگر آپ کو لگے کہ کوئی انوائس غائب ہے تو براہِ کرم بتائیں، ہماری ٹیم چیک کر لے گی۔",
          )
        : byLanguage(
            language,
            "You have no open invoices at the moment — your current due balance is *PKR 0*.\n\nIf you believe an invoice is missing, please let us know and a team member will double-check.",
            "Is waqt aap ka koi open invoice nahi hai — aap ka current baqaya balance *PKR 0* hai.\n\nAgar aap ko lagta hai ke koi invoice missing hai to zaroor batayein, hamari team check kar legi.",
            "اس وقت آپ کی کوئی اوپن انوائس نہیں ہے — آپ کا موجودہ بقایا بیلنس *PKR 0* ہے۔\n\nاگر آپ کو لگے کہ کوئی انوائس غائب ہے تو براہِ کرم بتائیں، ہماری ٹیم چیک کر لے گی۔",
          );
  } else if (openInvoices.length === 1) {
    const inv = openInvoices[0]!;
    const invNo = inv.invoiceNo.trim() || "Open invoice";
    const due = formatInvoiceDueDate(inv.dueDate);
    if (focus === "due_date") {
      balanceBody = due
        ? byLanguage(
            language,
            `The due date for your open invoice *${invNo}* (due balance: *PKR ${totalText}*) is *${due}*.`,
            `Aap ke open invoice *${invNo}* (baqaya balance: *PKR ${totalText}*) ki due date *${due}* hai.`,
            `آپ کی اوپن انوائس *${invNo}* (بقایا بیلنس: *PKR ${totalText}*) کی آخری تاریخ *${due}* ہے۔`,
          )
        : byLanguage(
            language,
            `Your open invoice *${invNo}* (due balance: *PKR ${totalText}*) does not have a specific due date listed on record.`,
            `Aap ke open invoice *${invNo}* (baqaya balance: *PKR ${totalText}*) par koi specific due date darj nahi hai.`,
            `آپ کی اوپن انوائس *${invNo}* (بقایا بیلنس: *PKR ${totalText}*) پر کوئی مخصوص آخری تاریخ درج نہیں ہے۔`,
          );
    } else {
      balanceBody = byLanguage(
        language,
        `Your current due balance is *PKR ${totalText}* for open invoice *${invNo}*${due ? ` (due ${due})` : ""}.`,
        `Aap ka current baqaya balance *PKR ${totalText}* hai, open invoice *${invNo}*${due ? ` (due date: ${due})` : ""} par.`,
        `آپ کا موجودہ بقایا بیلنس *PKR ${totalText}* ہے، اوپن انوائس *${invNo}*${due ? ` (آخری تاریخ: ${due})` : ""} کے لیے۔`,
      );
    }
  } else {
    const shown = openInvoices.slice(0, 5);
    const extraCount = openInvoices.length - shown.length;
    const lines = shown.map((inv) => {
      const invNo = inv.invoiceNo.trim() || "Open invoice";
      const amt = formatPkrAmount(inv.outstanding);
      const due = formatInvoiceDueDate(inv.dueDate);
      if (focus === "due_date") {
        return byLanguage(
          language,
          due ? `• *${invNo}* — due *${due}* (PKR ${amt})` : `• *${invNo}* — no due date listed (PKR ${amt})`,
          due ? `• *${invNo}* — due *${due}* (PKR ${amt})` : `• *${invNo}* — due date darj nahi (PKR ${amt})`,
          due ? `• *${invNo}* — آخری تاریخ *${due}* (PKR ${amt})` : `• *${invNo}* — آخری تاریخ درج نہیں (PKR ${amt})`,
        );
      }
      return byLanguage(
        language,
        `• *${invNo}* — PKR ${amt}${due ? ` (due ${due})` : ""}`,
        `• *${invNo}* — PKR ${amt}${due ? ` (due: ${due})` : ""}`,
        `• *${invNo}* — PKR ${amt}${due ? ` (آخری تاریخ: ${due})` : ""}`,
      );
    });
    if (extraCount > 0) {
      lines.push(
        byLanguage(
          language,
          `• …and ${extraCount} more open ${extraCount === 1 ? "invoice" : "invoices"}`,
          `• …aur ${extraCount} mazeed open ${extraCount === 1 ? "invoice" : "invoices"}`,
          `• …اور ${extraCount} مزید اوپن انوائسز`,
        ),
      );
    }
    const header =
      focus === "due_date"
        ? byLanguage(
            language,
            `Here are the due dates for your ${openInvoices.length} open invoices (total due: *PKR ${totalText}*):`,
            `Aap ke ${openInvoices.length} open invoices ki due dates yeh hain (total baqaya: *PKR ${totalText}*):`,
            `آپ کی ${openInvoices.length} اوپن انوائسز کی آخری تاریخیں یہ ہیں (کل بقایا: *PKR ${totalText}*):`,
          )
        : byLanguage(
            language,
            `Your total due balance is *PKR ${totalText}* across ${openInvoices.length} open invoices:`,
            `Aap ka total baqaya balance *PKR ${totalText}* hai (${openInvoices.length} open invoices):`,
            `آپ کا کل بقایا بیلنس *PKR ${totalText}* ہے (${openInvoices.length} اوپن انوائسز):`,
          );
    balanceBody = `${header}\n${lines.join("\n")}`;
  }

  const savedBank = input.bankDetails?.trim();
  const kbBank = input.kbPaymentDetails?.trim();
  let paymentFooter = "";
  if (wantsPaymentDetails) {
    if (savedBank) {
      const heading = byLanguage(
        language,
        "Here are our bank details for payment:",
        "Payment ke liye company ke bank details yeh hain:",
        "ادائیگی کے لیے کمپنی کی بینک تفصیلات یہ ہیں:",
      );
      const receiptNote = byLanguage(
        language,
        "Please share the payment receipt once transferred so we can update your account.",
        "Payment karne ke baad receipt share kar dein taake hum aap ka account update kar dein.",
        "ادائیگی کے بعد براہِ کرم رسید شیئر کر دیں تاکہ ہم آپ کا کھاتہ اپ ڈیٹ کر دیں۔",
      );
      paymentFooter = `${heading}\n${savedBank}\n\n${receiptNote}`;
    } else if (kbBank) {
      paymentFooter = kbBank;
    } else {
      paymentFooter = byLanguage(
        language,
        "Our bank payment details are not listed here at the moment — please ask if you would like a team member to share them.",
        "Is waqt bank details yahan mojood nahi hain — agar aap ko chahiye hon to bata dein, team member share kar dein ge.",
        "اس وقت بینک تفصیلات یہاں موجود نہیں ہیں — اگر آپ کو درکار ہوں تو بتا دیں، ٹیم کا رکن شیئر کر دے گا۔",
      );
    }
  } else if (openInvoices.length > 0) {
    const missingSingleDue = focus === "due_date" && openInvoices.length === 1 && !formatInvoiceDueDate(openInvoices[0]!.dueDate);
    paymentFooter = missingSingleDue
      ? byLanguage(
          language,
          "Let us know if you need payment details or would like a team member to confirm the due date.",
          "Agar aap ko payment details chahiye hon ya due date confirm karwani ho to zaroor batayein.",
          "اگر آپ کو ادائیگی کی تفصیلات درکار ہوں یا آخری تاریخ کی تصدیق کروانی ہو تو ضرور بتائیں۔",
        )
      : byLanguage(
          language,
          "Let us know if you need payment details or if you have already made a payment.",
          "Agar aap ko payment details chahiye hon ya aap payment kar chuke hain to zaroor batayein.",
          "اگر آپ کو ادائیگی کی تفصیلات درکار ہوں یا آپ ادائیگی کر چکے ہوں تو ضرور بتائیں۔",
        );
  }

  const parts = [greeting, balanceBody, paymentFooter].filter(Boolean);
  return parts.join("\n\n").slice(0, 4096);
}

/**
 * True when `decideAutoReply` will settle the message deterministically without needing
 * embeddings, vector search, or an LLM call (exact same precedence as `decideAutoReply`
 * before the bank-details and model stages).
 */
export function isPreModelDeterministicRule(input: {
  customerMessage: string;
  history: Array<{ direction: string; text?: string; isInternalNote?: boolean }>;
  behavior?: Partial<AiBehavior>;
  customerAccount?: CustomerAccountBalance | null;
  hasBankDetails?: boolean;
  bankDetails?: string | null;
}): boolean {
  const behavior = { ...DEFAULT_AI_BEHAVIOR, ...input.behavior };
  const text = normalizeApostrophes(input.customerMessage.trim());
  if (!text || /^unsupported message/i.test(text)) return true;
  if (isSensitiveDocumentRequest(text)) return true;
  if (ASK_HUMAN.test(text)) return true;
  if (FRUSTRATION.test(text)) return true;
  if ((behavior.blockedTopics ?? []).some((topic) => topic.trim() && text.toLowerCase().includes(topic.trim().toLowerCase()))) {
    return true;
  }
  const lastOutbound = [...input.history].reverse().find((message) => message.direction === "outbound" && !message.isInternalNote)?.text ?? "";
  const fastPath = classifyFastPath(text, lastOutbound);
  if (fastPath !== null) {
    if (
      (fastPath === "balance_inquiry" || fastPath === "due_date_inquiry") &&
      input.customerAccount?.knownCustomer &&
      asksHowToPayOrBankDetails(text) &&
      (!input.hasBankDetails || requestsSpecificOrAlternativePaymentChannel(text, input.bankDetails))
    ) {
      return false;
    }
    return true;
  }
  if (!isBankOrPaymentRequest(text)) {
    const inbound = input.history
      .filter((message) => message.direction === "inbound" && !message.isInternalNote)
      .slice(-Math.max(12, behavior.longThreadMessageThreshold));
    if (inbound.filter((message) => CONFUSION.test(message.text ?? "")).length >= 2) return true;
  }
  return false;
}

function serviceInquiryFollowUp(language: CustomerLanguage) {
  if (language === "ur-ar") return "مجھے ہماری خدمات کے بارے میں بتاتے ہوئے خوشی ہوگی۔ آپ کس خدمت کے بارے میں جاننا چاہتے ہیں؟";
  if (language === "ur") return "Mujhe hamari services ke baare mein batate hue khushi hogi. Aap kis service ke baare mein janna chahte hain?";
  return "I’d be happy to tell you about our services. Which service would you like to know more about?";
}

export function isSensitiveDocumentRequest(text: string) {
  const value = text.trim();
  return TAX_FILING_TERM.test(value) && DOCUMENT_REQUEST_CUE.test(value) && FILED_DOCUMENT_NOUN.test(value);
}

export function handoffAcknowledgement(language: CustomerLanguage) {
  if (language === "ur-ar") return "میں اپنی ٹیم کے ایک رکن کو اس گفتگو میں شامل کر رہا ہوں۔ وہ جلد آپ کی مدد کریں گے۔";
  if (language === "ur") return "Main apni team ke aik member ko is guftagu mein shamil kar raha hoon. Woh jald aap ki madad karenge.";
  return "I’m bringing a member of our team into this conversation. They’ll help you shortly.";
}

/** Convert model Markdown into readable plain text for WhatsApp and the synthetic preview. */
export function formatWhatsAppReply(raw: string) {
  return raw
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(/\\([*_`~#>|])/g, "$1")
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/^[ \t]{0,3}#{1,6}[ \t]*/gm, "")
    .replace(/^[ \t]*>+[ \t]?/gm, "")
    .replace(/^[ \t]*(?:[-+*])[ \t]+/gm, "• ")
    .replace(/^[ \t]*(\d+)[.)][ \t]+/gm, "$1. ")
    .replace(/^[ \t]*\|?(?:[ \t]*:?-{3,}:?[ \t]*\|)+[ \t]*:?-{3,}:?[ \t]*\|?[ \t]*$/gm, "")
    .replace(/^[ \t]*\|/gm, "")
    .replace(/\|[ \t]*$/gm, "")
    .replace(/[ \t]*\|[ \t]*/g, " · ")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, "$1")
    .replace(/(?<!\w)_([^_\n]+)_(?!\w)/g, "$1")
    .replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, "")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, "\n\n")
    .trim();
}

export function chunkKnowledgeText(raw: string, size = 1200, overlap = 200) {
  const text = raw.normalize("NFKC").replace(/\r\n?/g, "\n").replace(/[\t ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + size);
    if (end < text.length) {
      const window = text.slice(start + Math.floor(size * 0.6), end);
      const breakAt = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(" "));
      if (breakAt > 0) end = start + Math.floor(size * 0.6) + breakAt + 1;
    }
    const part = text.slice(start, end).trim();
    if (part) chunks.push(part);
    if (end >= text.length) break;
    start = Math.max(start + 1, end - Math.min(overlap, size - 1));
  }
  return chunks;
}

export function normalizeEmbedding(values: unknown): number[] {
  if (!Array.isArray(values) || values.length !== 768 || values.some((n) => typeof n !== "number" || !Number.isFinite(n))) {
    throw new Error("The embedding provider returned an invalid 768-dimensional vector.");
  }
  const vector = values as number[];
  const norm = Math.sqrt(vector.reduce((sum, n) => sum + n * n, 0));
  if (!norm) throw new Error("The embedding provider returned a zero vector.");
  return vector.map((n) => n / norm);
}

/**
 * Plain-language reason shown to the team when the AI cannot read an inbound message
 * (media, location, contact card, or an unknown type). `type` is the Meta message type.
 */
export function unsupportedMessageReason(type: string | null | undefined): string {
  switch ((type ?? "").toLowerCase()) {
    case "image": return "Customer sent an image, possibly a payment receipt.";
    case "audio":
    case "voice": return "Customer sent a voice message.";
    case "video": return "Customer sent a video.";
    case "document": return "Customer sent a document.";
    case "sticker": return "Customer sent a sticker.";
    case "location": return "Customer shared a location.";
    case "contacts": return "Customer shared a contact card.";
    case "order": return "Customer sent a product order.";
    default: return "Customer sent a message the AI cannot read.";
  }
}

/**
 * What a voice note is about, matched on the (English) transcript. Order matters: the first match wins.
 * Used only to give the team a specific handoff reason, never to decide whether to hand off.
 */
const VOICE_TOPICS: Array<[RegExp, string]> = [
  [/\b(?:income\s+tax|tax\s+returns?|tax\s+filing|return\s+filing|e-?filing|filer|itr)\b|\bfil(?:e|ed|ing)\s+(?:my|the|a|our|his|her|their)?\s*(?:tax|returns?)\b|\bfiling\b/i, "tax return filing"],
  [/\b(?:ntn|strn|fbr|sales\s+tax\s+registration|registration)\b/i, "NTN / FBR registration"],
  [/\b(?:bank\s+details|account\s+(?:number|details)|iban)\b/i, "bank details"],
  [/\b(?:payment|paid|paying|transferr?ed?|transfer|receipt|balance|outstanding|dues?)\b/i, "a payment"],
  [/\b(?:invoice|bill|statement)s?\b/i, "an invoice"],
  [/\b(?:price|pricing|charges?|fees?|quotation|quote|cost|rates?|package)\b/i, "pricing"],
];

export function describeVoiceTopic(transcript: string): string | null {
  for (const [pattern, label] of VOICE_TOPICS) if (pattern.test(transcript)) return label;
  return null;
}

function voiceSnippet(transcript: string, max = 140): string {
  const value = transcript.replace(/\s+/g, " ").replace(/^\[voice(?: message)?\]:?\s*/i, "").trim();
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(max * 0.6))).trimEnd()}…`;
}

const VOICE_CAUSE: Partial<Record<AiHandoffCode, string>> = {
  provider_failure: "The AI could not process it right now, so a person needs to reply.",
  low_confidence: "The company knowledge has nothing reliable on this, so a person needs to reply.",
  low_retrieval_coverage: "The company knowledge does not cover this, so a person needs to reply.",
};

/**
 * Makes a handoff reason specific for a voice note: what the customer asked about, a short quote of what
 * they said, then why the AI stopped. Text conversations keep their original reason unchanged.
 */
export function voiceHandoffReason(code: AiHandoffCode, baseReason: string, transcript: string): string {
  const topic = describeVoiceTopic(transcript);
  const lead = topic ? `Customer sent a voice message about ${topic}.` : "Customer sent a voice message.";
  const cause = VOICE_CAUSE[code] ?? baseReason;
  return `${lead} They said: "${voiceSnippet(transcript)}" ${cause}`.trim();
}

export function decideAutoReply(input: {
  customerMessage: string;
  bankDetails?: string | null;
  customerAccount?: CustomerAccountBalance | null;
  history: Array<{ direction: string; text?: string; isInternalNote?: boolean }>;
  hits: Array<{ text: string; score: number; source: KnowledgeSource }>;
  confidence: number | null;
  answer: string | null;
  language: CustomerLanguage | null;
  modelWantsHandoff?: boolean;
  modelWantsSkip?: boolean;
  /** The model judged the message to be shared information (receipt, reference, document) that only needs a thank-you. */
  modelWantsAck?: boolean;
  /** The model judged the message unclear or outside the company knowledge, with nothing that needs a person. */
  modelWantsClarify?: boolean;
  /** The model classified a creative/informal/contextual message as a customer balance inquiry. */
  modelWantsBalanceInquiry?: boolean;
  /** The model classified a creative/informal/contextual message as a customer invoice due-date inquiry. */
  modelWantsDueDateInquiry?: boolean;
  modelWantsPaymentDetails?: boolean;
  modelHandoffReason?: string | null;
  providerFailed?: boolean;
  /**
   * Only meaningful for messages with no readable text (see `inboundType`). A real text message is never
   * "unsupported", so this flag is ignored for text. It used to let the model force a handoff on "Okay".
   */
  unsupported?: boolean;
  /** Meta type of the inbound message (image, audio, document, text, ...). */
  inboundType?: string | null;
  windowOpen: boolean;
  paused: boolean;
  enabled: boolean;
  behavior?: Partial<AiBehavior>;
}): AutoReplyDecision {
  const behavior = { ...DEFAULT_AI_BEHAVIOR, ...input.behavior };
  const text = normalizeApostrophes(input.customerMessage.trim());
  const isVoiceNote = ["audio", "voice"].includes((input.inboundType ?? "").toLowerCase()) && Boolean(text) && !/^unsupported message/i.test(text);
  const handoff = (code: AiHandoffCode, reason: string, sources: KnowledgeSource[] = []): AutoReplyDecision =>
    ({ kind: "handoff", code, reason: isVoiceNote ? voiceHandoffReason(code, reason, text) : reason, confidence: input.confidence, sources });
  const answer = (value: string, language: CustomerLanguage): AutoReplyDecision =>
    ({ kind: "answer", answer: value, language, confidence: 1, sources: [] });
  const languageOf = () => input.language ?? resolveCustomerLanguage(text, input.history, behavior.defaultLanguage);

  if (!input.enabled) return { kind: "skip", reason: "disabled" };
  if (input.paused) return { kind: "skip", reason: "paused" };
  // A reaction (a thumbs-up on one of our messages) is not something the customer said. Never reply or hand off.
  if ((input.inboundType ?? "").toLowerCase() === "reaction" || /^unsupported message \(reaction\)/i.test(text)) return { kind: "skip", reason: "reaction" };
  if (!input.windowOpen) return handoff("unsupported_content", "Customer's 24-hour reply window has closed, so the AI cannot reply.");

  // Media with no readable text. A slip or screenshot needs a thank-you, not a person.
  if (!text || /^unsupported message/i.test(text)) {
    const type = (input.inboundType ?? "").toLowerCase();
    if (type === "image" || type === "document") return answer(softAcknowledgement(languageOf()), languageOf());
    if (type === "sticker") return { kind: "skip", reason: "sticker" };
    return handoff("unsupported_content", unsupportedMessageReason(input.inboundType));
  }

  if (isSensitiveDocumentRequest(text)) return handoff("asks_human", "Customer asked for a private tax filing or return document.");
  if (ASK_HUMAN.test(text)) return handoff("asks_human", "Customer asked to speak with a person.");
  if (FRUSTRATION.test(text)) return handoff("frustration", "Customer is unhappy or has raised a complaint.");
  if ((behavior.blockedTopics ?? []).some((topic) => topic.trim() && text.toLowerCase().includes(topic.trim().toLowerCase()))) {
    return handoff("policy_violation", "Message is about a topic the company wants a person to handle.");
  }

  const lastOutbound = [...input.history].reverse().find((message) => message.direction === "outbound" && !message.isInternalNote)?.text ?? "";
  const fastPath = classifyFastPath(text, lastOutbound);
  if (fastPath === "ack") return { kind: "skip", reason: "acknowledgement" };
  if (fastPath === "thanks") return answer(thanksReply(languageOf()), languageOf());
  if (fastPath === "salam" || fastPath === "greeting") return { kind: "answer", answer: greetingReply(languageOf(), fastPath === "salam"), language: languageOf(), confidence: 0.99, sources: [] };
  if (fastPath === "bot_question") return answer(botQuestionReply(languageOf()), languageOf());
  if (fastPath === "payment_promise") return answer(paymentPromiseReply(languageOf()), languageOf());
  const resolveBalanceDecision = (
    wantsPaymentDetails: boolean,
    focus: "balance" | "due_date" = "balance",
  ): AutoReplyDecision => {
    if (!input.customerAccount?.knownCustomer) {
      return handoff("account_question", "Customer is asking about their own invoice or payment, which needs a person to check.");
    }
    const language = languageOf();
    const rawSavedBank = input.bankDetails?.trim() || null;
    const savedBank =
      rawSavedBank && !requestsSpecificOrAlternativePaymentChannel(text, rawSavedBank)
        ? rawSavedBank
        : null;
    if (wantsPaymentDetails && !savedBank) {
      const kbSources = input.hits
        .filter((hit) => Number.isFinite(hit.score) && hit.score >= behavior.retrievalCoverageThreshold)
        .map((hit) => hit.source);
      const coverage = input.hits[0]?.score ?? 0;
      const cleanedModelAnswer = formatWhatsAppReply(input.answer ?? "");
      const kbPaymentDetails =
        !input.providerFailed &&
        !input.modelWantsHandoff &&
        !input.modelWantsSkip &&
        !input.modelWantsClarify &&
        kbSources.length > 0 &&
        coverage >= behavior.retrievalCoverageThreshold &&
        input.confidence != null &&
        input.confidence >= behavior.confidenceThreshold &&
        cleanedModelAnswer &&
        !SENSITIVE_CLAIM.test(cleanedModelAnswer)
          ? cleanedModelAnswer
          : null;
      return {
        kind: "answer",
        answer: buildBalanceInquiryReply({
          account: input.customerAccount,
          language,
          focus,
          wantsPaymentDetails: true,
          bankDetails: null,
          kbPaymentDetails,
        }),
        language,
        confidence: kbPaymentDetails ? (input.confidence ?? 1) : 1,
        sources: kbPaymentDetails ? kbSources : [],
      };
    }
    return {
      kind: "answer",
      answer: buildBalanceInquiryReply({
        account: input.customerAccount,
        language,
        focus,
        wantsPaymentDetails,
        bankDetails: savedBank,
      }),
      language,
      confidence: 1,
      sources: [],
    };
  };

  if (fastPath === "account_question") return handoff("account_question", "Customer is asking about their own invoice or payment, which needs a person to check.");
  if (fastPath === "balance_inquiry") return resolveBalanceDecision(asksHowToPayOrBankDetails(text), "balance");
  if (fastPath === "due_date_inquiry") return resolveBalanceDecision(asksHowToPayOrBankDetails(text), "due_date");
  if (fastPath === "payment_sent") return answer(paymentSentReply(languageOf()), languageOf());
  if (fastPath === "payment_reference") return answer(softAcknowledgement(languageOf()), languageOf());

  const bankDetails = input.bankDetails?.trim();
  const directBankReply = canAnswerWithSavedBankDetails(text, bankDetails);
  if (input.providerFailed && !directBankReply && !input.modelWantsBalanceInquiry && !input.modelWantsDueDateInquiry) {
    if (isServiceInquiry(text)) return answer(serviceInquiryFollowUp(languageOf()), languageOf());
    return handoff("provider_failure", "AI could not process this message right now. Customer is waiting for a reply.");
  }
  if (directBankReply && bankDetails) {
    const language = languageOf();
    if (
      mentionsOpenBalanceContext(text) &&
      input.customerAccount?.knownCustomer &&
      input.customerAccount.openInvoices.some((inv) => Number.isFinite(inv.outstanding) && inv.outstanding > 0.005)
    ) {
      return {
        kind: "answer",
        answer: buildBalanceInquiryReply({
          account: input.customerAccount,
          language,
          wantsPaymentDetails: true,
          bankDetails,
        }),
        language,
        confidence: 1,
        sources: [],
      };
    }
    const heading = language === "ur-ar" ? "ادائیگی کے لیے کمپنی کی بینک تفصیلات یہ ہیں:" : language === "ur" ? "Payment ke liye company ke bank details yeh hain:" : "Here are our bank details for payment:";
    const closing = language === "ur-ar" ? "اگر آپ کو کسی اور چیز کی ضرورت ہو تو ضرور بتائیں۔" : language === "ur" ? "Agar aap ko kisi aur cheez ki zaroorat ho to zaroor batayein." : "Please let us know if you need anything else.";
    return { kind: "answer", answer: `${heading}\n${bankDetails}\n\n${closing}`.slice(0, 4096), language, confidence: 1, sources: [] };
  }
  const inbound = input.history.filter((message) => message.direction === "inbound" && !message.isInternalNote).slice(-Math.max(12, behavior.longThreadMessageThreshold));
  if (inbound.filter((message) => CONFUSION.test(message.text ?? "")).length >= 2) {
    return handoff("confusion", "Customer is still unclear after several messages, and the AI could not clear it up.");
  }
  if (input.modelWantsSkip) return { kind: "skip", reason: "model_skip" };
  // A plain text message that only needs acknowledging gets no "we've noted it" (that is for slips and references).
  if (input.modelWantsAck) return /\bthank|shukri|شکریہ/i.test(text) ? answer(thanksReply(languageOf()), languageOf()) : answer(softAcknowledgement(languageOf()), languageOf());
  if (
    input.modelWantsBalanceInquiry ||
    (input.modelWantsHandoff && isModelHandoffForBalanceInquiry(input.modelHandoffReason, text))
  ) {
    return resolveBalanceDecision(Boolean(input.modelWantsPaymentDetails) || asksHowToPayOrBankDetails(text), "balance");
  }
  if (input.modelWantsDueDateInquiry) {
    return resolveBalanceDecision(Boolean(input.modelWantsPaymentDetails) || asksHowToPayOrBankDetails(text), "due_date");
  }
  // A real handoff, but only when the model says what the customer needs. A bare "handoff" with no reason is
  // treated as "unclear", so a vague model answer can no longer pause the whole conversation.
  if (input.modelWantsHandoff && input.modelHandoffReason?.trim()) return handoff("needs_person", input.modelHandoffReason.trim());

  // Unclear or not covered by the company knowledge. Ask once; if we already asked, a person should step in.
  const clarifyOrEscalate = (): AutoReplyDecision => {
    const language = languageOf();
    if (CLARIFYING_QUESTIONS.has(lastOutbound.trim())) return handoff("confusion", "Customer's message is still unclear after one clarifying question.");
    return answer(clarifyingQuestion(language), language);
  };
  if (input.modelWantsHandoff || input.modelWantsClarify) return clarifyOrEscalate();

  const sources = input.hits.filter((hit) => Number.isFinite(hit.score) && hit.score >= behavior.retrievalCoverageThreshold).map((hit) => hit.source);
  const coverage = input.hits[0]?.score ?? 0;
  if (!sources.length || coverage < behavior.retrievalCoverageThreshold) {
    if (isServiceInquiry(text)) return answer(serviceInquiryFollowUp(languageOf()), languageOf());
    return clarifyOrEscalate();
  }
  if (input.confidence == null || input.confidence < behavior.confidenceThreshold) return clarifyOrEscalate();
  const reply = formatWhatsAppReply(input.answer ?? "");
  if (!reply) return handoff("low_confidence", "AI found no reliable answer for this question in the company knowledge.", sources);
  if (SENSITIVE_CLAIM.test(reply) || (behavior.noPricing && /(?:\$|\b(?:rs|pkr|usd|sar)\s*\d|\b\d[\d,.]*\s*(?:pkr|usd|sar|rupees?))\b/i.test(reply))) {
    return handoff("policy_violation", "Question needs a confirmed answer (price, guarantee or payment detail) before the AI can reply.", sources);
  }
  const bounded = reply.slice(0, behavior.maxReplyChars);
  return { kind: "answer", answer: bounded, language: input.language ?? behavior.defaultLanguage, confidence: input.confidence, sources };
}
