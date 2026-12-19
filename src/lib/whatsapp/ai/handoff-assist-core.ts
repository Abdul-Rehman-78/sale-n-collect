import type { CustomerLanguage } from "./customer-text";
import type { OpenReceivableCandidate } from "./payment-proof-rules";
import { slots, type InboxTemplate } from "../inbox/types";

export type AvailableHandoffTemplate = {
  name: string;
  language: string;
  body: string;
  variables: string[];
};

export type HandoffTemplateSuggestion = {
  templateName: string;
  language: string;
  label: string;
  reason: string;
  variableValues: Record<string, string>;
};

export type RawCycleMessage = {
  id: string;
  seq: number;
  direction: string;
  status: string;
  providerMessageId?: string | null;
  createdAt: string;
  payload: Record<string, unknown>;
};

export type CycleTurn = {
  seq: number;
  direction: "inbound" | "outbound";
  text: string;
  createdAt: string;
  quotedEarlier?: string;
};

export type HandoffSuggestion = {
  label: string;
  text: string;
};

export type HandoffBillingSnapshot = {
  openCount: number;
  totalOutstanding: number;
  overdueCount: number;
  invoices: Array<{
    id: string;
    referenceNo: string;
    latestInvoiceNo: string;
    amountTotal: number;
    amountPaid: number;
    outstanding: number;
    dueDate: string | null;
    status: string;
  }>;
};

export type HandoffBriefPayload = {
  id?: string;
  needsHuman?: boolean;
  cycleAnchorAt: string | null;
  cycleMessageCount: number;
  throughMessageSeq: number;
  latestInboundSeq: number;
  /** Live 24-hour customer-care window status. When false, free-form text cannot be sent and approved templates are suggested instead. */
  replyWindowOpen: boolean;
  summary: string;
  keyPoints: string[];
  suggestedReplies: HandoffSuggestion[];
  suggestedTemplates: HandoffTemplateSuggestion[];
  billingSnapshot: HandoffBillingSnapshot;
  language: CustomerLanguage;
  cached: boolean;
  stale: boolean;
  generatedAt: string;
};

export type CachedHandoffBriefRow = {
  id?: string;
  handoffRunId?: string | null;
  cycleAnchorAt: string | null;
  cycleMessageCount: number;
  throughMessageSeq: number;
  summary: string;
  keyPoints: string[];
  suggestedReplies: unknown;
  language: CustomerLanguage;
  createdAt: string;
};

const MEDIA_FALLBACK_LABEL: Record<string, string> = {
  image: "[customer sent an image]",
  audio: "[customer sent a voice message]",
  voice: "[customer sent a voice message]",
  document: "[customer sent a document]",
  video: "[customer sent a video]",
};

export function formatCycleMessageText(direction: string, payload: Record<string, unknown>): string {
  const parts: string[] = [];
  const transcript = typeof payload.transcript === "string" ? payload.transcript.trim() : "";
  if (transcript) {
    parts.push(`[Voice]: ${transcript}`);
  }
  const paymentProof =
    payload.paymentProof && typeof payload.paymentProof === "object"
      ? (payload.paymentProof as Record<string, unknown>)
      : null;
  if (paymentProof) {
    const amount = Number(paymentProof.amount);
    const bank = typeof paymentProof.bankName === "string" ? paymentProof.bankName : "";
    const status = typeof paymentProof.status === "string" ? paymentProof.status : "";
    const inv = typeof paymentProof.matchedInvoiceNo === "string" ? paymentProof.matchedInvoiceNo : "";
    const pieces = [
      Number.isFinite(amount) && amount > 0 ? `PKR ${amount.toLocaleString("en-PK")}` : "amount unread",
      bank,
      inv,
      status ? `status: ${status}` : "",
    ].filter(Boolean);
    parts.push(`[Payment screenshot: ${pieces.join(" · ")}]`);
  }
  const imageSummary = typeof payload.imageSummary === "string" ? payload.imageSummary.trim() : "";
  if (imageSummary && !paymentProof) {
    parts.push(`[Image]: ${imageSummary}`);
  }
  const written =
    typeof payload.text === "string"
      ? payload.text.trim()
      : typeof payload.caption === "string"
        ? payload.caption.trim()
        : "";
  if (written && !/^unsupported message/i.test(written)) {
    parts.push(written);
  }
  if (!parts.length && direction === "inbound") {
    const type = typeof payload.type === "string" ? payload.type.toLowerCase() : "";
    if (MEDIA_FALLBACK_LABEL[type]) parts.push(MEDIA_FALLBACK_LABEL[type]!);
  }
  return parts.join(" ").trim();
}

/**
 * Resolves the active cycle anchor: strictly the latest timestamp between the last AI `resume`
 * event and `autoReplyActivatedAt`. Any resolved handoff cycle prior to this anchor is excluded.
 */
export function resolveCycleAnchor(
  lastResumeAt: string | null | undefined,
  autoReplyActivatedAt: string | null | undefined,
): string | null {
  const valid = [lastResumeAt, autoReplyActivatedAt]
    .filter((v): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return valid.at(-1) ?? null;
}

/**
 * Slices chronological messages strictly to the current cycle (after `cycleAnchorAt`),
 * bounding to at most `maxMessages` turns and `maxChars` total characters.
 * Preserves a single quoted snippet ONLY if a cycle message explicitly `replyTo`s a pre-cycle message.
 */
export function sliceCycleMessages(input: {
  chronological: RawCycleMessage[];
  cycleAnchorAt: string | null;
  maxMessages?: number;
  maxChars?: number;
}): { turns: CycleTurn[]; totalCycleMessages: number; throughSeq: number; latestInboundSeq: number } {
  const maxMessages = input.maxMessages ?? 15;
  const maxChars = input.maxChars ?? 3_500;
  const anchorMs = input.cycleAnchorAt ? Date.parse(input.cycleAnchorAt) : Number.NEGATIVE_INFINITY;

  const visible = input.chronological.filter((row) => {
    const p = row.payload ?? {};
    if (p.isInternalNote || p.visibility === "internal" || p.source === "system") return false;
    return row.direction === "inbound" || ["sent", "delivered", "read"].includes(row.status);
  });

  const byWamid = new Map<string, RawCycleMessage>();
  for (const row of visible) {
    if (row.providerMessageId) byWamid.set(row.providerMessageId, row);
  }

  const inCycle = visible.filter((row) => {
    if (!Number.isFinite(anchorMs)) return true;
    return Date.parse(row.createdAt) > anchorMs;
  });

  // Safety net: if the conversation has messages right at/before resume due to clock skew, fall back to latest inbound
  const working = inCycle.length > 0 ? inCycle : visible.slice(-3);

  const formatted: CycleTurn[] = [];
  for (const row of working) {
    const text = formatCycleMessageText(row.direction, row.payload ?? {});
    if (!text) continue;
    let quotedEarlier: string | undefined;
    const replyTo = typeof row.payload?.replyTo === "string" ? row.payload.replyTo : "";
    if (replyTo) {
      const target = byWamid.get(replyTo);
      if (target && Number.isFinite(anchorMs) && Date.parse(target.createdAt) <= anchorMs) {
        const snippet = formatCycleMessageText(target.direction, target.payload ?? "").slice(0, 180);
        if (snippet) quotedEarlier = snippet;
      }
    }
    formatted.push({
      seq: row.seq,
      direction: row.direction === "inbound" ? "inbound" : "outbound",
      text,
      createdAt: row.createdAt,
      ...(quotedEarlier ? { quotedEarlier } : {}),
    });
  }

  const recent = formatted.slice(-maxMessages);
  const bounded: CycleTurn[] = [];
  let usedChars = 0;
  for (let i = recent.length - 1; i >= 0; i--) {
    const turn = recent[i]!;
    const trimmed = turn.text.slice(0, 600);
    if (bounded.length > 0 && usedChars + trimmed.length > maxChars) break;
    bounded.push({ ...turn, text: trimmed });
    usedChars += trimmed.length;
  }
  bounded.reverse();

  const throughSeq = working.at(-1)?.seq ?? 0;
  const latestInboundSeq =
    [...working].reverse().find((row) => row.direction === "inbound")?.seq ?? throughSeq;

  return {
    turns: bounded,
    totalCycleMessages: working.length,
    throughSeq,
    latestInboundSeq,
  };
}

export function buildBillingSnapshot(
  candidates: OpenReceivableCandidate[],
  todayIso = new Date().toISOString().slice(0, 10),
): HandoffBillingSnapshot {
  let totalOutstanding = 0;
  let overdueCount = 0;
  for (const c of candidates) {
    totalOutstanding += c.outstanding;
    if (c.dueDate && c.dueDate < todayIso) overdueCount += 1;
  }
  return {
    openCount: candidates.length,
    totalOutstanding: Math.round(totalOutstanding * 100) / 100,
    overdueCount,
    invoices: candidates.slice(0, 5).map((c) => ({
      id: c.id,
      referenceNo: c.referenceNo,
      latestInvoiceNo: c.latestInvoiceNo,
      amountTotal: c.amountTotal,
      amountPaid: c.amountPaid,
      outstanding: c.outstanding,
      dueDate: c.dueDate,
      status: c.status,
    })),
  };
}

const TEMPLATE_FRIENDLY_LABELS: Record<string, string> = {
  erp_payment_thanks: "Payment thank-you",
  erp_payment_thanks_partial: "Payment thank-you (partially paid)",
  bank_account_details: "Bank account details",
  request_follow_up: "Request follow-up",
  waiting_for_details: "Waiting for details",
  quote_follow_up: "Quote / invoice follow-up",
  support_follow_up: "Support follow-up",
};

export function summarizeInboxTemplatesForHandoff(
  templates: InboxTemplate[],
): AvailableHandoffTemplate[] {
  return templates.map((tpl) => {
    const bodyComponent = tpl.components.find((c) => c.type.toUpperCase() === "BODY");
    const body = (bodyComponent?.text ?? "").trim();
    const vars = new Set<string>();
    for (const component of tpl.components) {
      for (const key of slots(component.text)) vars.add(key);
    }
    return {
      name: tpl.name,
      language: tpl.language,
      body: body.slice(0, 500),
      variables: [...vars],
    };
  });
}

export function serializeCachedSuggestions(
  suggestedReplies: HandoffSuggestion[],
  suggestedTemplates: HandoffTemplateSuggestion[],
): Array<Record<string, unknown>> {
  return [
    ...suggestedReplies.map((item) => ({ kind: "text", label: item.label, text: item.text })),
    ...suggestedTemplates.map((item) => ({
      kind: "template",
      templateName: item.templateName,
      language: item.language,
      label: item.label,
      reason: item.reason,
      variableValues: item.variableValues,
    })),
  ];
}

export function extractCachedSuggestions(raw: unknown): {
  suggestedReplies: HandoffSuggestion[];
  suggestedTemplates: HandoffTemplateSuggestion[];
} {
  if (!Array.isArray(raw)) return { suggestedReplies: [], suggestedTemplates: [] };
  const suggestedReplies: HandoffSuggestion[] = [];
  const suggestedTemplates: HandoffTemplateSuggestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (obj.kind === "template" && typeof obj.templateName === "string" && obj.templateName.trim()) {
      const vars: Record<string, string> = {};
      if (obj.variableValues && typeof obj.variableValues === "object") {
        for (const [k, v] of Object.entries(obj.variableValues as Record<string, unknown>)) {
          if (typeof v === "string" && v.trim()) vars[k] = v.trim().slice(0, 200);
        }
      }
      suggestedTemplates.push({
        templateName: obj.templateName.trim(),
        language: typeof obj.language === "string" && obj.language.trim() ? obj.language.trim() : "en",
        label:
          typeof obj.label === "string" && obj.label.trim()
            ? obj.label.trim().slice(0, 60)
            : TEMPLATE_FRIENDLY_LABELS[obj.templateName.trim()] ?? obj.templateName.trim(),
        reason: typeof obj.reason === "string" ? obj.reason.trim().slice(0, 180) : "",
        variableValues: vars,
      });
    } else if (typeof obj.text === "string" && obj.text.trim()) {
      suggestedReplies.push({
        label:
          typeof obj.label === "string" && obj.label.trim()
            ? obj.label.trim().slice(0, 60)
            : "Suggested reply",
        text: obj.text.trim().slice(0, 700),
      });
    }
  }
  return {
    suggestedReplies: suggestedReplies.slice(0, 3),
    suggestedTemplates: suggestedTemplates.slice(0, 3),
  };
}

/** Checks whether a cached active-handoff brief belongs to the current handoff cycle (not an earlier cycle before the last AI resume). */
export function isCachedBriefReusableForActiveHandoff(
  cachedCycleAnchorAt: string | null | undefined,
  currentCycleAnchorAt: string | null | undefined,
): boolean {
  return (
    !currentCycleAnchorAt ||
    !cachedCycleAnchorAt ||
    Date.parse(cachedCycleAnchorAt) >= Date.parse(currentCycleAnchorAt)
  );
}

/** Builds a HandoffBriefPayload from a persisted brief row, keeping cached free-form replies intact even after the 24h window closes. */
export function buildCachedHandoffBriefPayload(input: {
  cached: CachedHandoffBriefRow;
  effectiveCycleAnchorAt: string | null;
  totalCycleMessages: number;
  latestInboundSeq: number;
  billingSnapshot: HandoffBillingSnapshot;
  replyWindowOpen: boolean;
  needsHuman: boolean;
  availableTemplates: AvailableHandoffTemplate[];
  handoffReason: string | null;
  cycleText: string;
  customerName: string | null;
  extractedPaymentAmount: number | null;
}): HandoffBriefPayload {
  const parsedCache = extractCachedSuggestions(input.cached.suggestedReplies);
  const availableTemplateNames = new Set(input.availableTemplates.map((t) => t.name));
  const validCachedTemplates = parsedCache.suggestedTemplates.filter((tpl) =>
    availableTemplateNames.has(tpl.templateName),
  );
  const suggestedTemplates: HandoffTemplateSuggestion[] = input.replyWindowOpen
    ? []
    : validCachedTemplates.length > 0
      ? validCachedTemplates
      : buildFallbackTemplateSuggestions({
          availableTemplates: input.availableTemplates,
          handoffReason: input.handoffReason ?? input.cached.summary,
          cycleText: input.cycleText,
          customerName: input.customerName,
          billingSnapshot: input.billingSnapshot,
          extractedPaymentAmount: input.extractedPaymentAmount,
        });

  return {
    ...(input.cached.id ? { id: input.cached.id } : {}),
    needsHuman: input.needsHuman,
    cycleAnchorAt: input.cached.cycleAnchorAt ?? input.effectiveCycleAnchorAt,
    cycleMessageCount: input.totalCycleMessages,
    throughMessageSeq: Number(input.cached.throughMessageSeq),
    latestInboundSeq: input.latestInboundSeq,
    replyWindowOpen: input.replyWindowOpen,
    summary: input.cached.summary,
    keyPoints: Array.isArray(input.cached.keyPoints) ? input.cached.keyPoints : [],
    suggestedReplies: parsedCache.suggestedReplies,
    suggestedTemplates,
    billingSnapshot: input.billingSnapshot,
    language: input.cached.language || "en",
    cached: true,
    stale: input.latestInboundSeq > Number(input.cached.throughMessageSeq),
    generatedAt: input.cached.createdAt,
  };
}

/** Preserves previously generated free-form replies when refreshing a closed-window brief with no newer messages. */
export function preserveRepliesOnClosedWindowRefresh(input: {
  replyWindowOpen: boolean;
  previousSuggestedReplies: HandoffSuggestion[];
  previousThroughSeq: number;
  currentThroughSeq: number;
}): HandoffSuggestion[] {
  if (!input.replyWindowOpen && input.currentThroughSeq <= input.previousThroughSeq) {
    return input.previousSuggestedReplies;
  }
  return [];
}

export function parseHandoffBriefJson(
  raw: string,
  fallbackLanguage: CustomerLanguage,
  availableTemplates: AvailableHandoffTemplate[] = [],
): {
  summary: string;
  keyPoints: string[];
  suggestedReplies: HandoffSuggestion[];
  suggestedTemplates: HandoffTemplateSuggestion[];
  language: CustomerLanguage;
} {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Handoff assist model returned invalid JSON.");
  }
  const value = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  const summary =
    typeof value.summary === "string" && value.summary.trim()
      ? value.summary.trim().slice(0, 400)
      : "Customer needs a team member to review the latest request in this cycle.";
  const keyPoints = Array.isArray(value.keyPoints)
    ? value.keyPoints
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
        .map((item) => item.trim().slice(0, 180))
        .slice(0, 4)
    : [];
  const suggestedReplies: HandoffSuggestion[] = Array.isArray(value.suggestedReplies)
    ? value.suggestedReplies
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
        .map((item) => ({
          label:
            typeof item.label === "string" && item.label.trim()
              ? item.label.trim().slice(0, 60)
              : "Suggested reply",
          text: typeof item.text === "string" ? item.text.trim().slice(0, 700) : "",
        }))
        .filter((item) => item.text.length > 0)
        .slice(0, 3)
    : [];

  const templateMap = new Map(availableTemplates.map((tpl) => [tpl.name, tpl]));
  const seenTemplateNames = new Set<string>();
  const suggestedTemplates: HandoffTemplateSuggestion[] = [];
  if (Array.isArray(value.suggestedTemplates) && templateMap.size > 0) {
    for (const item of value.suggestedTemplates) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.templateName === "string" ? obj.templateName.trim() : "";
      const matched = templateMap.get(name);
      if (!matched || seenTemplateNames.has(matched.name)) continue;
      seenTemplateNames.add(matched.name);
      const allowedVars = new Set(matched.variables);
      const variableValues: Record<string, string> = {};
      if (obj.variableValues && typeof obj.variableValues === "object") {
        for (const [k, v] of Object.entries(obj.variableValues as Record<string, unknown>)) {
          if (allowedVars.has(k) && typeof v === "string" && v.trim()) {
            variableValues[k] = v.trim().slice(0, 200);
          }
        }
      }
      suggestedTemplates.push({
        templateName: matched.name,
        language: matched.language,
        label:
          typeof obj.label === "string" && obj.label.trim()
            ? obj.label.trim().slice(0, 60)
            : TEMPLATE_FRIENDLY_LABELS[matched.name] ?? matched.name,
        reason: typeof obj.reason === "string" ? obj.reason.trim().slice(0, 180) : "",
        variableValues,
      });
      if (suggestedTemplates.length >= 3) break;
    }
  }

  const lang =
    value.language === "en" || value.language === "ur" || value.language === "ur-ar"
      ? value.language
      : fallbackLanguage;
  return { summary, keyPoints, suggestedReplies, suggestedTemplates, language: lang };
}

/**
 * Deterministic approved-template recommender when the 24h customer-care window is closed.
 * Ranks ONLY templates genuinely approved on the company's WABA and pre-fills known parameters.
 */
export function buildFallbackTemplateSuggestions(input: {
  availableTemplates: AvailableHandoffTemplate[];
  handoffReason: string | null;
  cycleText?: string;
  customerName?: string | null;
  billingSnapshot: HandoffBillingSnapshot;
  extractedPaymentAmount?: number | null;
}): HandoffTemplateSuggestion[] {
  if (!input.availableTemplates.length) return [];
  const byName = new Map(input.availableTemplates.map((t) => [t.name, t]));
  const combined = `${input.handoffReason ?? ""} ${input.cycleText ?? ""}`.toLowerCase();
  const hasOpen = input.billingSnapshot.openCount > 0;
  const firstInvoice = input.billingSnapshot.invoices[0]?.latestInvoiceNo ?? "";
  const customerName = input.customerName?.trim() || "";

  const priorityOrder: Array<{ name: string; reason: string }> = [];
  const push = (name: string, reason: string) => {
    if (!byName.has(name) || priorityOrder.some((p) => p.name === name)) return;
    priorityOrder.push({ name, reason });
  };

  if (
    (input.extractedPaymentAmount && input.extractedPaymentAmount > 0) ||
    /\b(paid|payment|receipt|slip|transfer|sent|deposit)\b/.test(combined)
  ) {
    push("erp_payment_thanks", "Confirm the payment received settles the invoice");
    push("erp_payment_thanks_partial", "Confirm the payment received and ask for the remaining balance");
  }
  if (/\b(voice|audio|unclear|details|clarif|missing|document|file)\b/.test(combined)) {
    push("waiting_for_details", "Ask the client to share or clarify the details needed");
  }
  if (hasOpen) {
    push(
      "bank_account_details",
      `Share bank payment details for open balance (PKR ${input.billingSnapshot.totalOutstanding.toLocaleString("en-PK")})`,
    );
    push("quote_follow_up", firstInvoice ? `Follow up regarding ${firstInvoice}` : "Follow up on pending invoice or quote");
  }
  if (/\b(quote|quotation|price|pricing|rate)\b/.test(combined)) {
    push("quote_follow_up", "Follow up on quote or pricing request");
  }
  push("request_follow_up", "Re-open conversation to follow up on the client's request");
  push("support_follow_up", "Re-open conversation with a support follow-up");
  push("waiting_for_details", "Request any additional details needed to assist");

  // Fill any remaining approved templates if fewer than 3 matched
  for (const tpl of input.availableTemplates) {
    push(tpl.name, "Approved WhatsApp template to re-open the 24h window");
  }

  return priorityOrder.slice(0, 3).map(({ name, reason }) => {
    const tpl = byName.get(name)!;
    const variableValues: Record<string, string> = {};
    for (const key of tpl.variables) {
      if (key === "customer_name" && customerName) variableValues[key] = customerName;
      else if (key === "reference" && firstInvoice) variableValues[key] = firstInvoice;
      else if (key === "payment_amount" && input.extractedPaymentAmount && input.extractedPaymentAmount > 0) {
        variableValues[key] = input.extractedPaymentAmount.toLocaleString("en-PK", { maximumFractionDigits: 2 });
      }
    }
    return {
      templateName: tpl.name,
      language: tpl.language,
      label: TEMPLATE_FRIENDLY_LABELS[tpl.name] ?? tpl.name,
      reason,
      variableValues,
    };
  });
}

/** Zero-LLM deterministic fallback when no LLM provider is available or a provider call fails. */
export function buildFallbackHandoffBrief(input: {
  handoffReason: string | null;
  billingSnapshot: HandoffBillingSnapshot;
  language: CustomerLanguage;
  companyName: string;
}): { summary: string; keyPoints: string[]; suggestedReplies: HandoffSuggestion[] } {
  const summary =
    input.handoffReason?.trim() || "Customer requires a human follow-up for this conversation cycle.";
  const keyPoints: string[] = [];
  if (input.billingSnapshot.openCount > 0) {
    keyPoints.push(
      input.billingSnapshot.overdueCount > 0
        ? "Remind the customer about the overdue balance."
        : "Confirm whether the customer needs the open balance details.",
    );
  }
  const suggestedReplies: HandoffSuggestion[] = [];
  if (input.billingSnapshot.openCount > 0) {
    const total = input.billingSnapshot.totalOutstanding.toLocaleString("en-PK");
    const firstInv = input.billingSnapshot.invoices[0]?.latestInvoiceNo ?? "";
    suggestedReplies.push({
      label: "Share current balance",
      text:
        input.language === "ur"
          ? `Assalam-o-Alaikum, aap ka current outstanding balance PKR ${total} hai${firstInv ? ` (${firstInv})` : ""}. Agar aap payment kar chuke hain to meharbani farma kar receipt share kar dein.`
          : `Hello, your current outstanding balance is PKR ${total}${firstInv ? ` (${firstInv})` : ""}. Please let us know if you have already made a payment or need a copy of the invoice.`,
    });
  }
  suggestedReplies.push({
    label: "Acknowledge & review",
    text:
      input.language === "ur"
        ? `Assalam-o-Alaikum, hum ne aap ka message dekh liya hai. Main aap ki details check kar ke abhi update karta hoon.`
        : `Hello, thank you for reaching out to ${input.companyName || "our team"}. I am reviewing your request now and will get right back to you.`,
  });
  return { summary, keyPoints, suggestedReplies };
}
