import "server-only";
import { db } from "@/lib/db";
import { billingDocumentMetadata } from "./document-metadata";
import { sourceBillLabels } from "./source-bill-label";

/** Shared by message preview and PDF generation; never renders a PDF during preview. */
export async function resolveBillingDocument(
  tenantId: string,
  receivableId: string,
  referenceNo: string,
  partyName: string,
  opts?: { matchList?: boolean },
) {
  const invoices = await db.collectionInvoice.findMany({
    where: {
      tenantId,
      receivableId: opts?.matchList ? { in: [receivableId] } : receivableId,
      status: { not: "void" },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const sourceLabel = (await sourceBillLabels(tenantId, [receivableId])).get(receivableId) ?? null;
  return billingDocumentMetadata(referenceNo, partyName, invoices, sourceLabel);
}
