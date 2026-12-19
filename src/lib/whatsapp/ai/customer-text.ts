/**
 * Reading what a customer wrote, without a model: the language they are using and the common messages that
 * have one obvious answer (an acknowledgement, thanks, a greeting, a payment they made or promised, a receipt
 * they shared, a question about their own account).
 *
 * Written for Pakistani WhatsApp traffic: English, Roman Urdu (Urdu in Latin letters, with texting shorthand
 * such as "nhi", "kr", "bht"), and Urdu script, with the honorifics (sir, bhai, ji) people add to everything.
 * Keep this file free of imports from ./core so core can depend on it.
 */

export type CustomerLanguage = "en" | "ur" | "ur-ar";

export type FastPath =
  | "ack"
  | "thanks"
  | "salam"
  | "greeting"
  | "bot_question"
  | "payment_promise"
  | "account_question"
  | "balance_inquiry"
  | "due_date_inquiry"
  | "payment_sent"
  | "payment_reference";

export function normalizeApostrophes(text: string) {
  return text.replace(/[‘’ʼ]/g, "'");
}

/** Lower-cased words only: no punctuation or emoji, "thankssss" -> "thanks", "okkk" -> "ok". */
function ackKey(text: string) {
  return normalizeApostrophes(text)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\uFE00-\uFE0F\u200D]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/([a-z])\1{2,}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------------------------------------
// Honorifics and fillers people attach to almost every message: "Ok sir", "Ji bhai", "Theek hai ji".
// ---------------------------------------------------------------------------------------------------------

const HONORIFICS = new Set([
  "sir", "sirji", "sahab", "sahib", "saab", "janab", "madam", "mam", "maam", "baji", "apa", "bhai", "bhaijan", "bhaiya", "jan", "jaan", "bro", "boss", "dear",
  "uncle", "aunty", "ji", "jee", "g", "gee", "سر", "صاحب", "جناب", "بھائی", "باجی", "میڈم", "جی",
]);

/** "ok sir" -> "ok", "ji" -> "ji" (kept: it is the whole message), "sir" -> "sir". */
function stripHonorifics(key: string) {
  const words = key.split(" ");
  while (words.length > 1 && HONORIFICS.has(words[words.length - 1]!)) words.pop();
  while (words.length > 1 && HONORIFICS.has(words[0]!)) words.shift();
  return words.join(" ");
}

// ---------------------------------------------------------------------------------------------------------
// Nothing to answer: acknowledgements, blessings, farewells.
// ---------------------------------------------------------------------------------------------------------

const BARE_ACK = new RegExp(
  "^(?:" + [
    // English
    "ok(?:ay|ey)?(?: ok(?:ay)?)*", "k{1,2}", "alright", "all right", "fine", "noted", "got it", "gotcha", "understood", "will do", "cool", "great", "nice", "good",
    "perfect", "sure thing", "no problem", "no worries", "ok then", "okay then", "alright then", "bye", "bye bye", "good night", "goodnight", "take care",
    // Roman Urdu
    "(?:ok )?(?:theek|thik|thek) hai", "(?:theek|thik|thek)", "(?:acha|accha|achha|ache)(?: (?:theek|thik) hai)?", "samajh (?:gaya|gayi|gaye|aa gaya|aa gayi|agaya)", "ok (?:done|noted|fine|sure|got it|understood)",
    // Blessings and farewells
    "ameen", "aameen", "in ?sha ?a?l{1,2}ah", "masha? ?a?l{1,2}ah", "subhan ?allah", "alhamdulillah", "allah hafiz", "allah hafez", "khuda hafiz", "khudahafiz", "hafiz",
    // Urdu script
    "اوکے", "او کے", "ٹھیک ہے", "ٹھیک", "اچھا(?: ٹھیک ہے)?", "سمجھ (?:گیا|گئی|گئے|آ گیا|آ گئی)", "آمین", "(?:ان|انشاء|انشا) ?(?:شاء )?اللہ", "ماشاء ?اللہ", "ماشاءاللہ", "سبحان اللہ", "الحمد ?للہ", "اللہ حافظ", "خدا حافظ", "شب بخیر", "بہت اچھا", "زبردست",
  ].join("|") + ")$",
  "u",
);

/** Words that also mean "yes". They only count as an acknowledgement when the last message was not a question. */
const AMBIGUOUS_ACK = /^(?:yes|yeah|yep|yup|sure|haan|han|hn|hanji|ji haan|bilkul|zaroor|ji|jee|g|gee|جی|جی ہاں|ہاں|ہاں جی|بالکل|ضرور)$/u;
const EMOJI_ONLY = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\s‍️]+$/u;

/** Replying to our own "Assalam-o-alaikum": nothing to add. */
const WALAIKUM = /^(?:w(?:a)?\s?)?a?lai?kum\s?(?:us\s?|ul\s?)?(?:as)?salam$|^wslm$|^و\s?علیکم(?: السلام)?$/u;

// ---------------------------------------------------------------------------------------------------------
// Thanks, greetings.
// ---------------------------------------------------------------------------------------------------------

const THANKS = new RegExp(
  "^(?:ok(?:ay)?\\s+|alright\\s+|(?:acha|accha)\\s+|(?:theek|thik) hai\\s+)?(?:" + [
    "(?:thank you|thankyou|thank u|thanku|thanks|thnx|thx|tysm|ty)(?: (?:so much|very much|a lot|again|for (?:the )?(?:update|info|information|help|reply|your help|sharing(?: (?:this|that|it|the (?:details|info|information)))?|letting me know|informing me|the details|the invoice|sending (?:this|that|it|the invoice))))*",
    "(?:(?:aap ka|ap ka|apka|bohat|bahut|buhat|bohot|boht|bht|bhut) )*(?:shukriya|shukria|shukriyah|meharbani|meherbani|mehrbani)(?: (?:aap ka|ap ka|apka|bohat|bahut|buhat|bohot|boht|bht|bhut|meharbani|meherbani|mehrbani|shukriya|shukria))*",
    "jazak ?allah(?:u)?(?: (?:khair|khairan|khayr|khairun))?",
    "jazak ?allah ?khair",
    "(?:بہت )?شکریہ(?: (?:بہت|آپ کا))*", "جزاک ?اللہ(?: خیر)?", "(?:بہت )?مہربانی",
  ].join("|") + ")(?:\\s+ok(?:ay)?)?$",
  "u",
);

/** The Islamic greeting in its many spellings: Assalamualaikum, Assalam o alaikum, Salam, AOA, السلام علیکم. */
const SALAM = /^(?:a{0,2}s{1,2}alam(?:\s?[ou])?\s?al[aei]{1,2}kum(?:\s?(?:wa\s?)?rahmat\s?ull?ah(?:i)?(?:\s?wa\s?barakat\w*)?)?|a{0,2}s{1,2}alam|salaam|salam|slam|aoa|a o a|السلام علیکم(?: و رحمۃ اللہ(?: و برکاتہ)?)?|السلام عليكم|اسلام علیکم|السلام|سلام)$/u;
const GREETING = /^(?:hi+|hii+|hello+|helo+|hey+|hy|yo|hi there|hello there|hey there|good (?:morning|afternoon|evening|day)|gm)$/u;

const BOT_QUESTION = new RegExp(
  [
    String.raw`\b(?:are|r)\s+(?:you|u)\s+(?:a\s+|an\s+)?(?:chat\s?bot|bot|robot|ai|a\.i\.|human|real\s+person|machine|automated)\b`,
    String.raw`\b(?:chat\s?bot|bot|robot)\s+or\s+(?:a\s+)?(?:human|person|real)\b`,
    String.raw`\b(?:human|person)\s+or\s+(?:a\s+)?(?:chat\s?bot|bot|robot|ai)\b`,
    String.raw`\bis\s+this\s+(?:a\s+)?(?:bot|chat\s?bot|automated|ai)\b`,
    String.raw`\b(?:kya\s+)?(?:aap|ap|tum)\s+(?:ek\s+)?(?:bot|robot|insan|human|machine|real)\b`,
    "آپ\\s+(?:بوٹ|روبوٹ|انسان)",
  ].join("|"),
  "i",
);

// ---------------------------------------------------------------------------------------------------------
// Payments: promised later, already made, receipts, and questions about the customer's own account.
// ---------------------------------------------------------------------------------------------------------

/** A noun that makes a bare Roman Urdu verb ("kar dunga") unmistakably about money. */
const PAY_NOUN = String.raw`(?:payment|paise|paisay|paisa|raqam|amount|rupay|rupaye|rs|pkr|bill|invoice|dues?|baqaya|transfer|easypaisa|jazzcash|raast|cheque|cash)`;
const FUTURE_UR = String.raw`(?:(?:kar|kr|bhej|bhijwa|bhijva|transfer|jama|clear|de)\s?(?:d(?:u|oo)n\s?g[ai]|denge|dengi)|karunga|karungi|karenge|karengi|bhejunga|bhejungi|bhejenge|bhejengi|ho\s?ja(?:y|e)?e?\s?g[ai]|(?:kar|bhej)\s(?:raha|rahi)\s(?:hun|hoon|hu)|(?:karta|karti|bhejta|bhejti)\s(?:hun|hoon|hu))`;
const PAST_UR = String.raw`(?:(?:kar|kr)\s?(?:di|dia|diya|diye|chuka|chuki|chuke)|bhej\s?(?:di|dia|diya|diye|dee)|bhijwa\s?(?:di|dia|diya|diye)|jama\s?(?:kar\s?)?(?:di|dia|diya|kara\s?di|karwa\s?di|karaya|karwaya)|ho\s?(?:gayi|gai|gaya|gya|chuki|chuka)|clear\s?(?:kar\s?)?(?:di|dia|diya)|de\s?(?:di|dia|diya|diye))`;

/** Future tense only. Past tense ("payment sent") is PAYMENT_SENT and must never get the "pay by the due date" reply. */
const PAYMENT_PROMISE_EN = /\b(?:(?:(?:ok(?:ay)?|sure|yes|alright|fine)[,.! ]*)?(?:(?:i|we)(?:'ll| will)|will|going to)\s+(?:send|pay|transfer|deposit|settle|clear|make\s+(?:the\s+)?payment|(?:do|make)\s+(?:the\s+)?payment)(?:\s+(?:it|the payment|the amount|you))?|(?:the\s+)?(?:payment|amount|dues|bill)\s+will\s+be\s+(?:sent|paid|transferred|cleared|done)|(?:ok(?:ay)?|sure|yes|alright|fine)[,.! ]+(?:payment|amount|dues|bill)\s+(?:soon|shortly|later|today|tomorrow|in\s+(?:a\s+)?(?:while|bit|little\s+while|few\s+(?:minutes|hours|days))))\b/i;
const PAYMENT_PROMISE_UR_NOUN = new RegExp(String.raw`\b${PAY_NOUN}\b[^.?!\n]{0,40}\b${FUTURE_UR}\b|\b${FUTURE_UR}\b[^.?!\n]{0,40}\b${PAY_NOUN}\b`, "i");
const PAYMENT_PROMISE_UR_ALWAYS = /\b(?:bhej|bhijwa|bhijva)\s?d(?:u|oo)n\s?g[ai]\b/i;
const PAYMENT_PROMISE_URDU_SCRIPT = /(?:ادائیگی|پیسے|رقم|بل|ٹرانسفر)[^.?!؟\n]{0,30}(?:کر دوں گا|کر دوں گی|کروں گا|کروں گی|بھیج دوں گا|بھیج دوں گی|ہو جائے گی|کر دیں گے)|(?:کل|آج|جلد)[^.?!؟\n]{0,20}(?:بھیج دوں گا|بھیج دوں گی|کر دوں گا|کر دوں گی)/;

/** Past tense: the customer says the payment is made. Includes Pakistani channels and phrasing. */
const PAYMENT_SENT_EN_LONG = /\b(?:i|we)\s+(?:(?:have|had)\s+)?(?:already\s+|just\s+)?(?:paid|(?:sent|transferred|deposited)\s+(?:it|the\s+(?:payment|amount|money|cash|dues|funds|balance)|payment|amount|money|cash|dues|funds)|made\s+(?:the\s+)?(?:payment|transfer|deposit)|done\s+(?:the\s+)?(?:payment|transfer))\b|\b(?:i've|we've)\s+(?:already\s+|just\s+)?(?:paid|sent|transferred|deposited)\b|\b(?:payment|amount|dues|money|cash|funds)\s+(?:has|have|was|were)\s+(?:already\s+|just\s+)?(?:been\s+)?(?:paid|sent|transferred|deposited)\b/i;
const PAYMENT_SENT_EN_SHORT = /^(?:(?:payment|amount|money|bill|invoice)\s+)?(?:done|paid|sent|completed|made|transferred|cleared|deposited)(?:\s+(?:already|alhamdulillah|just now))?$|^(?:already\s+|just\s+)?(?:paid|sent|transferred)(?:\s+(?:it|already|just now))?$|^(?:done|sent|made)\s+(?:payment|amount)$/;
const PAYMENT_SENT_UR = new RegExp(String.raw`\b${PAY_NOUN}\b[^.?!\n]{0,40}\b${PAST_UR}\b|\b${PAST_UR}\b[^.?!\n]{0,15}\b${PAY_NOUN}\b`, "i");
const PAYMENT_SENT_URDU_SCRIPT = /(?:ادائیگی|پیسے|رقم|بل|ٹرانسفر)[^.?!؟\n]{0,30}(?:کر دی|کر دیا|بھیج دی|بھیج دیے|بھیج دیا|جمع\s*(?:کر|کرا|کروا)\s*(?:دی|دیا|دیے|دئے)|ہو گئی|ہو گیا|کر چکا|کر چکی)|(?:ہو گئی|کر دی)[^.?!؟\n]{0,15}(?:ادائیگی|پیسے)/;

export function isPaymentSentAcknowledgement(rawText: string) {
  const text = normalizeApostrophes(rawText.trim());
  if (!text) return false;
  const key = stripHonorifics(ackKey(text));
  return PAYMENT_SENT_EN_LONG.test(text) || PAYMENT_SENT_EN_SHORT.test(key) || PAYMENT_SENT_UR.test(text) || PAYMENT_SENT_URDU_SCRIPT.test(text);
}

const PAYMENT_OR_ACCOUNT_REQUEST_IN_PROMISE =
  /\b(?:how\s+much|what(?:'s|\s+is|\s+are)|kitn(?:a|i|e|ay|y)|ktny)\b|\b(?:send|share|give|tell|bhej\w*|de\s?do|dedo|dein|batao|btao|batayein)\b[^.?!\n]{0,35}\b(?:account|bank|iban|easy\s*pais[ae]y?|jazz\s*cash|sada\s*pay|naya\s*pay|raast|number|details?)\b|کتنا|کتنی|کتنے|(?:اکاؤنٹ|بینک|ایزی\s*پیس[ہہاے]|جاز\s*کیش)[^.?!؟\n]{0,25}(?:بھیج|دیں|دو|بتا)/i;

function isPaymentPromise(text: string, key: string) {
  if (PAYMENT_OR_ACCOUNT_REQUEST_IN_PROMISE.test(text)) return false;
  return PAYMENT_PROMISE_EN.test(text) || PAYMENT_PROMISE_UR_NOUN.test(key) || PAYMENT_PROMISE_UR_ALWAYS.test(key) || PAYMENT_PROMISE_URDU_SCRIPT.test(text);
}

/**
 * The customer has an account issue that genuinely needs a human (disputed/wrong/duplicate invoice,
 * payment not showing up, another/extra invoice, or requesting a statement/invoice copy/PDF).
 * Pure balance/due-amount questions are handled separately by `BALANCE_INQUIRY` when the customer
 * is identified from ERP open receivables.
 */
const ACCOUNT_QUESTION = new RegExp([
  // English: extra/duplicate/wrong/disputed invoices or payments not credited
  String.raw`\b(?:another|other|second|third|more|extra)\s+(?:invoice|invoices|bill|bills)\b`,
  String.raw`\b(?:invoice|invoices|bill|bills|balance(?!\s+sheet)|amount|dues?|baqaya|baqaaya|hisab|hisaab)\b[^.?!\n]{0,40}\b(?:wrong|incorrect|duplicate|duplicated|missing|not received|still\s+(?:unpaid|pending|showing|due)|shows?\s+(?:unpaid|pending)|galat|ghalat)\b`,
  String.raw`\b(?:wrong|incorrect|duplicate|duplicated|missing|galat|ghalat)\s+(?:invoice|invoices|bill|bills|amount|balance(?!\s+sheet)|dues?|baqaya|hisab)\b`,
  String.raw`\bwhy\s+(?:is|are)\s+(?:my|our|the)\s+(?:invoice|invoices|bill|bills|balance(?!\s+sheet)|amount|dues?)\b[^.?!\n]{0,30}\b(?:unpaid|pending|due|high|wrong|more|still)\b`,
  String.raw`\b(?:payment|amount|transfer|money)\b[^.?!\n]{0,40}\b(?:not\s+(?:been\s+)?(?:received|credited|showing|reflected|updated|shown)|(?:hasn't|has not|haven't|have not|didn't|did not)\s+(?:been\s+)?(?:reach|arrive|received?|credited|reflected))\b`,
  // English: requests for statement/ledger/invoice copies or missing invoices
  String.raw`\b(?:my|our)\s+(?:statement|account\s+statement|ledger)\b`,
  String.raw`\b(?:send|share|give|provide|forward|e-?mail|mail)\b[^.?!\n]{0,30}\b(?:invoice|invoices|bill|bills|(?<!financial\s|income\s|bank\s|profit\s|tax\s)statement|ledger)\s*(?:copy|copies|pdf|pdfs)\b`,
  String.raw`\b(?:send|share|give|provide|forward|e-?mail|mail)\b[^.?!\n]{0,20}\b(?:my|our|the)\s+(?:invoice|invoices|bill|bills|(?<!financial\s|income\s|bank\s|profit\s|tax\s)statement|ledger)\b(?![^.?!\n]{0,25}\b(?:amount|balance|total|due)\b)`,
  // Roman Urdu: extra invoice, missing invoice/bill, invoice/statement copy request, ledger check, uncredited payment
  String.raw`\b(?:aik|ek)\s+aur\s+(?:invoice|bill)\b|\b(?:dusra|doosra)\s+(?:invoice|bill)\b`,
  String.raw`\b(?:hisab|hisaab|ledger|(?<!financial\s|income\s|bank\s|profit\s|tax\s)statement)\b[^.?!\n]{0,30}\b(?:check|dekh\w*)\b`,
  String.raw`\b(?:invoice|bill|(?<!financial\s|income\s|bank\s|profit\s|tax\s)statement)\s+(?:nahi|nahin|nhi|ni)\s+(?:mila|aaya|aya|aai|aayi|mili|bheja)\b`,
  String.raw`\b(?:invoice|bill|(?<!financial\s|income\s|bank\s|profit\s|tax\s)statement|ledger)\s+(?:bhej|bhejo|bhejna|bhejiye|bhejein|bhejdo|send|dedo|de\s?do|dein|chahiye|chahie|chaiye)\b`,
  String.raw`\b(?:mera|meri|mere)\s+(?:statement|account\s+statement|ledger)\b`,
  String.raw`\b(?:payment|paise|paisay|raqam|amount)\b[^.?!\n]{0,30}\b(?:nahi|nahin|nhi)\s+(?:mili|mile|aayi|aai|pohnchi|pohnche|pohanche|pahunchi|ayi|hui|hua|aya|show|dikh|dikhai)\b|\b(?:payment|paise|paisay|raqam|amount)\b[^.?!\n]{0,30}\bshow\s+(?:nahi|nahin|nhi)\b`,
  // Urdu script: check ledger/account, missing bill/invoice, send invoice/statement, payment not received
  "(?:بقایا|بیلنس|بل|انوائس|اسٹیٹمنٹ|حساب)[^.?!؟\\n]{0,30}(?:چیک|غلط|نہیں ملا|نہیں ملی|نہیں آیا|نہیں آئی|بھیج|چاہیے|چاہئے)",
  "(?:اسٹیٹمنٹ|لیجر)[^.?!؟\\n]{0,30}(?:بھیج|چاہیے|چاہئے|دیں)",
  "(?:ادائیگی|پیسے|رقم)[^.?!؟\\n]{0,30}نہیں\\s+(?:ملی|ملے|آئی|آئے|پہنچی|پہنچے)",
].join("|"), "i");

/**
 * Customer is asking for their current due / pending / outstanding balance from open invoices.
 * Evaluated after `ACCOUNT_QUESTION` and `isPaymentSentAcknowledgement` so disputes and already-paid
 * notices never get treated as plain balance lookups.
 */
const BALANCE_INQUIRY = new RegExp([
  // English
  String.raw`\b(?:my|our)\s+(?:due\s+(?:balance|amount)|balance\s+due|outstanding(?!\s+(?:due\s+)?date)(?:\s+(?:balance|amount|dues|bill|bills|invoices?|payment))?|balance(?!\s+sheet)|amount\s+due|pending\s+(?:amount|balance|bill|bills|dues|invoices?|payment)|unpaid\s+(?:amount|balance|bill|bills|dues|invoices?)|remaining\s+(?:balance|amount|dues)|total\s+(?:due(?!\s+(?:to|date))|balance|pending|outstanding)|open\s+(?:balance|invoices?|bills?)|dues)\b`,
  String.raw`\b(?:my|our)\s+pending(?=\s*[?؟.!,\n]|\s*$)`,
  String.raw`\b(?:outstanding|pending|unpaid|remaining|open|due(?!\s+(?:to|date))|total)\s+(?:balance|amount|dues)\b`,
  String.raw`\b(?:amount\s+due|balance\s+due|pending\s+bill|pending\s+bills|pending\s+invoices?|open\s+invoices?)\b`,
  String.raw`\bhow\s+much(?:\s+(?:payment|amount|money|cash|balance|dues?))?\s+(?:(?:(?:do|should|shall|can|must|am)\s+)?(?:i|we)\s+(?:owe|(?:(?:need|have|ought|am\s+supposed)\s+to\s+)?(?:pay|make|send|transfer|clear|deposit))|to\s+(?:pay|make|send|transfer|clear|deposit))\b`,
  String.raw`\bhow\s+much(?:\s+(?:is|are))?\s+(?:my|our|the)?\s*(?:pending(?!\s+(?:due\s+)?date)|due(?!\s+(?:to|date))|outstanding(?!\s+(?:due\s+)?date)|remaining|left\s+to\s+pay|(?:payment|amount|money|cash)\s+to\s+(?:pay|send|transfer|make|clear)|to\s+(?:pay|send|transfer)|balance(?!\s+sheet)|bill|invoice|dues)\b`,
  String.raw`\bwhat(?:'s|\s+is|\s+are)?\s+(?:my|our|the)\s+(?:current\s+|total\s+)?(?:due\s+(?:balance|amount)|(?:due|pending|outstanding)(?=\s*[?؟.!,\n]|\s*$)|balance(?!\s+sheet)|outstanding\s+(?:balance|amount)|pending\s+(?:amount|balance|bill|dues)|amount\s+(?:due|to\s+(?:pay|send|transfer))|bill(?:\s+amount)?|invoice(?:\s+amount)?|dues)\b`,
  String.raw`\b(?:check|tell(?:\s+me)?|share|show(?:\s+me)?|confirm|let\s+me\s+know)\b[^.?!\n]{0,30}\b(?:my|our|the)?\s*(?:due\s+(?:balance|amount)|balance(?!\s+sheet)|pending\s+(?:amount|balance|bill|dues)|outstanding(?:\s+(?:balance|amount))?|amount\s+(?:due|to\s+(?:pay|send|transfer))|dues|due(?=\s*[?؟.!,\n]|\s*$)|invoice\s+amount|bill\s+amount|how\s+much\s+(?:money\s+|amount\s+|payment\s+)?to\s+(?:send|pay|transfer|make))\b`,
  String.raw`^\s*(?:pending|due|dues|outstanding|balance|baqaya|baqaaya|baqi|baki|hisab|hisaab|بقایا|بیلنس)\s*[?؟]+\s*$`,
  // Roman Urdu (guarded against general service pricing like "tax return ke kitne paise")
  String.raw`\b(?:baqaya|baqaaya|baqi|baki|outstanding|pending|due(?!\s+(?:to|date))|balance(?!\s+sheet)|hisab|hisaab|bill|invoice|amount|raqam)\b[^.?!\n]{0,30}\b(?:kitn(?:a|i|e|ay|y)|kya\s+(?:hai|hy|h)|bat(?:ao|aoo|aiye|aein|ayein)|btao|bta\s+(?:dein|do)|bata\s+(?:dein|do))\b`,
  String.raw`\bkitn(?:a|i|e|ay|y)\s+(?:baqaya|baqaaya|baqi|baki|bill|balance(?!\s+sheet)|outstanding|pending|due(?!\s+(?:to|date))|hisab|hisaab)\b`,
  String.raw`\bkitn(?:a|i|e|ay|y)\s+(?:reh\s+gay(?:a|i|e|ay)|reht(?:a|i|e|ay|y)|bach(?:a|i|e|ay)|bant(?:a|i|e|ay|y))\b`,
  String.raw`\b(?:mer(?:a|i|e|ay)|m(?:ai|ay|e)n(?:e|ay))\s+kitn(?:a|i|e|ay|y)\s+(?:payment|amount|p(?:ai|y|e)s(?:e|ay|a)|raqam|bill|balance|baqaya|baqaaya|baqi|baki|hisab|hisaab|pending|due(?!\s+(?:to|date)))\b`,
  String.raw`\bkitn(?:a|i|e|ay|y)\s+(?:payment|amount|p(?:ai|y|e)s(?:e|ay|a)|raqam)\s+(?:baqaya|baqaaya|baqi|baki|pending|due(?!\s+(?:to|date))|outstanding|remaining|d(?:e|y|ai)n(?:a|i|e|ay|y)|pay\s+k(?:a|e)?rn(?:a|i|e|ay|y)|k(?:a|e)?rn(?:a|i|e|ay|y)|bhejn(?:a|i|e|ay|y)|transfer\s+k(?:a|e)?rn(?:a|i|e|ay|y)|ada\s+k(?:a|e)?rn(?:a|i|e|ay|y))\b`,
  String.raw`\bkitn(?:a|i|e|ay|y)\s+(?:d(?:e|y|ai)n(?:a|i|e|ay|y)|bhejn(?:a|i|e|ay|y)|pay\s+k(?:a|e)?rn(?:a|i|e|ay|y)|ada\s+k(?:a|e)?rn(?:a|i|e|ay|y))\s+(?:hai|hain|han|hy|hn|h)\b`,
  String.raw`\bmer(?:a|i|e|ay)\s+(?:baqaya|baqaaya|baqi|baki|balance(?!\s+sheet)|pending|due(?!\s+(?:to|date))|outstanding|dues)\b`,
  String.raw`\b(?:baqaya|baqaaya|balance(?!\s+sheet)|pending\s+amount|due\s+balance)\b[^.?!\n]{0,25}\b(?:check|dekh\w*)\b`,
  // Urdu script
  "(?:بقایا|بیلنس|بل|انوائس|رقم|ادائیگی|پیمنٹ|حساب)[^.?!؟\\n]{0,30}(?:کتنا|کتنی|کتنے|بتائیں|بتا دیں|بتاؤ|کیا ہے)",
  "(?:کتنا|کتنی|کتنے)\\s+(?:بقایا|بل|بیلنس|رقم|پیسے|ادائیگی|پیمنٹ|دینا|دینے|بھیجنا|بھیجنے|بھیجنی)",
  "میرا\\s+(?:بقایا|بیلنس|بل\\s+کتنا)",
].join("|"), "i");

const PAY_TO_CLEAR_BALANCE_PURPOSE =
  /\b(?:so\s+(?:that\s+)?(?:i|we)\s+can|to|in\s+order\s+to)\s+(?:clear|pay|settle|transfer|deposit)\s+(?:the\s+|my\s+|our\s+)?(?:remaining\s+|total\s+)?(?:pending|due|outstanding|remaining|unpaid)\s+(?:balance|amount|dues|bill|bills|invoices?)\b/i;
const EXPLICIT_BALANCE_QUESTION_CUE =
  /\b(?:how\s+much|what(?:'s|\s+is|\s+are)|kitn(?:a|i|e|ay|y)|ktny|check|tell(?:\s+me)?|show(?:\s+me)?|confirm|know)\b|کتنا|کتنی|کتنے/i;

function isBalanceInquiryMessage(text: string): boolean {
  if (!BALANCE_INQUIRY.test(text)) return false;
  if (PAY_TO_CLEAR_BALANCE_PURPOSE.test(text) && !EXPLICIT_BALANCE_QUESTION_CUE.test(text)) {
    return false;
  }
  return true;
}

const CONTEXTUAL_AMOUNT_FOLLOW_UP = /^(?:how\s+much|kitn(?:a|i|e|ay|y)(?:\s+(?:hai|hain|han|hy|hn))?|کتنا(?:\s+ہے)?)\s*[?؟]*$/i;
const CONTEXTUAL_DUE_DATE_FOLLOW_UP = /^(?:(?:by\s+)?when|kab\s+tak|kb\s+tk|کب\s+تک)\s*[?؟]*$/i;
const OUTBOUND_PAYMENT_CONTEXT = /\b(?:bank|payment|balance|invoice|dues?|pending|baqaya|pkr)\b|بینک|ادائیگی|بقایا/i;

/** Tax/regulatory filing deadlines are general service questions for KB/LLM, never personal invoice due dates. */
const TAX_FILING_DEADLINE_CONTEXT =
  /\b(?:tax(?:\s+return|\s+filing)?|sales\s+tax|income\s+tax|withholding|fbr|secp|itr|e-?fil\w*|fil(?:e|ing)|returns?|wealth\s+statement|annual\s+return|audit)\b|ٹیکس|ریٹرن|گوشوار/i;

const DUE_DATE_INQUIRY = new RegExp([
  // English
  String.raw`\b(?:what(?:'s|\s+is|\s+are)?|when(?:'s|\s+is|\s+are)?|check|tell(?:\s+me)?|share|show(?:\s+me)?|confirm|let\s+me\s+know)\b[^.?!\n]{0,35}\b(?:due\s+date|last\s+date(?:\s+(?:to\s+pay|for\s+payment))?|payment\s+(?:due\s+date|deadline)|invoice\s+due\s+date|deadline\s+(?:to\s+pay|for\s+(?:my\s+|the\s+)?payment))\b`,
  String.raw`\b(?:my|our|the)?\s*(?:pending\s+|invoice\s+|bill\s+|payment\s+)?due\s+date\s*[?؟]*$`,
  String.raw`\bwhen\s+(?:is|are)\s+(?:my|our|the|it|this)\s+(?:invoice|bill|payment|balance|dues?)?\s*due\b`,
  String.raw`\b(?:when|by\s+when)\s+(?:do\s+i|should\s+i|must\s+i|do\s+we|should\s+we|to)\s+(?:pay|clear|settle|make\s+(?:the\s+)?payment)\b`,
  String.raw`\b(?:last\s+date|deadline)\s+(?:to\s+pay|for\s+(?:my\s+|the\s+)?(?:payment|invoice|bill))\b`,
  String.raw`^\s*(?:due\s+date|last\s+date|payment\s+due\s+date|invoice\s+due\s+date)\s*[?؟]*\s*$`,
  // Roman Urdu
  String.raw`\b(?:due\s+date|last\s+date|a{1,2}khri\s+t(?:a|aa)r(?:ee|i)kh)\b[^.?!\n]{0,25}\b(?:kya|kab|batao|btao|bta\s+(?:dein|do)|bata\s+(?:dein|do)|batayein|bataiye|hai|hy|h)\b`,
  String.raw`\b(?:kya|kab)\s+(?:hai|hy|h)?\s*(?:my|our|mer(?:a|i|e|ay))?\s*(?:due\s+date|last\s+date|a{1,2}khri\s+t(?:a|aa)r(?:ee|i)kh)\b`,
  String.raw`\b(?:payment|p(?:ai|y|e)s(?:e|ay|a)|raqam|bill|invoice|baqaya)\b[^.?!\n]{0,25}\b(?:kab\s+tak|kb\s+tk|kis\s+(?:date|tareekh|tarikh)\s+tak)\b`,
  String.raw`\b(?:kab\s+tak|kb\s+tk)\s+(?:pay|payment|jama|ada|clear|d(?:e|y|ai)n(?:a|e|ay|y)|bhejn(?:a|e|ay|y))\b`,
  // Urdu script
  "(?:آخری\\s+تاریخ|ڈیو\\s+ڈیٹ)[^.?!؟\\n]{0,20}(?:کیا|کب|بتائیں|بتا دیں|بتاؤ|ہے)",
  "(?:ادائیگی|پیسے|رقم|بل|انوائس)[^.?!؟\\n]{0,25}کب\\s+تک",
  "کب\\s+تک\\s+(?:ادائیگی|ادا|جمع|دینا|دینے|بھیجنا|بھیجنے)",
].join("|"), "i");

/** A shared payment reference, transaction id, receipt or slip (not a request for one). */
const PAYMENT_REFERENCE = new RegExp([
  String.raw`\b(?:ref(?:erence)?(?:\s*(?:no\.?|number|#))?|txn|trx|tid|stan|rrn|transaction(?:\s+(?:id|no\.?|number))?)\b[\s:#.\-]*[a-z]*\d`,
  String.raw`\b(?:col|inv|si|pi|po|dc|so)[-\s]?\d{2,}\b`,
  String.raw`\b(?:receipt|slip|screenshot|proof of payment|payment proof|payment confirmation|transfer confirmation|deposit slip|payment slip)\b`,
  "رسید|سلپ|اسکرین ?شاٹ|ٹرانزیکشن|حوالہ نمبر|ریفرنس",
].join("|"), "i");
const REQUEST_WORDS = new RegExp(
  String.raw`\?|؟|\b(?:send|share|give|provide|need|want|forward|what|which|how|where|when|can you|could you|copy|please|plz|pls|do|chahiye|chahie|chaiye|bhejo|bhejiye|bhejein|bhejen|bhej\s?do|bhej\s?dein|dedo|de\s?do|dein|batao|btao|batayein|bataiye|bataein|kya|kab|kahan|kidhar|kaise|kitna|kitni|kitne|kaun)\b|مجھے|چاہیے|چاہئے|بھیجیں|بھیجو|بھیج دیں|دیں|دو(?:\s|$)|کیا|کب|کہاں|کیسے|کتنا|کتنی`,
  "i",
);

// ---------------------------------------------------------------------------------------------------------
// Entry point.
// ---------------------------------------------------------------------------------------------------------

export function isContextualAmountFollowUp(rawText: string): boolean {
  const normalized = normalizeApostrophes(rawText.trim());
  return CONTEXTUAL_AMOUNT_FOLLOW_UP.test(normalized) || CONTEXTUAL_DUE_DATE_FOLLOW_UP.test(normalized);
}

/**
 * Classifies messages the AI can settle without a model call, retrieval or a person.
 * `lastOutboundText` is the previous reply from the AI or team: a bare "yes" or "ji" only counts as an
 * acknowledgement when that message was not a question.
 */
export function classifyFastPath(rawText: string, lastOutboundText = ""): FastPath | null {
  const text = normalizeApostrophes(rawText.trim());
  if (!text) return null;
  const key = ackKey(text);
  if (!key) return EMOJI_ONLY.test(text) ? "ack" : null;
  const core = stripHonorifics(key);
  if (BARE_ACK.test(core) || WALAIKUM.test(core)) return "ack";
  if (AMBIGUOUS_ACK.test(core) && !/[?؟]\s*$/.test(lastOutboundText.trim())) return "ack";
  if (THANKS.test(core)) return "thanks";
  if (SALAM.test(core)) return "salam";
  if (GREETING.test(core)) return "greeting";
  if (BOT_QUESTION.test(text)) return "bot_question";
  if (isPaymentPromise(text, key)) return "payment_promise";
  if (ACCOUNT_QUESTION.test(text)) return "account_question";
  if (isPaymentSentAcknowledgement(text)) return "payment_sent";
  if (isBalanceInquiryMessage(text)) return "balance_inquiry";
  if (DUE_DATE_INQUIRY.test(text) && !TAX_FILING_DEADLINE_CONTEXT.test(text)) return "due_date_inquiry";
  if (CONTEXTUAL_AMOUNT_FOLLOW_UP.test(text) && OUTBOUND_PAYMENT_CONTEXT.test(lastOutboundText)) return "balance_inquiry";
  if (CONTEXTUAL_DUE_DATE_FOLLOW_UP.test(text) && OUTBOUND_PAYMENT_CONTEXT.test(lastOutboundText)) return "due_date_inquiry";
  if (text.split(/\s+/).length <= 20 && PAYMENT_REFERENCE.test(text) && !REQUEST_WORDS.test(text)) return "payment_reference";
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Language.
// ---------------------------------------------------------------------------------------------------------

/** Roman Urdu words that are not English words, so one is enough to call the message Roman Urdu. */
const ROMAN_URDU_STRONG = new Set((
  "nahi nahin nhi kya kyun kyon kaise kab kahan kidhar kaun konsi kitna kitni kitne kitnay kitny ktny aap apka apki apke aapka aapki aapke mujhe mujhay mjhe mera meri mere meray hamara hamari hamare hamaray hmaray tumhara tumhari " +
  "hai hain hy tha thi hun hoon gaya gayi gai gaye gya diya diye dia dedo dijiye dijye dein karo kardo krdo kardi kar karna krna krni krny karein karain karen karunga karungi karenge karengi " +
  "bhej bhejo bhejna bhejne bhejnay bhejny bhejiye bhejein bhejta bhejti bhijwa chahiye chahie chaiye kal aaj abhi parson jaldi dobara phir lekin magar aur bhi yeh woh isko usko iska uska mein maynay mainay mene apnay apny " +
  "bilkul zaroor shukriya shukria meharbani theek thik acha accha achha paise paisay paisa pysay pyse pesay pese rupay rupaye raqam baqaya baqi baki hisab hisaab bohat bahut buhat bohot boht haan kuch koi " +
  "sakta sakti sakte raha rahi rahe rehta rehti rehte rehty bacha bachi bache banta banti bante banty dynay dyny denay dene dena dainay daine daina wala wali wale mila mili mile aaya aya aai aayi dekh dekhna dekhein dekhiye batao batana btao bta btain btayein btaye btaein batayein bataiye samajh masla thora thoda pehle baad saath sath " +
  "tareekh tarikh akhri aakhri kesay kese kaisay kidhr konsay konsy bhai bhaijan sahab janab baji salam salaam assalam assalamualaikum alaikum walaikum inshallah mashallah jazakallah jazak allah khair khairan hafiz"
).split(" "));
/** Common in Roman Urdu but also real English words, names or abbreviations, so two are needed. */
const ROMAN_URDU_WEAK = new Set("kia ap kr hu di mai maine ka ki ke ko tak kb tk ab bht han hn ji jee g ya bas pe wo".split(" "));

function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function detectCustomerLanguage(text: string, fallback: string = "en"): CustomerLanguage {
  if (/[؀-ۿ]/u.test(text)) return "ur-ar";
  const words = ackKey(text).split(" ").filter((word) => /^[a-z]+$/.test(word));
  let weak = 0;
  for (const word of words) {
    if (ROMAN_URDU_STRONG.has(word)) return "ur";
    if (ROMAN_URDU_WEAK.has(word)) weak += 1;
  }
  if (weak >= 2) return "ur";
  if (words.length) return "en";
  return fallback === "ur" || fallback === "ur-ar" ? fallback : "en";
}

/**
 * The language to reply in. A long message speaks for itself, but "Thanks", "Ok" or a captionless slip says
 * nothing about language, so those inherit what the customer was writing in recently.
 */
export function resolveCustomerLanguage(
  text: string,
  history: Array<{ direction: string; text?: string; isInternalNote?: boolean }>,
  fallback: string = "en",
): CustomerLanguage {
  const own = detectCustomerLanguage(text, fallback);
  if (own !== "en" || wordCount(text) > 3) return own;
  const recent = history.filter((message) => message.direction === "inbound" && !message.isInternalNote && message.text?.trim()).slice(-4).reverse();
  for (const message of recent) {
    if (message.text!.trim() === text.trim()) continue;
    const language = detectCustomerLanguage(message.text!, "en");
    if (language !== "en") return language;
  }
  return own === "en" && !/[a-z]/i.test(text) ? (fallback === "ur" || fallback === "ur-ar" ? fallback : "en") : own;
}
