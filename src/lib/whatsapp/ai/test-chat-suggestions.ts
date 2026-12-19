import type { WhatsAppAiTimingsMs } from "./telemetry";

export const MAX_TEST_CHAT_TURNS = 24;
export const MAX_TEST_CHAT_HISTORY = 12;

export type TestChatBehaviorSnapshot = {
  tone: "friendly" | "professional" | "casual" | "formal";
  defaultLanguage: "en" | "ur" | "ur-ar";
  confidenceThreshold: number;
  retrievalCoverageThreshold: number;
  maxReplyChars: number;
  longThreadMessageThreshold: number;
  noPricing: boolean;
  blockedTopics: string[];
  instructions: string;
  notificationEmails: string[];
  handoffTemplateName: string;
  handoffTemplateLanguage: string;
  voiceTranscriptionEnabled: boolean;
  paymentReceiptMode: "off" | "assist_confirm" | "auto_record";
  paymentReceiptAutoConfidence: number;
  handoffSuggestionsEnabled: boolean;
};

export type TestChatDecision = {
  kind: "answer" | "handoff" | "skip" | string;
  answer?: string;
  reason?: string;
  code?: string;
  confidence?: number | null;
  language?: string;
};

export type TestChatSource = {
  title: string;
  excerpt: string;
  score: number;
};

export type TestChatCustomerContext =
  | { mode: "none" }
  | { mode: "sample"; amount?: number; invoiceNo?: string }
  | {
      mode: "real";
      partyId: string | null;
      phone: string;
      name: string;
      openCount?: number;
      totalOutstanding?: number;
      invoices?: Array<{ id: string; invoiceNo: string; outstanding: number }>;
    };

export type TestChatCustomerOption = {
  key: string;
  partyId: string | null;
  partyName: string;
  contactPhone: string;
  openCount: number;
  totalOutstanding: number;
  invoices: Array<{ id: string; invoiceNo: string; outstanding: number }>;
};

export type TestChatVoiceMeta = {
  status: "transcribed" | "disabled" | "failed";
  transcript?: string;
  rawTranscript?: string;
  detectedLanguage?: string | null;
  preferredReplyLanguage?: "en" | "ur" | "ur-ar";
  provider?: string;
  model?: string;
  errorReason?: string;
  errorDetail?: string;
};

export type TestChatPaymentExtraction = {
  kind: "payment_receipt" | "invoice_or_document" | "other";
  summary: string;
  transactionStatus: "completed" | "pending" | "failed" | "unknown";
  amount: number | null;
  currency: string | null;
  bankOrApp: string | null;
  transactionRef: string | null;
  transactionDate: string | null;
  senderName: string | null;
  receiverName: string | null;
  receiverAccountLast4: string | null;
  invoiceRefMentioned: string | null;
  confidence: number;
};

export type TestChatPaymentSimulation = {
  mode: "off" | "assist_confirm" | "auto_record";
  outcome: "auto_record" | "pending_review" | "duplicate" | "ignored";
  matchedReceivable: {
    id: string;
    invoiceNo: string;
    partyName: string;
    outstanding: number;
  } | null;
  openReceivablesCount: number;
  paymentKind: "full" | "partial" | null;
  remainingAfter: number | null;
  guardrailReasons: string[];
  simulatedCustomerName: string | null;
  draftReplyText: string | null;
  wouldRecordPayment: boolean;
  /** Oldest-first split suggested when the receipt may pay several invoices (never auto-recorded). */
  suggestedAllocations?: Array<{ invoiceNo: string; amount: number; outstanding: number }>;
  combined?: boolean;
  /** Amount above the total of every open invoice. */
  overpaysBy?: number;
};

export type TestChatImageMeta = {
  status: "extracted" | "disabled" | "failed";
  provider?: string;
  model?: string;
  contentSha256?: string | null;
  errorReason?: string;
  errorDetail?: string;
  extraction?: TestChatPaymentExtraction;
  paymentSimulation?: TestChatPaymentSimulation;
};

export type TestChatSimulatedPayment = {
  receivableId: string;
  invoiceNo: string;
  amount: number;
  transactionRef?: string | null;
  contentSha256?: string | null;
};

export type TestChatApiResponse = {
  decision: TestChatDecision;
  proposedReply: string | null;
  sources: TestChatSource[];
  confidence?: number | null;
  timingsMs?: WhatsAppAiTimingsMs;
  resolvedBy?: "rule" | "ai";
  usedDraftBehavior?: boolean;
  voice?: TestChatVoiceMeta;
  image?: TestChatImageMeta;
};

export type TestChatRetryPayload = {
  kind: "text" | "voice" | "image";
  text: string;
  caption?: string;
  blob?: Blob;
  mimeType?: string;
  fileName?: string;
  durationSec?: number;
  waveform?: number[];
};

export type TestChatTurn =
  | {
      id: string;
      role: "customer";
      kind?: "text" | "voice" | "image";
      text: string;
      caption?: string;
      mediaUrl?: string;
      mediaBlob?: Blob;
      mimeType?: string;
      fileName?: string;
      durationSec?: number;
      waveform?: number[];
      voiceMeta?: TestChatVoiceMeta;
      imageMeta?: TestChatImageMeta;
      createdAt: number;
    }
  | {
      id: string;
      role: "assistant";
      customerMessage: string;
      result: TestChatApiResponse;
      tone: TestChatBehaviorSnapshot["tone"];
      createdAt: number;
    }
  | {
      id: string;
      role: "error";
      customerMessage: string;
      message: string;
      retryPayload?: TestChatRetryPayload;
      createdAt: number;
    };

export type TestChatSuggestion = {
  id: string;
  label: string;
  message: string;
  kind: "knowledge" | "guardrail" | "fastpath" | "handoff";
};

export type TestChatFaqSummary = {
  id: string;
  title: string;
  activeRevisionId?: string | null;
  status?: string;
};

/** Format millisecond timing values consistently for latency metrics. */
export function formatAiLatency(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

/** Build up to 4 deduplicated, company-aware 1-click starter prompts from existing workspace state. */
export function buildTestChatSuggestions(input: {
  faqs: TestChatFaqSummary[];
  hasFiles: boolean;
  behavior: Pick<TestChatBehaviorSnapshot, "noPricing" | "blockedTopics" | "defaultLanguage">;
}): TestChatSuggestion[] {
  const candidates: TestChatSuggestion[] = [];

  const readyFaq =
    input.faqs.find((faq) => faq.title.trim() && (faq.status === "ready" || Boolean(faq.activeRevisionId))) ??
    input.faqs.find((faq) => faq.title.trim());

  if (readyFaq) {
    const title = readyFaq.title.trim();
    const label = title.length <= 42 ? title : `${title.slice(0, 39).trimEnd()}…`;
    candidates.push({
      id: `faq-${readyFaq.id}`,
      label,
      message: title.slice(0, 240),
      kind: "knowledge",
    });
  } else if (input.hasFiles) {
    candidates.push({
      id: "files-services",
      label: "Ask: services",
      message: "What services do you offer?",
      kind: "knowledge",
    });
  }

  if (input.behavior.noPricing) {
    candidates.push({
      id: "guardrail-pricing",
      label: "Test: pricing rule",
      message: "How much do your services cost?",
      kind: "guardrail",
    });
  } else {
    const firstBlocked = input.behavior.blockedTopics.find((topic) => topic.trim())?.trim();
    if (firstBlocked) {
      const shortTopic = firstBlocked.length <= 22 ? firstBlocked : `${firstBlocked.slice(0, 20).trimEnd()}…`;
      candidates.push({
        id: "guardrail-blocked",
        label: `Test: ${shortTopic}`,
        message: `Can you help me with ${firstBlocked}?`,
        kind: "guardrail",
      });
    }
  }

  if (input.behavior.defaultLanguage === "ur") {
    candidates.push({
      id: "fastpath-ur",
      label: "Roman Urdu",
      message: "Assalam o Alaikum, aap ki timings kya hain?",
      kind: "fastpath",
    });
  } else if (input.behavior.defaultLanguage === "ur-ar") {
    candidates.push({
      id: "fastpath-ur-ar",
      label: "اردو سلام",
      message: "السلام علیکم",
      kind: "fastpath",
    });
  } else {
    candidates.push({
      id: "fastpath-en",
      label: "Greeting",
      message: "Assalam o Alaikum",
      kind: "fastpath",
    });
  }

  candidates.push({
    id: "handoff-person",
    label: "Human handoff",
    message: "I want to speak with a person",
    kind: "handoff",
  });

  const seen = new Set<string>();
  const unique: TestChatSuggestion[] = [];
  for (const item of candidates) {
    const key = item.message.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= 4) break;
  }
  return unique;
}

/**
 * Convert visible chat turns into bounded `{ direction, text }` history for `/knowledge/test`.
 * Skips failed customer turns, preserves transcribed voice and extracted image summaries,
 * and omits outbound messages for handoff/skip decisions.
 */
export function buildSyntheticHistory(turns: TestChatTurn[]): Array<{ direction: "inbound" | "outbound"; text: string }> {
  const history: Array<{ direction: "inbound" | "outbound"; text: string }> = [];
  for (let index = 0; index < turns.length; index++) {
    const turn = turns[index]!;
    if (turn.role === "customer") {
      if (turns[index + 1]?.role === "error") continue;
      if (turn.kind === "voice") {
        const transcript = turn.voiceMeta?.status === "transcribed" ? turn.voiceMeta.transcript?.trim() : "";
        const text = transcript
          ? `[Voice message]: ${transcript}`.slice(0, 2000)
          : "[customer sent a voice message]";
        history.push({ direction: "inbound", text });
        continue;
      }
      if (turn.kind === "image") {
        const caption = (turn.caption ?? turn.text ?? "").trim();
        const extraction = turn.imageMeta?.extraction;
        let text = "";
        if (extraction?.kind === "payment_receipt") {
          const amount = typeof extraction.amount === "number" && Number.isFinite(extraction.amount) && extraction.amount > 0
            ? extraction.amount
            : null;
          const bank = extraction.bankOrApp?.trim() ?? "";
          const label = amount
            ? `[Payment receipt: PKR ${amount.toLocaleString("en-PK")}${bank ? ` via ${bank}` : ""}]`
            : "[Payment receipt screenshot]";
          text = caption ? `${label} ${caption}` : label;
        } else if (extraction?.summary?.trim()) {
          const label = `[Image: ${extraction.summary.trim()}]`;
          text = caption ? `${label} ${caption}` : label;
        } else {
          text = caption || "[customer sent an image]";
        }
        history.push({ direction: "inbound", text: text.slice(0, 2000) });
        continue;
      }
      const text = turn.text.trim().slice(0, 2000);
      if (text) history.push({ direction: "inbound", text });
    } else if (turn.role === "assistant" && turn.result.decision.kind === "answer") {
      const reply = turn.result.proposedReply?.trim().slice(0, 2000);
      if (reply) history.push({ direction: "outbound", text: reply });
    }
  }
  return history.slice(-MAX_TEST_CHAT_HISTORY);
}

/**
 * Extracts prior valid simulated payment receipt turns in the active sandbox session so subsequent
 * receipts and balance inquiries in the same test thread reflect cumulative partial/full payments
 * and session-level duplicate detection without mutating database tables.
 */
export function buildSimulatedPayments(turns: readonly TestChatTurn[]): TestChatSimulatedPayment[] {
  const payments: TestChatSimulatedPayment[] = [];
  for (const turn of turns) {
    if (turn.role !== "assistant") continue;
    const image = turn.result.image;
    const extraction = image?.extraction;
    const sim = image?.paymentSimulation;
    if (
      !extraction ||
      extraction.kind !== "payment_receipt" ||
      typeof extraction.amount !== "number" ||
      !Number.isFinite(extraction.amount) ||
      extraction.amount <= 0 ||
      !sim?.matchedReceivable?.id
    ) {
      continue;
    }
    const validSimulatedSettlement =
      sim.guardrailReasons.length === 0 &&
      (sim.paymentKind === "full" || sim.paymentKind === "partial") &&
      (sim.outcome === "auto_record" ||
        (sim.outcome === "pending_review" && sim.mode === "assist_confirm"));
    if (!validSimulatedSettlement) continue;

    payments.push({
      receivableId: sim.matchedReceivable.id,
      invoiceNo: sim.matchedReceivable.invoiceNo,
      amount: Math.round(extraction.amount * 100) / 100,
      transactionRef: extraction.transactionRef?.trim() || null,
      contentSha256: image?.contentSha256?.trim() || null,
    });
  }
  return payments;
}

/** Deterministic fingerprint of reply-affecting behavior fields to detect edits since last test run. */
export function behaviorFingerprint(behavior: TestChatBehaviorSnapshot): string {
  return JSON.stringify({
    tone: behavior.tone,
    defaultLanguage: behavior.defaultLanguage,
    confidenceThreshold: behavior.confidenceThreshold,
    retrievalCoverageThreshold: behavior.retrievalCoverageThreshold,
    maxReplyChars: behavior.maxReplyChars,
    longThreadMessageThreshold: behavior.longThreadMessageThreshold,
    noPricing: behavior.noPricing,
    blockedTopics: behavior.blockedTopics,
    instructions: behavior.instructions,
    voiceTranscriptionEnabled: behavior.voiceTranscriptionEnabled,
    paymentReceiptMode: behavior.paymentReceiptMode,
    paymentReceiptAutoConfidence: behavior.paymentReceiptAutoConfidence,
  });
}

const SKIP_LABELS: Record<string, string> = {
  acknowledgement: "Acknowledgement",
  model_skip: "No reply needed",
  reaction: "Reaction",
  sticker: "Sticker",
  disabled: "Automation off",
  paused: "Conversation paused",
};

/** Plain-language label for a skip decision reason. */
export function describeSkipReason(reason?: string): string {
  if (!reason) return "No reply needed";
  return SKIP_LABELS[reason] ?? reason.replace(/_/g, " ");
}

const HANDOFF_LABELS: Record<string, string> = {
  policy_violation: "Company rule",
  asks_human: "Asked for a person",
  frustration: "Complaint / frustration",
  account_question: "Account detail",
  provider_failure: "AI unavailable",
  low_confidence: "Low confidence",
  low_retrieval_coverage: "Low relevance",
  unsupported_content: "Unsupported message",
  message_threshold: "Long thread",
  confusion: "Needs clarification",
  needs_person: "Needs a teammate",
};

/** Plain-language label for a handoff decision code. */
export function describeHandoffCode(code?: string): string {
  if (!code) return "Needs a teammate";
  return HANDOFF_LABELS[code] ?? code.replace(/_/g, " ");
}
