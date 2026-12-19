import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_TENANT = "mabcmas-35f15d84";
const PAGE_SIZE = 1000;
const REMOVE_BATCH_SIZE = 100;

type AttachmentRow = {
  id: string;
  tenantId: string;
  phoneNumberId: string;
  storagePath: string;
  mime: string;
  filename: string;
  size: number;
  state: string;
  sourceKind: string | null;
  sourceRef: unknown;
};

type MessageRow = {
  id: string;
  direction: string;
  providerMessageId: string | null;
  payload: Record<string, unknown> | null;
};

type BillingRow = {
  id: string;
  providerMessageId: string | null;
  receivableId: string | null;
  invoiceNo: string | null;
  documentKind: string | null;
  partyName: string | null;
};

type CollectionInvoiceRow = {
  id: string;
  invoiceNo: string;
  receivableId: string | null;
  status: string;
  partyName: string | null;
  createdAt: string;
};

type CandidateMapping = {
  attachment: AttachmentRow;
  collectionInvoiceId: string;
  receivableId: string;
  invoiceNo: string;
  partyName: string;
};

function parseCliArgs(argv: string[]) {
  let tenantId = DEFAULT_TENANT;
  let backfillPointers = false;
  let apply = false;
  let skipCacheClear = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--tenant" && argv[i + 1]) {
      tenantId = argv[++i]!.trim();
    } else if (arg === "--backfill-pointers") {
      backfillPointers = true;
    } else if (arg === "--apply") {
      apply = true;
    } else if (arg === "--skip-cache-clear") {
      skipCacheClear = true;
    }
  }
  return { tenantId, backfillPointers, apply, skipCacheClear };
}

function createAdminClient(): SupabaseClient {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) {
    throw new Error("SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are required.");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function fetchAllPages<T>(
  loadPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await loadPage(from, to);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows;
}

async function listAllCachePaths(sb: SupabaseClient, tenantId: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await sb.storage
      .from("collection-pdf-cache")
      .list(tenantId, { limit: PAGE_SIZE, offset });
    if (error) throw new Error(`Failed listing collection-pdf-cache: ${error.message}`);
    const entries = (data ?? []).filter((item) => item.name && item.id !== null);
    for (const entry of entries) {
      paths.push(`${tenantId}/${entry.name}`);
    }
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  return paths;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB (${bytes.toLocaleString("en-US")} B)`;
}

async function main() {
  const { tenantId, backfillPointers, apply, skipCacheClear } = parseCliArgs(process.argv.slice(2));
  const mode = apply ? "APPLY" : backfillPointers ? "BACKFILL_POINTERS" : "DRY_RUN";
  console.log(`[cleanup-whatsapp-invoice-pdfs] mode=${mode} tenant=${tenantId}`);

  const sb = createAdminClient();

  const [attachments, outboundMsgs, billingRows, collectionInvoices, cachePaths] = await Promise.all([
    fetchAllPages<AttachmentRow>(async (from, to) =>
      await sb
        .from("WhatsAppInboxAttachment")
        .select('id,"tenantId","phoneNumberId","storagePath",mime,filename,size,state,"sourceKind","sourceRef"')
        .eq("tenantId", tenantId)
        .range(from, to),
    ),
    fetchAllPages<MessageRow>(async (from, to) =>
      await sb
        .from("WhatsAppInboxMessage")
        .select('id,direction,"providerMessageId",payload')
        .eq("tenantId", tenantId)
        .eq("direction", "outbound")
        .range(from, to),
    ),
    fetchAllPages<BillingRow>(async (from, to) =>
      await sb
        .from("WhatsAppBillingMessage")
        .select('id,"providerMessageId","receivableId","invoiceNo","documentKind","partyName"')
        .eq("tenantId", tenantId)
        .range(from, to),
    ),
    fetchAllPages<CollectionInvoiceRow>(async (from, to) =>
      await sb
        .from("CollectionInvoice")
        .select('id,"invoiceNo","receivableId",status,"partyName","createdAt"')
        .eq("tenantId", tenantId)
        .neq("status", "void")
        .range(from, to),
    ),
    skipCacheClear ? Promise.resolve([] as string[]) : listAllCachePaths(sb, tenantId),
  ]);

  const msgByAttachmentId = new Map<string, MessageRow>();
  for (const msg of outboundMsgs) {
    const attId = typeof msg.payload?.attachmentId === "string" ? msg.payload.attachmentId : "";
    if (attId) msgByAttachmentId.set(attId, msg);
  }

  const billingByWamid = new Map<string, BillingRow>();
  for (const b of billingRows) {
    if (b.providerMessageId) billingByWamid.set(b.providerMessageId, b);
  }

  const invoiceByNo = new Map<string, CollectionInvoiceRow>();
  const invoiceByReceivable = new Map<string, CollectionInvoiceRow>();
  for (const ci of collectionInvoices.sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (ci.invoiceNo && !invoiceByNo.has(ci.invoiceNo)) invoiceByNo.set(ci.invoiceNo, ci);
    if (ci.receivableId && !invoiceByReceivable.has(ci.receivableId)) invoiceByReceivable.set(ci.receivableId, ci);
  }

  const pdfAttachments = attachments.filter((a) => a.mime === "application/pdf");
  const nonPdfAttachments = attachments.filter((a) => a.mime !== "application/pdf");

  const candidates: CandidateMapping[] = [];
  const unmapped: { attachmentId: string; filename: string; reason: string }[] = [];

  for (const att of pdfAttachments) {
    const msg = msgByAttachmentId.get(att.id);
    if (!msg) {
      unmapped.push({ attachmentId: att.id, filename: att.filename, reason: "no_outbound_message" });
      continue;
    }
    if (msg.direction !== "outbound" || msg.payload?.type !== "template") {
      unmapped.push({ attachmentId: att.id, filename: att.filename, reason: "not_outbound_template" });
      continue;
    }
    const billing = msg.providerMessageId ? billingByWamid.get(msg.providerMessageId) : undefined;
    if (!billing || billing.documentKind !== "invoice") {
      unmapped.push({ attachmentId: att.id, filename: att.filename, reason: "no_billing_invoice_row" });
      continue;
    }
    const ci =
      (billing.invoiceNo ? invoiceByNo.get(billing.invoiceNo) : undefined) ??
      (billing.receivableId ? invoiceByReceivable.get(billing.receivableId) : undefined);
    if (!ci) {
      unmapped.push({ attachmentId: att.id, filename: att.filename, reason: "no_active_collection_invoice" });
      continue;
    }
    candidates.push({
      attachment: att,
      collectionInvoiceId: ci.id,
      receivableId: billing.receivableId ?? ci.receivableId ?? "",
      invoiceNo: billing.invoiceNo ?? ci.invoiceNo,
      partyName: billing.partyName ?? ci.partyName ?? "",
    });
  }

  // Hard safety assertions: abort immediately if anything looks unexpected
  if (unmapped.length > 0) {
    console.error("ABORT: Found unmapped PDF attachments:", unmapped.slice(0, 10));
    process.exit(1);
  }
  const tainted = candidates.filter(
    (c) => c.attachment.mime !== "application/pdf" || !c.collectionInvoiceId,
  );
  if (tainted.length > 0) {
    console.error("ABORT: Safety assertion failed on candidate attachments:", tainted.length);
    process.exit(1);
  }

  const withBlobPath = candidates.filter((c) => Boolean(c.attachment.storagePath?.trim()));
  const totalPdfBytes = candidates.reduce((sum, c) => sum + (Number(c.attachment.size) || 0), 0);
  const blobPdfBytes = withBlobPath.reduce((sum, c) => sum + (Number(c.attachment.size) || 0), 0);
  const nonPdfBytes = nonPdfAttachments.reduce((sum, a) => sum + (Number(a.size) || 0), 0);

  console.log("--- Audit Summary ---");
  console.log(`Total WhatsAppInboxAttachment rows : ${attachments.length}`);
  console.log(`Untouched non-PDF attachments      : ${nonPdfAttachments.length} (${formatMb(nonPdfBytes)})`);
  console.log(`Mapped outbound billing PDFs       : ${candidates.length} (${formatMb(totalPdfBytes)})`);
  console.log(`  - With existing inbox blob path  : ${withBlobPath.length} (${formatMb(blobPdfBytes)})`);
  console.log(`collection-pdf-cache files         : ${cachePaths.length}`);

  if (!backfillPointers && !apply) {
    console.log("Dry run complete. Re-run with --backfill-pointers or --apply to execute.");
    return;
  }

  if (backfillPointers && !apply) {
    let updated = 0;
    for (const c of candidates) {
      const { error } = await sb
        .from("WhatsAppInboxAttachment")
        .update({
          sourceKind: "collection_invoice",
          sourceRef: {
            collectionInvoiceId: c.collectionInvoiceId,
            receivableId: c.receivableId,
            invoiceNo: c.invoiceNo,
            partyName: c.partyName,
          },
        })
        .eq("id", c.attachment.id)
        .eq("tenantId", tenantId);
      if (error) {
        throw new Error(`Pointer backfill failed for ${c.attachment.id}: ${error.message}`);
      }
      updated += 1;
    }
    console.log(`Pointer backfill complete: updated ${updated} rows (storagePath & blobs untouched).`);
    return;
  }

  // --apply mode
  // 1. Update pointer fields and clear storagePath + size on verified rows
  let updated = 0;
  for (const c of candidates) {
    const { error } = await sb
      .from("WhatsAppInboxAttachment")
      .update({
        sourceKind: "collection_invoice",
        sourceRef: {
          collectionInvoiceId: c.collectionInvoiceId,
          receivableId: c.receivableId,
          invoiceNo: c.invoiceNo,
          partyName: c.partyName,
        },
        storagePath: "",
        size: 0,
      })
      .eq("id", c.attachment.id)
      .eq("tenantId", tenantId);
    if (error) {
      throw new Error(`Attachment pointer update failed for ${c.attachment.id}: ${error.message}`);
    }
    updated += 1;
  }
  console.log(`Updated ${updated} WhatsAppInboxAttachment rows to pointer-only.`);

  // 2. Delete verified whatsapp-inbox PDF blobs via official Storage API
  const inboxPathsToRemove = withBlobPath.map((c) => c.attachment.storagePath);
  let removedInbox = 0;
  for (let i = 0; i < inboxPathsToRemove.length; i += REMOVE_BATCH_SIZE) {
    const chunk = inboxPathsToRemove.slice(i, i + REMOVE_BATCH_SIZE);
    const { error } = await sb.storage.from("whatsapp-inbox").remove(chunk);
    if (error) {
      throw new Error(`whatsapp-inbox storage.remove batch failed at offset ${i}: ${error.message}`);
    }
    removedInbox += chunk.length;
  }
  console.log(`Removed ${removedInbox} redundant PDF objects from whatsapp-inbox via Storage API.`);

  // 3. Delete old bloated collection-pdf-cache blobs for this tenant via official Storage API
  let removedCache = 0;
  if (!skipCacheClear && cachePaths.length > 0) {
    for (let i = 0; i < cachePaths.length; i += REMOVE_BATCH_SIZE) {
      const chunk = cachePaths.slice(i, i + REMOVE_BATCH_SIZE);
      const { error } = await sb.storage.from("collection-pdf-cache").remove(chunk);
      if (error) {
        throw new Error(`collection-pdf-cache storage.remove batch failed at offset ${i}: ${error.message}`);
      }
      removedCache += chunk.length;
    }
  }
  console.log(`Removed ${removedCache} old cached PDFs from collection-pdf-cache via Storage API.`);

  // 4. Recompute company storage usage snapshot
  const { error: rpcError } = await sb.rpc("recompute_company_storage_usage", {
    p_tenant_id: tenantId,
  });
  if (rpcError) {
    throw new Error(`recompute_company_storage_usage failed: ${rpcError.message}`);
  }
  console.log(`Recomputed CompanyStorageUsage for ${tenantId}. Cleanup complete.`);
}

main().catch((err) => {
  console.error("[cleanup-whatsapp-invoice-pdfs] Fatal error:", err);
  process.exit(1);
});
