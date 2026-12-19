import "server-only";

import { getAppSetting } from "@/lib/app-settings";
import { db } from "@/lib/db";
import { nextReceivableReference } from "@/lib/collections/numbering";
import { isFeedableSalesType, parseSalesFeed, SALES_FEED_KEY, salesFeedIncludes } from "@/lib/collections/sales-feed";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { resolveDefaultCollectionTemplate } from "@/lib/collections/print-data";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import type { DocumentLine } from "@/types/database";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type SaleDocument = NonNullable<Awaited<ReturnType<typeof db.document.findUnique>>> & { lines: DocumentLine[] };

function nowIso() {
  return new Date().toISOString();
}

export type LinkPostedSalesDocumentOptions = {
  /** Bypass the company Sales Feed setting (used by Recurring Invoicing). */
  force?: boolean;
  /** Override Receivable.source (defaults to "sales"). */
  source?: string;
  /** Optional Collection Board stage (e.g. "recurring"). */
  boardStage?: string | null;
  /** Recurring plan / billing run that owns this receivable. */
  recurringPlanId?: string | null;
  recurringRunId?: string | null;
  /** Optional Receivable due date override (YYYY-MM-DD). */
  dueDate?: string | null;
  /** Pre-allocated Receivable reference number (avoids full-table scan in bulk runs). */
  referenceNo?: string;
  /** Allocator for fresh reference numbers if `referenceNo` collides concurrently. */
  allocReferenceNo?: () => string;
  /** Pre-loaded default Collection template (avoids per-invoice lookup in bulk runs). */
  defaultTemplate?: { titleKey: string; type: string };
};

export type LinkPostedSalesDocumentResult = {
  linked: boolean;
  receivableId: string | null;
  collectionInvoiceId: string | null;
};

/**
 * Creates the receivable for a sales document when it is posted. Runs only while the company's
 * Collections feed includes that document type (unless `options.force` is true). Contact details are
 * copied from the party once, at link time; the receivable is then edited in Collections and the
 * sales record is never written. Returns true when a receivable was created.
 */
export async function linkPostedSalesDocument(
  documentId: string,
  options?: LinkPostedSalesDocumentOptions,
): Promise<boolean> {
  const result = await linkPostedSalesDocumentWithResult(documentId, options);
  return result.linked;
}

export async function linkPostedSalesDocumentWithResult(
  documentId: string,
  options?: LinkPostedSalesDocumentOptions,
): Promise<LinkPostedSalesDocumentResult> {
  const doc = (await db.document.findUnique({ where: { id: documentId }, include: { lines: true } })) as SaleDocument | null;
  if (!doc || doc.cancelled || doc.status !== "posted") {
    return { linked: false, receivableId: null, collectionInvoiceId: null };
  }
  if (!doc.partyId || !(doc.grandTotal > 0)) {
    return { linked: false, receivableId: null, collectionInvoiceId: null };
  }

  if (!options?.force) {
    const feed = parseSalesFeed(await getAppSetting(SALES_FEED_KEY));
    if (!salesFeedIncludes(feed, doc.type)) {
      return { linked: false, receivableId: null, collectionInvoiceId: null };
    }
  }

  const existing = await db.receivable.findFirst({ where: { sourceDocumentId: doc.id } });
  if (existing) {
    // A sale posted earlier may already have a receivable. Recurring Invoicing adopts it so it shows in the recurring lane and lists.
    if (options?.source === "recurring" && (options.recurringPlanId || options.boardStage) && !existing.recurringPlanId) {
      await db.receivable.update({
        where: { id: existing.id },
        data: {
          source: "recurring",
          ...(options.boardStage && !existing.boardStage ? { boardStage: options.boardStage } : {}),
          recurringPlanId: options.recurringPlanId ?? null,
          recurringRunId: options.recurringRunId ?? null,
          updatedAt: nowIso(),
        },
      });
    }
    const existingInv = await db.collectionInvoice.findFirst({
      where: { receivableId: existing.id, status: "final" },
      select: "id",
    });
    return { linked: false, receivableId: existing.id, collectionInvoiceId: existingInv?.id ?? null };
  }

  const party = await db.party.findFirst({ where: { id: doc.partyId } });
  const phone = party?.phone?.trim() && isValidPhone(party.phone) ? normalizePhone(party.phone) : "";
  const description = doc.lines
    .map((line) => (line.description ?? "").trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(", ") || `Sale invoice ${doc.number}`;
  let referenceNo = options?.referenceNo || (await nextReceivableReference());
  const at = nowIso();
  const dueDate =
    options?.dueDate && DATE_RE.test(options.dueDate)
      ? options.dueDate
      : typeof doc.dueDate === "string" && DATE_RE.test(doc.dueDate)
        ? doc.dueDate
        : null;

  let created: Awaited<ReturnType<typeof db.receivable.create>> | null = null;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      created = await db.receivable.create({
        data: {
          tenantId: doc.tenantId,
          referenceNo,
          partyType: "company",
          partyId: doc.partyId,
          partyName: party?.name?.trim() || `Customer ${doc.number}`,
          contactName: party?.contactName?.trim() ?? "",
          contactEmail: party?.email?.trim() ?? "",
          contactPhone: phone,
          description,
          projectRef: "",
          workDate: null,
          invoiceDate: DATE_RE.test(doc.date) ? doc.date : null,
          taxId: (party?.ntn || party?.cnic || "").trim(),
          dueDate,
          currency: "PKR",
          amountTotal: documentPayableAmount(doc),
          amountPaid: 0,
          taxRate: 0,
          taxAmount: doc.taxAmount ?? 0,
          status: "pending",
          boardPosition: 0,
          ...(options?.boardStage ? { boardStage: options.boardStage } : {}),
          ...(options?.recurringPlanId ? { recurringPlanId: options.recurringPlanId, recurringRunId: options.recurringRunId ?? null } : {}),
          createdBy: null,
          source: options?.source || "sales",
          notes: "",
          tags: "",
          sourceDocumentId: doc.id,
          sourceDocumentNo: doc.number,
          cadence: "once",
          createdAt: at,
          updatedAt: at,
        },
      });
      break;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/Receivable_sourceDocument/i.test(message)) {
        return { linked: false, receivableId: null, collectionInvoiceId: null };
      }
      if (attempt < 9 && /23505|duplicate key|unique constraint/i.test(message)) {
        // Check if another request linked this document concurrently.
        const concurrent = await db.receivable.findFirst({ where: { sourceDocumentId: doc.id } });
        if (concurrent) {
          return { linked: false, receivableId: null, collectionInvoiceId: null };
        }
        referenceNo = options?.allocReferenceNo ? options.allocReferenceNo() : await nextReceivableReference();
        continue;
      }
      throw error;
    }
  }
  if (!created) {
    throw new Error(`Could not allocate a unique Receivable reference for sale ${doc.number}.`);
  }

  await db.receivableStatusHistory.create({
    data: {
      tenantId: doc.tenantId,
      receivableId: created.id,
      fromStatus: "",
      toStatus: "pending",
      changedBy: null,
      changedByName: options?.source === "recurring" ? "Recurring invoicing" : "Sales invoice",
      changedAt: at,
      reason: `Linked from sales invoice ${doc.number}`,
      via: "system",
    },
  });
  let collectionInvoiceId: string | null = null;
  try {
    collectionInvoiceId = await createCollectionInvoiceFromSale(
      { id: created.id, tenantId: doc.tenantId, partyName: created.partyName },
      doc,
      at,
      dueDate,
      options?.defaultTemplate,
    );
  } catch (error) {
    // The receivable is kept; the invoice can still be made with Generate in Collections.
    console.error("[collections] could not create the invoice for sale", doc.number, error);
  }
  return { linked: true, receivableId: created.id, collectionInvoiceId };
}

/**
 * The collection invoice for a linked sale: the sale's own number, date, lines and totals, rendered with the
 * company's default collection template. The receivable moves to Invoice Ready so Email is available at once.
 */
async function createCollectionInvoiceFromSale(
  receivable: { id: string; tenantId: string; partyName: string },
  doc: SaleDocument,
  at: string,
  dueDate: string | null = null,
  defaultTemplate?: { titleKey: string; type: string },
): Promise<string> {
  const existing = await db.collectionInvoice.findFirst({ where: { invoiceNo: doc.number } });
  if (existing) return existing.id;
  const template = defaultTemplate ?? (await resolveDefaultCollectionTemplate(receivable.tenantId));
  const invoiceData = {
    invoiceNo: doc.number,
    receivableId: receivable.id,
    partyId: doc.partyId,
    templateId: template.titleKey,
    type: template.type,
    partyName: receivable.partyName,
    issueDate: DATE_RE.test(doc.date) ? doc.date : at.slice(0, 10),
    dueDate,
    currency: "PKR",
    subtotal: doc.subtotal ?? 0,
    tax: doc.taxAmount ?? 0,
    total: documentPayableAmount(doc),
    status: "final" as const,
    version: 1,
    createdBy: null,
    createdAt: at,
    updatedAt: at,
  };
  let invoice;
  try {
    invoice = await db.collectionInvoice.create({ data: invoiceData });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error ?? "");
    if (msg.includes("partyId") && (msg.includes("42703") || msg.includes("PGRST204") || msg.includes("does not exist") || msg.includes("schema cache"))) {
      const { partyId: _omit, ...fallbackData } = invoiceData;
      void _omit;
      invoice = await db.collectionInvoice.create({ data: fallbackData });
    } else {
      throw error;
    }
  }
  // Lines go in first: the receivable only moves to "invoiced" once its invoice has them, so a failed insert leaves it pending.
  await db.collectionInvoiceLine.createMany({
    data: doc.lines.map((line) => ({
      invoiceId: invoice.id,
      receivableId: receivable.id,
      description: (line.description ?? "").trim() || doc.number,
      qty: line.qty,
      rate: line.rate,
      amount: line.amount ?? line.qty * line.rate,
    })),
  });
  await Promise.all([
    db.receivable.update({ where: { id: receivable.id }, data: { status: "invoiced", updatedAt: at } }),
    db.receivableStatusHistory.create({
      data: {
        tenantId: receivable.tenantId,
        receivableId: receivable.id,
        fromStatus: "pending",
        toStatus: "invoiced",
        changedBy: null,
        changedByName: "Sales invoice",
        changedAt: at,
        reason: `Invoice ${doc.number} created from sale`,
        via: "system",
      },
    }),
  ]);
  return invoice.id;
}

/**
 * A cancelled sales document closes its receivable when nothing has been collected. If money was
 * already received, the receivable is left open and a history note asks someone to review it.
 */
export async function closeCancelledSalesDocument(documentId: string): Promise<void> {
  const receivable = await db.receivable.findFirst({ where: { sourceDocumentId: documentId } });
  if (!receivable || receivable.deletedAt) return;
  const doc = await db.document.findUnique({ where: { id: documentId } });
  const number = doc?.number ?? receivable.sourceDocumentNo;
  const at = nowIso();

  // The collection invoice that carries the sale's number is voided; the number stays with the sale.
  const invoices = await db.collectionInvoice.findMany({ where: { receivableId: receivable.id, invoiceNo: number } });
  for (const invoice of invoices) {
    if (invoice.status !== "void") {
      await db.collectionInvoice.update({ where: { id: invoice.id }, data: { status: "void", updatedAt: at } });
    }
  }

  if (receivable.status === "written_off") return;
  if (receivable.amountPaid > 0 || receivable.status === "paid") {
    await db.receivableStatusHistory.create({
      data: {
        tenantId: receivable.tenantId,
        receivableId: receivable.id,
        fromStatus: receivable.status,
        toStatus: receivable.status,
        changedBy: null,
        changedByName: "Sales invoice",
        changedAt: at,
        reason: `Sales invoice ${number} was cancelled after a payment. Review this receivable.`,
        via: "system",
      },
    });
    return;
  }

  await db.receivable.update({ where: { id: receivable.id }, data: { status: "written_off", updatedAt: at } });
  await db.receivableStatusHistory.create({
    data: {
      tenantId: receivable.tenantId,
      receivableId: receivable.id,
      fromStatus: receivable.status,
      toStatus: "written_off",
      changedBy: null,
      changedByName: "Sales invoice",
      changedAt: at,
      reason: `Sales invoice ${number} was cancelled.`,
      via: "system",
    },
  });
}

/** Never blocks the sales flow: a failure is logged and the document still posts or cancels. */
export async function linkPostedSalesDocumentSafely(documentId: string, docType?: string): Promise<void> {
  if (docType && !isFeedableSalesType(docType)) return;
  try {
    await linkPostedSalesDocument(documentId);
  } catch (error) {
    console.error("[collections] could not link sales document", documentId, error);
  }
}

export async function closeCancelledSalesDocumentSafely(documentId: string): Promise<void> {
  try {
    await closeCancelledSalesDocument(documentId);
  } catch (error) {
    console.error("[collections] could not close receivable for cancelled sales document", documentId, error);
  }
}
