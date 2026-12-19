import "server-only";

import { cache } from "react";
import { db } from "@/lib/db";
import {
  PURCHASE_CHAIN_TYPES,
  SALE_COHORT_TYPES,
} from "@/lib/analytics/cohorts";
import { insightsLookbackSince } from "@/lib/analytics/period-bounds";
import { applyPrintedBillTotals } from "@/lib/invoice-templates/utility-bill/server";
import { addDaysIso, todayIso } from "@/lib/format";
import type { Document, FbrSubmissionLog, Party, PurchaseDocumentImport } from "@/types/database";

const SALES_SELECT_TYPES = [...SALE_COHORT_TYPES];
const PURCHASE_SELECT_TYPES = [...PURCHASE_CHAIN_TYPES];

export const loadInsightsSalesDocuments = cache(async (since?: string) => {
  const from = since ?? insightsLookbackSince();
  const docs = await db.document.findMany({
    where: {
      type: { in: SALES_SELECT_TYPES },
      cancelled: false,
      date: { gte: from },
    },
    orderBy: { date: "desc" },
  });
  // Bills count at the total their printed copy shows (in memory only).
  await applyPrintedBillTotals(docs);
  return docs;
});

export const loadInsightsPurchaseDocuments = cache(async (since?: string) => {
  const from = since ?? insightsLookbackSince();
  return db.document.findMany({
    where: {
      type: { in: PURCHASE_SELECT_TYPES },
      cancelled: false,
      date: { gte: from },
    },
    orderBy: { date: "desc" },
  });
});

export const loadInsightsParties = cache(async () => {
  return db.party.findMany({});
});

export const loadInsightsPurchaseImports = cache(async () => {
  return db.purchaseDocumentImport.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });
});

/** Tenant-safe FBR logs — invoiceId must be pre-filtered to tenant sale invoices. */
export const loadFbrLogsForInvoices = cache(async (
  invoiceIds: string[],
  sinceIso: string
): Promise<FbrSubmissionLog[]> => {
  if (!invoiceIds.length) return [];
  const bounded = invoiceIds.slice(0, 200);
  return db.fbrSubmissionLog.findMany({
    where: {
      invoiceId: { in: bounded },
      submittedAt: { gte: sinceIso },
    },
    orderBy: { submittedAt: "desc" },
  });
});

export function pickFailedSaleInvoiceIds(sales: Document[], max = 200) {
  return sales
    .filter((d) => d.fbrStatus === "failed")
    .slice(0, max)
    .map((d) => d.id);
}

export function fbrLogLookbackIso(days = 90) {
  return addDaysIso(todayIso(), -days);
}

export type InsightsDocumentBundle = {
  sales: Document[];
  purchases: Document[];
  parties: Party[];
  imports: PurchaseDocumentImport[];
};

// Remaining cost is this bundle (select *) plus cashTxn take: 5000.
export async function loadInsightsDocumentBundle(): Promise<InsightsDocumentBundle> {
  const [sales, purchases, parties, imports] = await Promise.all([
    loadInsightsSalesDocuments(),
    loadInsightsPurchaseDocuments(),
    loadInsightsParties(),
    loadInsightsPurchaseImports(),
  ]);
  return { sales, purchases, parties, imports };
}
