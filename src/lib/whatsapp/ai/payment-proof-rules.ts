import { formatPaymentThanksAmount } from "@/lib/whatsapp/templates";
import type { CustomerLanguage } from "./customer-text";
import type { ExtractedPaymentProof } from "./media-vision";

export type PaymentReceiptMode = "off" | "assist_confirm" | "auto_record";

export type OpenReceivableCandidate = {
  id: string;
  referenceNo: string;
  latestInvoiceNo: string;
  partyId: string | null;
  partyName: string;
  contactPhone: string;
  amountTotal: number;
  amountPaid: number;
  outstanding: number;
  dueDate: string | null;
  invoiceDate: string | null;
  status: string;
};

export type PaymentGuardrailReason =
  | "not_payment_receipt"
  | "transaction_not_completed"
  | "missing_or_invalid_amount"
  | "unsupported_currency"
  | "low_confidence"
  | "duplicate_image"
  | "duplicate_transaction_ref"
  | "receiver_bank_mismatch"
  | "no_open_receivable"
  | "ambiguous_multiple_invoices"
  | "overpayment_exceeds_outstanding"
  | "overpayment_exceeds_all_open";

/** One invoice's share of a (possibly combined) payment. */
export type PaymentAllocation = {
  receivableId: string;
  invoiceNo: string;
  /** Outstanding balance of the invoice when the suggestion was made. */
  outstanding: number;
  amount: number;
};

/** An allocation that has been booked: carries the payment it produced. */
export type RecordedPaymentAllocation = {
  receivableId: string;
  invoiceNo: string;
  amount: number;
  paymentId: string;
  remainingAfter: number;
  paymentKind: "full" | "partial";
};

export type AllocationSuggestion = {
  /** Oldest-first split of the payment. Empty when the payment exceeds every open invoice combined. */
  allocations: PaymentAllocation[];
  totalOutstanding: number;
  /** Part of the payment no open invoice can take (always 0 unless it overpays). */
  overpaysBy: number;
};

export type PaymentMatchEvaluation = {
  eligibleForAutoRecord: boolean;
  guardrailReasons: PaymentGuardrailReason[];
  matchedReceivable: OpenReceivableCandidate | null;
  paymentKind: "full" | "partial" | null;
  remainingAfter: number | null;
  /** Suggested split across open invoices; only set when the payment may cover several. Never auto-recorded. */
  suggestedAllocations: PaymentAllocation[];
  /** True when the suggestion touches 2+ invoices. */
  combined: boolean;
  /** Amount above the total of all open invoices (0 when it fits). */
  overpaysBy: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeRef(value: string | null | undefined): string {
  return (value ?? "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function matchByReference(
  candidates: OpenReceivableCandidate[],
  hints: Array<string | null | undefined>,
): OpenReceivableCandidate | null {
  const matched = matchAllByReference(candidates, hints);
  return matched.length === 1 ? matched[0]! : null;
}

function dueTime(value: string | null): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const t = Date.parse(value);
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/** Oldest due date first, undated last; ties keep the incoming order (the query already sorts by creation). */
export function orderOldestFirst(candidates: OpenReceivableCandidate[]): OpenReceivableCandidate[] {
  return candidates
    .map((c, index) => ({ c, index }))
    .sort((a, b) => {
      const da = dueTime(a.c.dueDate);
      const db = dueTime(b.c.dueDate);
      if (da !== db) return da < db ? -1 : 1;
      return a.index - b.index;
    })
    .map((x) => x.c);
}

/** Every candidate whose invoice/reference number is named in the hints (caption, extracted reference). */
function matchAllByReference(
  candidates: OpenReceivableCandidate[],
  hints: Array<string | null | undefined>,
): OpenReceivableCandidate[] {
  const cleanedHints = hints.map(normalizeRef).filter((h) => h.length >= 3);
  if (!cleanedHints.length) return [];
  return candidates.filter((c) => {
    const refA = normalizeRef(c.referenceNo);
    const refB = normalizeRef(c.latestInvoiceNo);
    return cleanedHints.some(
      (hint) =>
        (refA.length >= 3 && (hint.includes(refA) || refA.includes(hint))) ||
        (refB.length >= 3 && (hint.includes(refB) || refB.includes(hint))),
    );
  });
}

/**
 * Splits one payment across a customer's open invoices: invoices the customer named come first, then the
 * rest oldest-first. The last invoice touched may be partly paid. A payment larger than every open invoice
 * combined gets no split at all (it is held for review), only the amount it overshoots by.
 */
export function suggestAllocation(input: {
  candidates: OpenReceivableCandidate[];
  amount: number;
  hints?: Array<string | null | undefined>;
}): AllocationSuggestion {
  const amount = round2(input.amount);
  const ordered = orderOldestFirst(input.candidates).filter((c) => round2(c.outstanding) > 0.005);
  const totalOutstanding = round2(ordered.reduce((sum, c) => sum + round2(c.outstanding), 0));
  if (!(amount > 0) || !ordered.length) {
    return { allocations: [], totalOutstanding, overpaysBy: 0 };
  }
  if (amount > totalOutstanding + 0.01) {
    return { allocations: [], totalOutstanding, overpaysBy: round2(amount - totalOutstanding) };
  }

  const named = matchAllByReference(ordered, input.hints ?? []);
  const namedIds = new Set(named.map((c) => c.id));
  const queue = named.length ? [...named, ...ordered.filter((c) => !namedIds.has(c.id))] : ordered;

  const allocations: PaymentAllocation[] = [];
  let left = amount;
  for (const c of queue) {
    if (left <= 0.005) break;
    const outstanding = round2(c.outstanding);
    const share = round2(Math.min(outstanding, left));
    allocations.push({
      receivableId: c.id,
      invoiceNo: c.latestInvoiceNo || c.referenceNo,
      outstanding,
      amount: share,
    });
    left = round2(left - share);
  }
  return { allocations, totalOutstanding, overpaysBy: 0 };
}

/**
 * Deterministic payment-proof matcher and safety guardrail evaluator.
 * Confirmed rule: when multiple open invoices exist and the amount/reference does not unambiguously
 * identify a single invoice, NEVER auto-allocate FIFO — hold for 1-click human invoice selection.
 */
export function evaluatePaymentProofGuardrails(input: {
  extraction: ExtractedPaymentProof;
  caption?: string;
  candidates: OpenReceivableCandidate[];
  duplicateImage?: boolean;
  duplicateTransactionRef?: boolean;
  confidenceThreshold?: number;
}): PaymentMatchEvaluation {
  const reasons: PaymentGuardrailReason[] = [];
  const { extraction, candidates } = input;
  const threshold = Number.isFinite(input.confidenceThreshold)
    ? Math.max(0.5, Math.min(0.99, input.confidenceThreshold!))
    : 0.9;

  if (extraction.kind !== "payment_receipt") {
    return {
      eligibleForAutoRecord: false,
      guardrailReasons: ["not_payment_receipt"],
      matchedReceivable: null,
      paymentKind: null,
      remainingAfter: null,
      suggestedAllocations: [],
      combined: false,
      overpaysBy: 0,
    };
  }

  if (extraction.transactionStatus !== "completed") {
    reasons.push("transaction_not_completed");
  }
  const amount = extraction.amount;
  if (amount == null || !Number.isFinite(amount) || amount <= 0) {
    reasons.push("missing_or_invalid_amount");
  }
  const currency = (extraction.currency ?? "PKR").toUpperCase();
  if (currency !== "PKR" && currency !== "RS" && currency !== "RUPEES") {
    reasons.push("unsupported_currency");
  }
  if (extraction.confidence < threshold) {
    reasons.push("low_confidence");
  }
  if (input.duplicateImage) {
    reasons.push("duplicate_image");
  }
  if (input.duplicateTransactionRef) {
    reasons.push("duplicate_transaction_ref");
  }

  let matched: OpenReceivableCandidate | null = null;
  let suggestion: AllocationSuggestion | null = null;
  const hasAmount = amount != null && Number.isFinite(amount) && amount > 0;
  const referenceHints = [extraction.invoiceRefMentioned, input.caption];
  if (candidates.length === 0) {
    reasons.push("no_open_receivable");
  } else if (candidates.length === 1) {
    matched = candidates[0]!;
  } else {
    // 2+ open receivables: try explicit invoice reference first, then exact unique outstanding match.
    const byRef = matchByReference(candidates, [extraction.invoiceRefMentioned, input.caption]);
    if (byRef) {
      matched = byRef;
    } else if (amount != null && amount > 0) {
      const exactAmountMatches = candidates.filter((c) => Math.abs(c.outstanding - amount) <= 1);
      if (exactAmountMatches.length === 1) {
        matched = exactAmountMatches[0]!;
      } else {
        reasons.push("ambiguous_multiple_invoices");
      }
    } else {
      reasons.push("ambiguous_multiple_invoices");
    }
    // The payment may cover several invoices at once (e.g. 6,000 for three 2,000 invoices): suggest an
    // oldest-first split for the human to confirm. This never makes the payment eligible for auto-record.
    if (!matched && hasAmount) {
      suggestion = suggestAllocation({ candidates, amount: amount!, hints: referenceHints });
      if (suggestion.overpaysBy > 0) reasons.push("overpayment_exceeds_all_open");
    }
  }

  let paymentKind: "full" | "partial" | null = null;
  let remainingAfter: number | null = null;

  if (matched && amount != null && amount > 0) {
    if (amount > matched.outstanding + 0.01) {
      reasons.push("overpayment_exceeds_outstanding");
      // A named (or only exactly-sized) invoice cannot take the whole payment: offer a split when others are open.
      if (candidates.length > 1) {
        suggestion = suggestAllocation({ candidates, amount, hints: referenceHints });
        if (suggestion.overpaysBy > 0) reasons.push("overpayment_exceeds_all_open");
      }
    } else {
      const diff = round2(matched.outstanding - amount);
      if (diff <= 0.01) {
        paymentKind = "full";
        remainingAfter = 0;
      } else {
        paymentKind = "partial";
        remainingAfter = diff;
      }
    }
  }

  return {
    eligibleForAutoRecord: reasons.length === 0 && matched !== null && paymentKind !== null,
    guardrailReasons: reasons,
    matchedReceivable: matched,
    paymentKind,
    remainingAfter,
    suggestedAllocations: suggestion?.allocations ?? [],
    combined: (suggestion?.allocations.length ?? 0) > 1,
    overpaysBy: suggestion?.overpaysBy ?? 0,
  };
}

/** Closing paragraphs mirror the approved `erp_payment_thanks` templates; the company name is live, not "MAB". */
const PAYMENT_THANKS_CLOSING: Record<CustomerLanguage, (company: string) => string> = {
  en: (company) =>
    `Thank you for your trust in *${company}*. We truly appreciate your support and look forward to serve you again.\n\nWe would also be happy to assist your friends and family with our services. Your referrals mean a lot to us.\n\nBest Regards,\n\n*${company}*`,
  ur: (company) =>
    `*${company}* par aap ke aitemaad ka bohat shukriya. Hum aap ke tawun ki qadar karte hain aur dobara aap ki khidmat ke muntazir hain.\n\nHamein aap ke doston aur ahl-e-khana ki bhi apni khidmaat ke saath madad karke khushi hogi. Aap ke referrals hamare liye bohat ahem hain.\n\nShukriya,\n\n*${company}*`,
  "ur-ar": (company) =>
    `*${company}* پر آپ کے اعتماد کا بہت شکریہ۔ ہم آپ کے تعاون کی قدر کرتے ہیں اور دوبارہ آپ کی خدمت کے منتظر ہیں۔\n\nہمیں آپ کے دوستوں اور اہلِ خانہ کی بھی اپنی خدمات کے ساتھ مدد کر کے خوشی ہوگی۔ آپ کے ریفرلز ہمارے لیے بہت اہم ہیں۔\n\nنیک تمناؤں کے ساتھ،\n\n*${company}*`,
};

/**
 * Dynamic free-form thank-you reply sent inside the open 24-hour customer-care window ($0 Meta fee).
 * Same structure as the approved templates (full: `erp_payment_thanks`, partial: `erp_payment_thanks_partial`),
 * in English, Roman Urdu (`ur`) or Arabic-script Urdu (`ur-ar`).
 */
export function buildDynamicPaymentReply(args: {
  customerName: string;
  companyName: string;
  amountPaid: number;
  remainingBalance: number;
  invoiceNo?: string | null;
  language?: CustomerLanguage;
}): string {
  const customer = args.customerName.trim() || "Customer";
  const company = args.companyName.trim() || "our team";
  const paid = `*PKR ${formatPaymentThanksAmount(args.amountPaid)}*`;
  const remaining = round2(Math.max(0, args.remainingBalance));
  const isPartial = remaining > 0.01;
  const left = `*PKR ${formatPaymentThanksAmount(remaining)}*`;
  const invoice = args.invoiceNo?.trim() ? `*${args.invoiceNo.trim()}*` : "";
  const lang: CustomerLanguage = args.language ?? "en";
  const closing = PAYMENT_THANKS_CLOSING[lang](company);

  if (lang === "ur-ar") {
    const forInvoice = invoice ? `انوائس ${invoice} کے لیے ` : "";
    return isPartial
      ? `محترم *${customer}*،\n\n${forInvoice}آپ کی ${paid} کی جزوی ادائیگی کا شکریہ۔\n\nآپ کا بقیہ بیلنس ${left} ہے۔\nبراہِ کرم بقیہ رقم اپنی سہولت کے مطابق جلد از جلد ادا کر دیں۔\n\n${closing}`
      : `محترم *${customer}*،\n\n${forInvoice}آپ کی ${paid} کی ادائیگی کا شکریہ۔\nآپ کا انوائس اب *مکمل طور پر ادا* ہو چکا ہے۔\n\n${closing}`;
  }
  if (lang === "ur") {
    const forInvoice = invoice ? ` invoice ${invoice} ke liye` : "";
    return isPartial
      ? `Dear *${customer}*,\n\nAap ki${forInvoice} ${paid} ki partial payment ka shukriya.\n\nAap ka baqaya balance ${left} hai.\nMeharbani farma kar baqaya raqam apni sahulat ke mutabiq jald az jald ada kar dein.\n\n${closing}`
      : `Dear *${customer}*,\n\nAap ki${forInvoice} ${paid} ki payment ka shukriya.\nAap ka invoice ab *mukammal ada* ho chuka hai.\n\n${closing}`;
  }
  const forInvoice = invoice ? ` for invoice ${invoice}` : "";
  return isPartial
    ? `Dear *${customer}*,\n\nThank you for your partial payment of ${paid}${forInvoice}.\n\nYour remaining balance is ${left}.\nKindly settle the remaining amount at your earliest convenience.\n\n${closing}`
    : `Dear *${customer}*,\n\nThank you for your payment of ${paid}${forInvoice}.\nYour invoice is now *fully settled*.\n\n${closing}`;
}

export function buildDuplicateReceiptReply(language: CustomerLanguage = "en"): string {
  if (language === "ur-ar") {
    return "شکریہ! یہ ادائیگی کی رسید ہمیں پہلے ہی موصول ہو چکی ہے اور ریکارڈ کی جا چکی ہے۔ اگر آپ نے کوئی نئی ادائیگی کی ہے تو براہِ کرم اس کی رسید شیئر کریں۔";
  }
  if (language === "ur") {
    return "Shukriya! Yeh payment slip hamein pehle hi receive aur record ho chuki hai. Agar aap ne koi nayi payment ki hai to us ki slip share kar dein.";
  }
  return "Thank you! It looks like we have already received and recorded this payment receipt. If this is for a separate payment, please share the new receipt or let our team know.";
}

export function guardrailReasonSummary(reasons: readonly string[]): string {
  const labels: Record<PaymentGuardrailReason, string> = {
    not_payment_receipt: "Image is not a bank payment receipt",
    transaction_not_completed: "Transaction status is not marked completed/successful",
    missing_or_invalid_amount: "Payment amount could not be read reliably",
    unsupported_currency: "Non-PKR currency requires manual verification",
    low_confidence: "Receipt extraction confidence is below auto-record threshold",
    duplicate_image: "This exact payment screenshot was already submitted",
    duplicate_transaction_ref: "This transaction reference (TID) was already recorded",
    receiver_bank_mismatch: "Receiver account digits do not match company bank details",
    no_open_receivable: "No matching open receivable found for this contact",
    ambiguous_multiple_invoices: "Payment may cover several invoices — review the suggested split",
    overpayment_exceeds_outstanding: "Extracted amount exceeds the open invoice balance",
    overpayment_exceeds_all_open: "Payment is more than all open invoices combined",
  };
  return reasons
    .filter((r) => r !== "receiver_bank_mismatch")
    .map((r) => labels[r as PaymentGuardrailReason] ?? r)
    .join("; ");
}
