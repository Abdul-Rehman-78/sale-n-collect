import "server-only";

import { db } from "@/lib/db";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import { invalidateCompanyStorageCache } from "@/lib/storage-quota/server";
import { removeCompanyOpsEntry } from "@/lib/superadmin/platform-company-ops-persist";
import { getSupabase } from "@/lib/supabase/server";

const CHUNK = 80;

/**
 * Email control center and email log tables. Each has a tenantId column and is
 * deleted by tenant before the company row. Platform-owned rows (tenantId = platform)
 * are never matched because the target tenant is never "platform".
 */
export const COMPANY_EMAIL_TABLES = [
  "EmailMessage",
  "EmailSuppression",
  "EmailSendWebhookEvent",
  "EmailProviderObservation",
  "EmailQuotaPolicy",
  "EmailDailyBucket",
  "EmailQuotaReservation",
  "EmailQuotaEvent",
  "EmailMailboxSyncState",
  "EmailConnectionState",
  "EmailInboundRoute",
  "EmailOauthConnection",
  "EmailOauthPendingState",
  "CompanyEmailImapMailbox",
  "CompanyEmailProvider",
  "CompanyEmailSettings",
  "DocumentEmailLog",
  "EmailBillingMessage",
  "EmailBillingAutomation",
  "EmailBillingTemplate",
  "CollectionDispatchLog",
] as const;

async function deleteInChunks(ids: string[], run: (chunk: string[]) => Promise<void>) {
  for (let i = 0; i < ids.length; i += CHUNK) {
    await run(ids.slice(i, i + CHUNK));
  }
}

async function deleteCompanyEmailRows(tenantId: string) {
  const client = getSupabase();
  for (const table of COMPANY_EMAIL_TABLES) {
    const { error } = await client.from(table).delete().eq("tenantId", tenantId);
    if (error) throw error;
  }
}

/** Permanently removes a company tenant and all ERP data. Superadmin-only; call inside runUnscoped. */
export async function purgeCompanyTenant(tenantId: string): Promise<void> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    throw new Error("This account cannot be deleted.");
  }

  const company = await db.company.findFirst({ where: { tenantId: target } });
  if (!company) throw new Error("Company not found.");

  const documents = await db.document.findMany({ where: { tenantId: target } });
  const docIds = documents.map((d) => d.id);

  if (docIds.length) {
    await deleteInChunks(docIds, async (chunk) => {
      await db.fbrSubmissionLog.deleteMany({ where: { invoiceId: { in: chunk } } });
      await db.documentLine.deleteMany({ where: { documentId: { in: chunk } } });
    });
  }

  const journalEntries = await db.journalEntry.findMany({ where: { tenantId: target } });
  const journalIds = journalEntries.map((j) => j.id);
  if (journalIds.length) {
    await deleteInChunks(journalIds, async (chunk) => {
      await db.journalLine.deleteMany({ where: { entryId: { in: chunk } } });
    });
  }

  await db.stockMove.deleteMany({ where: { tenantId: target } });
  await db.document.deleteMany({ where: { tenantId: target } });
  await db.purchaseDocumentImport.deleteMany({ where: { tenantId: target } });
  await db.payrollLine.deleteMany({ where: { tenantId: target } });
  await db.payrollRun.deleteMany({ where: { tenantId: target } });
  await db.staffAdvance.deleteMany({ where: { tenantId: target } });
  await db.staffLoan.deleteMany({ where: { tenantId: target } });
  await db.staffOvertime.deleteMany({ where: { tenantId: target } });
  await db.finalSettlement.deleteMany({ where: { tenantId: target } });
  await db.employee.deleteMany({ where: { tenantId: target } });
  await db.cashTxn.deleteMany({ where: { tenantId: target } });
  await db.journalEntry.deleteMany({ where: { tenantId: target } });
  await db.account.deleteMany({ where: { tenantId: target } });
  await db.party.deleteMany({ where: { tenantId: target } });
  await db.bank.deleteMany({ where: { tenantId: target } });
  await db.uom.deleteMany({ where: { tenantId: target } });
  await db.location.deleteMany({ where: { tenantId: target } });
  await db.item.deleteMany({ where: { tenantId: target } });
  await db.job.deleteMany({ where: { tenantId: target } });
  await db.chargeTemplate.deleteMany({ where: { tenantId: target } });
  await db.printFormat.deleteMany({ where: { tenantId: target } });
  await db.movementType.deleteMany({ where: { tenantId: target } });
  await db.assetDisposal.deleteMany({ where: { tenantId: target } });
  await db.depreciationRun.deleteMany({ where: { tenantId: target } });
  await db.asset.deleteMany({ where: { tenantId: target } });
  await db.assetCategory.deleteMany({ where: { tenantId: target } });
  await db.bom.deleteMany({ where: { tenantId: target } });
  await db.fbrConfig.deleteMany({ where: { tenantId: target } });
  await db.fbrRefProvince.deleteMany({ where: { tenantId: target } });
  await db.fbrRefUom.deleteMany({ where: { tenantId: target } });
  await db.fbrRefHsCode.deleteMany({ where: { tenantId: target } });
  await db.fbrRefTransType.deleteMany({ where: { tenantId: target } });
  await db.fbrRefSroSchedule.deleteMany({ where: { tenantId: target } });
  await db.fbrRefSroItem.deleteMany({ where: { tenantId: target } });
  await db.fbrRefSaleTypeRate.deleteMany({ where: { tenantId: target } });
  await db.auditEvent.deleteMany({ where: { tenantId: target } });
  await db.recurringBillingRun.deleteMany({ where: { tenantId: target } });
  await db.recurringPlanService.deleteMany({ where: { tenantId: target } });
  await db.recurringPlan.deleteMany({ where: { tenantId: target } });
  await db.financialYear.deleteMany({ where: { tenantId: target } });
  await db.region.deleteMany({ where: { tenantId: target } });
  await db.appSetting.deleteMany({ where: { tenantId: target } });
  await db.orgPermissionPolicy.deleteMany({ where: { tenantId: target } });
  await db.userPermissionAssignment.deleteMany({ where: { tenantId: target } });
  await db.userInvitation.deleteMany({ where: { tenantId: target } });
  await db.appUser.deleteMany({ where: { tenantId: target } });
  await deleteCompanyEmailRows(target);
  await db.company.deleteMany({ where: { tenantId: target } });

  const { error: whatsappError } = await getSupabase()
    .from("CompanyWhatsAppConnection")
    .delete()
    .eq("tenantId", target);
  if (whatsappError) throw whatsappError;

  const isMissingTable = (error: { code?: string; message?: string } | null | undefined) =>
    Boolean(error && (error.code === "42P01" || /does not exist|schema cache/i.test(error.message ?? "")));

  for (const table of ["CompanyStorageUsage", "UserDailyActivity", "CompanyLimitOverride"] as const) {
    const { error } = await getSupabase().from(table).delete().eq("tenantId", target);
    if (error && (table === "CompanyLimitOverride" || !isMissingTable(error))) {
      throw error;
    }
  }
  invalidateCompanyStorageCache(target);

  await removeCompanyOpsEntry(target);
}

export async function purgeCompanyTenantUnscoped(tenantId: string) {
  return runUnscoped(() => purgeCompanyTenant(tenantId));
}
