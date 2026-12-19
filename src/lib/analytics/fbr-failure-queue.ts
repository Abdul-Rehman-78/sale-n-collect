import { documentHref } from "@/lib/document-routes";
import { groupFbrHistory } from "@/lib/fbr-history";
import { fbrErrorGuide, NO_CODE_GUIDE, type FbrErrorGuide } from "@/lib/analytics/fbr-error-guide";
import type { Document, FbrSubmissionLog, Party } from "@/types/database";

export type FbrQueueInvoice = {
  id: string;
  number: string;
  date: string;
  partyName: string;
  href: string;
};

export type FbrQueueCodeRow = FbrErrorGuide & {
  /** Invoices whose latest FBR attempt failed with this code. */
  invoiceCount: number;
  sampleMessage: string;
  invoices: FbrQueueInvoice[];
  /** Invoices not listed in `invoices` (the list is capped). */
  moreCount: number;
};

export type FbrQueueNoCodeRow = Pick<FbrErrorGuide, "title" | "meaning" | "nextStep"> & {
  invoiceCount: number;
  invoices: FbrQueueInvoice[];
  moreCount: number;
  /** Only this group can be retried from Insights; coded rejections need the invoice fixed first. */
  retryable: boolean;
};

export type FbrFailureQueue = {
  failed: number;
  codes: FbrQueueCodeRow[];
  noCode: FbrQueueNoCodeRow | null;
};

const MAX_INVOICES_PER_ROW = 8;

function compareInvoices(a: FbrQueueInvoice, b: FbrQueueInvoice) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.number.localeCompare(b.number);
}

/**
 * Groups failed sale invoices by the error codes in each invoice's latest FBR attempt.
 * `failedSales` must already be filtered to fbrStatus === "failed".
 */
export function buildFbrFailureQueue(input: {
  failedSales: Document[];
  parties: Party[];
  logs: FbrSubmissionLog[];
}): FbrFailureQueue {
  const partyNameById = new Map(input.parties.map((p) => [p.id, p.name]));
  const logsByInvoice = new Map<string, FbrSubmissionLog[]>();
  for (const log of input.logs) {
    const bucket = logsByInvoice.get(log.invoiceId) ?? [];
    bucket.push(log);
    logsByInvoice.set(log.invoiceId, bucket);
  }

  type CodeBucket = { sampleMessage: string; invoices: FbrQueueInvoice[] };
  const codeBuckets = new Map<string, CodeBucket>();
  const noCodeInvoices: FbrQueueInvoice[] = [];

  for (const doc of input.failedSales) {
    const invoice: FbrQueueInvoice = {
      id: doc.id,
      number: doc.number,
      date: doc.date,
      partyName: (doc.partyId && partyNameById.get(doc.partyId)) || "Customer",
      href: documentHref("sale_invoice", doc),
    };

    const latest = groupFbrHistory(logsByInvoice.get(doc.id) ?? [])[0];
    const codesForInvoice = new Map<string, string>();

    for (const { summary } of latest?.logs ?? []) {
      if (summary.outcome !== "failed") continue;
      for (const err of summary.errors) {
        if (!err.code || codesForInvoice.has(err.code)) continue;
        codesForInvoice.set(err.code, err.message);
      }
    }

    if (!codesForInvoice.size) {
      noCodeInvoices.push(invoice);
      continue;
    }
    for (const [code, message] of codesForInvoice) {
      const bucket = codeBuckets.get(code) ?? { sampleMessage: message, invoices: [] };
      bucket.invoices.push(invoice);
      codeBuckets.set(code, bucket);
    }
  }

  const codes: FbrQueueCodeRow[] = [...codeBuckets.entries()]
    .map(([code, bucket]) => {
      const sorted = [...bucket.invoices].sort(compareInvoices);
      return {
        ...fbrErrorGuide(code, bucket.sampleMessage),
        invoiceCount: sorted.length,
        sampleMessage: bucket.sampleMessage,
        invoices: sorted.slice(0, MAX_INVOICES_PER_ROW),
        moreCount: Math.max(0, sorted.length - MAX_INVOICES_PER_ROW),
      };
    })
    .sort((a, b) => b.invoiceCount - a.invoiceCount || a.code.localeCompare(b.code));

  let noCode: FbrQueueNoCodeRow | null = null;
  if (noCodeInvoices.length) {
    const sorted = [...noCodeInvoices].sort(compareInvoices);
    noCode = {
      title: NO_CODE_GUIDE.title,
      meaning: NO_CODE_GUIDE.meaning,
      nextStep: NO_CODE_GUIDE.nextStep,
      invoiceCount: sorted.length,
      invoices: sorted.slice(0, MAX_INVOICES_PER_ROW),
      moreCount: Math.max(0, sorted.length - MAX_INVOICES_PER_ROW),
      retryable: true,
    };
  }

  return { failed: input.failedSales.length, codes, noCode };
}
