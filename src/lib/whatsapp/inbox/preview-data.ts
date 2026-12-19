import type { OpenReceivableOption } from "@/components/whatsapp/inbox/payment-proof-card";
import { filterAndRankConversationsLocally } from "./search";
import type { Conversation, InboxMessage, InboxPaymentProofPayload } from "./types";

export const PREVIEW_CONVERSATION_ID = "preview-sana-khan";
/** Demo thread: a customer's transfer slip matched against several open invoices. */
export const PAYMENT_DEMO_CONVERSATION_ID = "preview-payment-slip";
/** Payment-state lab: one scenario per receipt state, for auditing the card UI and UX. */
export const PAYMENT_STATES_CONVERSATION_ID = "preview-payment-states";
export const PAYMENT_NO_INVOICES_CONVERSATION_ID = "preview-payment-no-invoices";
/** Combined-payment lab: one receipt that pays several open invoices (suggested split, overpayment, recorded). */
export const PAYMENT_COMBINED_CONVERSATION_ID = "preview-payment-combined";

const conversations = [
  {
    id: PREVIEW_CONVERSATION_ID,
    profileName: "Sana Khan",
    recipient: "923001234567",
    preview: "Could you share the revised quotation with delivery included?",
    unread: 3,
    lastMessageMinutesAgo: 18,
    lastInboundMinutesAgo: 18,
  },
  {
    id: "preview-ahmed-trading",
    profileName: "Ahmed Trading",
    recipient: "923122234567",
    preview: "The shipment arrived today. Thank you.",
    unread: 1,
    lastMessageMinutesAgo: 74,
    lastInboundMinutesAgo: 74,
  },
  {
    id: "preview-ayesha-ceramics",
    profileName: "Ayesha Ceramics",
    recipient: "923334445566",
    preview: "I have received the invoice. Please share the payment details.",
    unread: 0,
    lastMessageMinutesAgo: 1660,
    lastInboundMinutesAgo: 1700,
  },
  {
    id: "preview-zainab-company",
    profileName: "Zainab & Co.",
    recipient: "923456789012",
    preview: "Please send the latest product catalogue.",
    unread: 2,
    lastMessageMinutesAgo: 42,
    lastInboundMinutesAgo: 42,
  },
  {
    id: "preview-bilal-engineering",
    profileName: "Bilal Engineering",
    recipient: "923001112233",
    preview: "Can your team deliver on Monday?",
    unread: 0,
    lastMessageMinutesAgo: 1880,
    lastInboundMinutesAgo: 1900,
  },
  {
    id: "preview-north-star",
    profileName: "North Star Supplies",
    recipient: "923156789012",
    preview: "Payment was sent this morning. I have attached the slip.",
    unread: 4,
    lastMessageMinutesAgo: 7,
    lastInboundMinutesAgo: 7,
  },
  {
    id: "preview-hira-boutique",
    profileName: "Hira Boutique",
    recipient: "923009876543",
    preview: "Please reserve these designs for us.",
    unread: 0,
    lastMessageMinutesAgo: 221,
    lastInboundMinutesAgo: 221,
  },
  {
    id: "preview-farooq-autos",
    profileName: "Farooq Autos",
    recipient: "923219876543",
    preview: "I will confirm the quantities this evening.",
    unread: 0,
    lastMessageMinutesAgo: 532,
    lastInboundMinutesAgo: 532,
  },
  {
    id: "preview-mariam-textiles",
    profileName: "Mariam Textiles",
    recipient: "923008765432",
    preview: "Thank you, the order is confirmed.",
    unread: 0,
    lastMessageMinutesAgo: 2880,
    lastInboundMinutesAgo: 2920,
  },
  {
    id: PAYMENT_DEMO_CONVERSATION_ID,
    profileName: "Hassan Enterprises",
    recipient: "923211234567",
    preview: "Done. The transfer went through this morning. I have attached the slip.",
    unread: 2,
    lastMessageMinutesAgo: 9,
    lastInboundMinutesAgo: 9,
  },
  {
    id: PAYMENT_STATES_CONVERSATION_ID,
    profileName: "Payment States Lab",
    recipient: "923000000001",
    preview: "Scenario 15 · Dismissed by staff",
    unread: 0,
    lastMessageMinutesAgo: 1,
    lastInboundMinutesAgo: 1,
  },
  {
    id: PAYMENT_NO_INVOICES_CONVERSATION_ID,
    profileName: "Payment Lab · No Invoices",
    recipient: "923000000002",
    preview: "Scenario 16 · customer has no open invoices",
    unread: 1,
    lastMessageMinutesAgo: 2,
    lastInboundMinutesAgo: 2,
  },
  {
    id: PAYMENT_COMBINED_CONVERSATION_ID,
    profileName: "Payment Lab · Combined",
    recipient: "923000000003",
    preview: "Scenario 6 · combined payment, one invoice already recorded",
    unread: 1,
    lastMessageMinutesAgo: 0,
    lastInboundMinutesAgo: 0,
  },
];

const PAYMENT_DEMO_PROOF: InboxPaymentProofPayload = {
  receiptId: "preview-receipt-hassan-1",
  status: "pending_review",
  amount: 120000,
  currency: "PKR",
  bankName: "HBL",
  transactionRef: "0047812936",
  transactionStatus: "Completed",
  confidence: 0.94,
  matchedReceivableId: null,
  matchedInvoiceNo: null,
  paymentId: null,
  paymentKind: null,
  remainingAfter: null,
  guardrailReasons: ["ambiguous_multiple_invoices"],
};

/** Open invoices for Hassan Enterprises: staff pick the one the transfer settles. */
export const PAYMENT_DEMO_RECEIVABLES: OpenReceivableOption[] = [
  {
    id: "preview-rcv-si-0031",
    referenceNo: "REC-0031",
    latestInvoiceNo: "SI-0031",
    partyName: "Hassan Enterprises",
    amountTotal: 120000,
    amountPaid: 0,
    outstanding: 120000,
    dueDate: "2026-11-20",
    status: "open",
  },
  {
    id: "preview-rcv-si-0034",
    referenceNo: "REC-0034",
    latestInvoiceNo: "SI-0034",
    partyName: "Hassan Enterprises",
    amountTotal: 95000,
    amountPaid: 30000,
    outstanding: 65000,
    dueDate: "2026-12-05",
    status: "partial",
  },
  {
    id: "preview-rcv-si-0038",
    referenceNo: "REC-0038",
    latestInvoiceNo: "SI-0038",
    partyName: "Hassan Enterprises",
    amountTotal: 48500,
    amountPaid: 0,
    outstanding: 48500,
    dueDate: "2026-12-10",
    status: "open",
  },
  {
    id: "preview-rcv-si-0041",
    referenceNo: "REC-0041",
    latestInvoiceNo: "SI-0041",
    partyName: "Hassan Enterprises",
    amountTotal: 210000,
    amountPaid: 0,
    outstanding: 210000,
    dueDate: "2026-12-28",
    status: "open",
  },
];

export function getPreviewOpenReceivables(conversationId: string): OpenReceivableOption[] {
  if (conversationId === PAYMENT_STATES_CONVERSATION_ID) return LAB_RECEIVABLES;
  if (conversationId === PAYMENT_COMBINED_CONVERSATION_ID) return COMBINED_LAB_RECEIVABLES;
  if (conversationId === PAYMENT_DEMO_CONVERSATION_ID) return PAYMENT_DEMO_RECEIVABLES;
  return [];
}

const LAB_RECEIVABLES: OpenReceivableOption[] = [
  {
    id: "lab-rcv-si-0101",
    referenceNo: "REC-0101",
    latestInvoiceNo: "SI-0101",
    partyName: "Payment States Lab",
    amountTotal: 120000,
    amountPaid: 0,
    outstanding: 120000,
    dueDate: "2026-11-15",
    status: "open",
  },
  {
    id: "lab-rcv-si-0102",
    referenceNo: "REC-0102",
    latestInvoiceNo: "SI-0102",
    partyName: "Payment States Lab",
    amountTotal: 95000,
    amountPaid: 30000,
    outstanding: 65000,
    dueDate: "2026-12-01",
    status: "partial",
  },
  {
    id: "lab-rcv-si-0103",
    referenceNo: "REC-0103",
    latestInvoiceNo: "SI-0103",
    partyName: "Payment States Lab",
    amountTotal: 48500,
    amountPaid: 0,
    outstanding: 48500,
    dueDate: "2026-12-10",
    status: "open",
  },
];

/** Open invoices for the combined-payment lab: three of PKR 2,000 and one part-paid PKR 3,500. */
const COMBINED_LAB_RECEIVABLES: OpenReceivableOption[] = [
  {
    id: "combined-rcv-si-0201",
    referenceNo: "REC-0201",
    latestInvoiceNo: "SI-0201",
    partyName: "Payment Lab · Combined",
    amountTotal: 2000,
    amountPaid: 0,
    outstanding: 2000,
    dueDate: "2026-11-05",
    status: "open",
  },
  {
    id: "combined-rcv-si-0202",
    referenceNo: "REC-0202",
    latestInvoiceNo: "SI-0202",
    partyName: "Payment Lab · Combined",
    amountTotal: 2000,
    amountPaid: 0,
    outstanding: 2000,
    dueDate: "2026-11-12",
    status: "open",
  },
  {
    id: "combined-rcv-si-0203",
    referenceNo: "REC-0203",
    latestInvoiceNo: "SI-0203",
    partyName: "Payment Lab · Combined",
    amountTotal: 2000,
    amountPaid: 0,
    outstanding: 2000,
    dueDate: "2026-11-20",
    status: "open",
  },
  {
    id: "combined-rcv-si-0204",
    referenceNo: "REC-0204",
    latestInvoiceNo: "SI-0204",
    partyName: "Payment Lab · Combined",
    amountTotal: 5000,
    amountPaid: 1500,
    outstanding: 3500,
    dueDate: "2026-12-10",
    status: "partial",
  },
];

function labProof(n: number, overrides: Partial<InboxPaymentProofPayload>): InboxPaymentProofPayload {
  return {
    receiptId: `preview-lab-receipt-${n}`,
    status: "pending_review",
    amount: 120000,
    currency: "PKR",
    bankName: "HBL",
    transactionRef: `LAB${String(n).padStart(6, "0")}`,
    transactionStatus: "Completed",
    confidence: 0.93,
    matchedReceivableId: null,
    matchedInvoiceNo: null,
    paymentId: null,
    paymentKind: null,
    remainingAfter: null,
    guardrailReasons: [],
    ...overrides,
  };
}

type LabScenario = { note: string; proof: InboxPaymentProofPayload };

const LAB_SCENARIOS: LabScenario[] = [
  { note: "Pending · amount matches several open invoices", proof: labProof(1, { amount: 120000, guardrailReasons: ["ambiguous_multiple_invoices"] }) },
  { note: "Pending · single exact match, pre-selected", proof: labProof(2, { amount: 65000, matchedReceivableId: "lab-rcv-si-0102", matchedInvoiceNo: "SI-0102" }) },
  { note: "Pending · low OCR confidence", proof: labProof(3, { amount: 48500, confidence: 0.51, guardrailReasons: ["low_confidence"] }) },
  { note: "Pending · amount above open balance", proof: labProof(4, { amount: 150000, guardrailReasons: ["overpayment_exceeds_outstanding"] }) },
  { note: "Pending · transfer not completed", proof: labProof(5, { amount: 48500, transactionStatus: "Pending", guardrailReasons: ["transaction_not_completed"] }) },
  { note: "Pending · unsupported currency", proof: labProof(6, { amount: 48500, currency: "USD", guardrailReasons: ["unsupported_currency"] }) },
  { note: "Pending · amount unreadable", proof: labProof(7, { amount: null, guardrailReasons: ["missing_or_invalid_amount"] }) },
  { note: "Pending · receiver bank mismatch (hidden reason)", proof: labProof(8, { amount: 48500, matchedReceivableId: "lab-rcv-si-0103", matchedInvoiceNo: "SI-0103", guardrailReasons: ["receiver_bank_mismatch"] }) },
  { note: "Auto-recorded · full payment", proof: labProof(9, { status: "auto_recorded", amount: 48500, matchedReceivableId: "lab-rcv-si-0103", matchedInvoiceNo: "SI-0103", paymentId: "lab-pay-9", paymentKind: "full", remainingAfter: 0 }) },
  { note: "Auto-recorded · partial payment", proof: labProof(10, { status: "auto_recorded", amount: 30000, matchedReceivableId: "lab-rcv-si-0102", matchedInvoiceNo: "SI-0102", paymentId: "lab-pay-10", paymentKind: "partial", remainingAfter: 35000 }) },
  { note: "Confirmed by staff · partial payment", proof: labProof(11, { status: "confirmed", amount: 20000, matchedReceivableId: "lab-rcv-si-0101", matchedInvoiceNo: "SI-0101", paymentId: "lab-pay-11", paymentKind: "partial", remainingAfter: 100000 }) },
  { note: "Duplicate · same image", proof: labProof(12, { status: "duplicate", amount: 48500, guardrailReasons: ["duplicate_image"] }) },
  { note: "Duplicate · same transaction reference", proof: labProof(13, { status: "duplicate", amount: 48500, guardrailReasons: ["duplicate_transaction_ref"] }) },
  { note: "Dismissed · not a payment receipt", proof: labProof(14, { status: "rejected", amount: null, guardrailReasons: ["not_payment_receipt"] }) },
  { note: "Dismissed by staff", proof: labProof(15, { status: "rejected", amount: 20000 }) },
];

function split(...rows: Array<[no: string, amount: number, outstanding: number]>) {
  return rows.map(([invoiceNo, amount, outstanding]) => ({
    receivableId: `combined-rcv-${invoiceNo.toLowerCase()}`,
    invoiceNo,
    amount,
    outstanding,
  }));
}

const COMBINED_SCENARIOS: LabScenario[] = [
  {
    note: "Pending · PKR 6,000 pays three PKR 2,000 invoices",
    proof: labProof(101, {
      amount: 6000,
      guardrailReasons: ["ambiguous_multiple_invoices"],
      suggestedAllocations: split(["SI-0201", 2000, 2000], ["SI-0202", 2000, 2000], ["SI-0203", 2000, 2000]),
    }),
  },
  {
    note: "Pending · PKR 5,000 covers two invoices and part of a third",
    proof: labProof(102, {
      amount: 5000,
      guardrailReasons: ["ambiguous_multiple_invoices"],
      suggestedAllocations: split(["SI-0201", 2000, 2000], ["SI-0202", 2000, 2000], ["SI-0203", 1000, 2000]),
    }),
  },
  {
    note: "Pending · PKR 7,500 runs into the part-paid invoice",
    proof: labProof(103, {
      amount: 7500,
      guardrailReasons: ["ambiguous_multiple_invoices"],
      suggestedAllocations: split(
        ["SI-0201", 2000, 2000],
        ["SI-0202", 2000, 2000],
        ["SI-0203", 2000, 2000],
        ["SI-0204", 1500, 3500],
      ),
    }),
  },
  {
    note: "Pending · PKR 11,000 is more than all open invoices (PKR 9,500)",
    proof: labProof(104, {
      amount: 11000,
      guardrailReasons: ["ambiguous_multiple_invoices", "overpayment_exceeds_all_open"],
      overpaysBy: 1500,
    }),
  },
  {
    note: "Confirmed by staff · combined payment recorded",
    proof: labProof(105, {
      status: "confirmed",
      amount: 6000,
      matchedReceivableId: "combined-rcv-si-0201",
      matchedInvoiceNo: "SI-0201, SI-0202, SI-0203",
      paymentId: "combined-pay-1",
      allocations: [
        { receivableId: "combined-rcv-si-0201", invoiceNo: "SI-0201", amount: 2000, paymentId: "combined-pay-1", remainingAfter: 0, paymentKind: "full" },
        { receivableId: "combined-rcv-si-0202", invoiceNo: "SI-0202", amount: 2000, paymentId: "combined-pay-2", remainingAfter: 0, paymentKind: "full" },
        { receivableId: "combined-rcv-si-0203", invoiceNo: "SI-0203", amount: 2000, paymentId: "combined-pay-3", remainingAfter: 0, paymentKind: "full" },
      ],
    }),
  },
  {
    note: "Pending · combined payment stopped part-way, confirm again to continue",
    proof: labProof(106, {
      amount: 5000,
      guardrailReasons: ["ambiguous_multiple_invoices"],
      suggestedAllocations: split(["SI-0202", 2000, 2000], ["SI-0203", 1000, 2000]),
      allocations: [
        { receivableId: "combined-rcv-si-0200", invoiceNo: "SI-0200", amount: 2000, paymentId: "combined-pay-0", remainingAfter: 0, paymentKind: "full" },
      ],
    }),
  },
];

const LAB_NO_INVOICE_SCENARIOS: LabScenario[] = [
  { note: "Pending · customer has no open invoices", proof: labProof(16, { amount: 48500, guardrailReasons: ["no_open_receivable"] }) },
];

function buildLabThread(
  person: { id: string; profileName: string; recipient: string; preview: string; unread: number },
  scenarios: LabScenario[],
) {
  const now = Date.now();
  const messages: InboxMessage[] = [];
  const attachments: Record<string, { id: string; mime: string; filename: string; state: string }> = {};
  let minutes = scenarios.length * 10 + 5;
  scenarios.forEach((scenario, index) => {
    const n = index + 1;
    const textId = `preview-message-${person.id}-${n}-text`;
    messages.push({
      id: textId,
      seq: messages.length + 1,
      providerMessageId: textId,
      direction: "inbound",
      status: "received",
      payload: { type: "text", text: `Scenario ${n} · ${scenario.note}` },
      createdAt: new Date(now - minutes * 60_000).toISOString(),
      error: "",
    });
    minutes -= 5;
    const slipId = `preview-message-${person.id}-${n}-slip`;
    const attachmentId = `preview:lab-slip-${person.id}-${n}`;
    messages.push({
      id: slipId,
      seq: messages.length + 1,
      providerMessageId: slipId,
      direction: "inbound",
      status: "received",
      payload: {
        type: "document",
        attachmentId,
        caption: "Transfer slip · sample PDF",
        paymentProof: scenario.proof,
      },
      createdAt: new Date(now - minutes * 60_000).toISOString(),
      error: "",
    });
    minutes -= 5;
    attachments[attachmentId] = {
      id: attachmentId,
      mime: "application/pdf",
      filename: `transfer-slip-${n}.pdf`,
      state: "ready",
    };
  });
  const last = messages.at(-1);
  return {
    attachments,
    conversation: {
      id: person.id,
      profileName: person.profileName,
      recipient: person.recipient,
      preview: person.preview,
      unread: person.unread,
      lastMessageAt: last?.createdAt ?? new Date(now).toISOString(),
      lastInboundAt: last?.createdAt ?? new Date(now).toISOString(),
    },
    messages,
    hasMore: false,
    party: {
      name: person.profileName,
      phone: `+${person.recipient}`,
      email: `orders@${person.id.replace("preview-", "").replaceAll("-", ".")}.example`,
      address: "Gulberg, Lahore",
      kind: "Customer",
    },
  };
}

// Slip message index is 4 (see the payment-demo branch below).
const PAYMENT_DEMO_SAMPLES: Array<Array<string | number>> = [
  [2880, "Assalamu alaikum. We would like to pay the outstanding invoices this week."],
  [2850, "Walaikum assalam, Hassan. Sure. Let us know the amount and which invoices to clear.", "outbound", "read"],
  [2790, "We have four open invoices: SI-0031, SI-0034, SI-0038 and SI-0041. We will pay SI-0031 in full."],
  [2760, "Noted. Please share the transfer slip once it is done.", "outbound", "delivered"],
  [9, "Done. The transfer went through this morning. I have attached the slip."],
];

export function getPreviewList(query = "", unreadOnly = false) {
  const now = Date.now();
  const allRows: Conversation[] = conversations.map((c) => ({
    id: c.id,
    profileName: c.profileName,
    recipient: c.recipient,
    preview: c.preview,
    unread: c.unread,
    lastMessageAt: new Date(
      now - c.lastMessageMinutesAgo * 60_000,
    ).toISOString(),
    lastInboundAt: new Date(
      now - c.lastInboundMinutesAgo * 60_000,
    ).toISOString(),
  }));
  const rows = filterAndRankConversationsLocally(allRows, query, { unreadOnly });

  return {
    conversations: rows,
    hasMore: false,
    unread: conversations.reduce((total, c) => total + c.unread, 0),
    verified: false,
    ready: true,
    canSend: false,
  };
}

export function getPreviewThread(id: string) {
  const person = conversations.find((c) => c.id === id) ?? conversations[0];
  const now = Date.now();
  if (person.id === PAYMENT_STATES_CONVERSATION_ID) return buildLabThread(person, LAB_SCENARIOS);
  if (person.id === PAYMENT_NO_INVOICES_CONVERSATION_ID) return buildLabThread(person, LAB_NO_INVOICE_SCENARIOS);
  if (person.id === PAYMENT_COMBINED_CONVERSATION_ID) return buildLabThread(person, COMBINED_SCENARIOS);
  const selected = person.id === PREVIEW_CONVERSATION_ID;
  const paymentDemo = person.id === PAYMENT_DEMO_CONVERSATION_ID;
  const samples = paymentDemo
    ? PAYMENT_DEMO_SAMPLES
    : selected
    ? [
        [
          2880,
          "Assalamu alaikum. We are reviewing suppliers for our new office.",
        ],
        [
          2854,
          "Wa alaikum assalam, Sana. I can help with that. What items do you need?",
          "outbound",
          "read",
        ],
        [2810, "We need desks, visitor chairs and a few storage cabinets."],
        [
          2778,
          "I will prepare a quotation with the available options.",
          "outbound",
          "read",
        ],
        [2680, "Please include delivery to our Lahore office."],
        [
          2651,
          "Of course. I have added delivery and an estimated lead time.",
          "outbound",
          "delivered",
        ],
        [1980, "Could you also show the payment terms?"],
        [
          1952,
          "The quotation includes our standard 30-day payment terms.",
          "outbound",
          "read",
        ],
        [1420, "That works. Can you send the updated version?"],
        [
          1395,
          "I have shared the updated quotation for your review.",
          "outbound",
          "read",
          "template",
        ],
        [
          790,
          "I have looked through it. Could you confirm the chair fabric options?",
        ],
        [
          766,
          "We have charcoal, navy and sand. I can send the swatches.",
          "outbound",
          "delivered",
        ],
        [260, "Navy sounds good. Please keep the desk finish in walnut."],
        [
          238,
          "Noted. I will update both selections and add delivery.",
          "outbound",
          "sent",
        ],
        [18, "Could you share the revised quotation with delivery included?"],
      ]
    : [
        [
          person.lastMessageMinutesAgo + 250,
          `Hello, this is ${person.profileName}. I had a question about our recent order.`,
        ],
        [
          person.lastMessageMinutesAgo + 220,
          "Thanks for reaching out. I can check that for you.",
          "outbound",
          "read",
        ],
        [
          person.lastInboundMinutesAgo,
          "Could you confirm the delivery timing and payment details?",
        ],
        [
          person.lastMessageMinutesAgo,
          person.preview,
          person.lastInboundMinutesAgo > person.lastMessageMinutesAgo
            ? "outbound"
            : "inbound",
          person.lastInboundMinutesAgo > person.lastMessageMinutesAgo
            ? "delivered"
            : "received",
        ],
      ];

  const messages: InboxMessage[] = samples.map((sample, index) => {
    const [
      minutesAgo,
      text,
      direction = "inbound",
      status = "received",
      kind = "text",
    ] = sample;
    const messageId = `preview-message-${id}-${index + 1}`;
    const payload: InboxMessage["payload"] = {
      type: "text",
      text: String(text),
    };
    if (kind === "template") {
      payload.type = "template";
      payload.template = {
        name: "jadeedx_document_pdf",
        language: "en",
        components: [{ type: "BODY", text: String(text) }],
      };
    }
    if (selected && index === 13) {
      payload.type = "document";
      payload.attachmentId = "preview:sample-quotation";
      payload.caption = "Updated quotation · sample PDF";
    }
    if (paymentDemo && index === 4) {
      payload.type = "document";
      payload.attachmentId = "preview:payment-slip";
      payload.caption = "Bank transfer slip · sample PDF";
      payload.paymentProof = PAYMENT_DEMO_PROOF;
    }
    if (selected && index === 14) payload.replyTo = `preview-message-${id}-14`;
    if (!selected && index === 2) payload.type = "button_reply";
    return {
      id: messageId,
      seq: index + 1,
      providerMessageId: messageId,
      direction: String(direction),
      status: String(status),
      payload,
      createdAt: new Date(now - Number(minutesAgo) * 60_000).toISOString(),
      error: "",
    };
  });

  // Demo documents are PDFs; the attachment metadata makes the card use the PDF icon.
  const attachments = {
    "preview:sample-quotation": {
      id: "preview:sample-quotation",
      mime: "application/pdf",
      filename: "updated-quotation.pdf",
      state: "ready",
    },
    "preview:payment-slip": {
      id: "preview:payment-slip",
      mime: "application/pdf",
      filename: "hbl-transfer-slip.pdf",
      state: "ready",
    },
  };

  return {
    attachments,
    conversation: {
      id: person.id,
      profileName: person.profileName,
      recipient: person.recipient,
      preview: person.preview,
      unread: person.unread,
      lastMessageAt: messages.at(-1)?.createdAt ?? new Date(now).toISOString(),
      lastInboundAt: new Date(
        now - person.lastInboundMinutesAgo * 60_000,
      ).toISOString(),
    },
    messages,
    hasMore: false,
    party: {
      name: person.profileName,
      phone: `+${person.recipient}`,
      email: `orders@${person.id.replace("preview-", "").replaceAll("-", ".")}.example`,
      address: "Gulberg, Lahore",
      kind: "Customer",
    },
  };
}
