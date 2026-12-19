"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant-scope";
import { requireSessionPermissions, guardPermission } from "@/lib/permissions/session-guard";
import { PermissionDeniedError } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { loadCompanyBankAccounts, saveCompanyBankAccounts } from "@/lib/company-bank-details-store";
import { clearCollectionBrandingCache } from "@/lib/collections/print-data";
import {
  formatPrimaryBankAccountAsText,
  sanitizeCompanyBankAccounts,
  validateCompanyBankAccounts,
  type CompanyBankAccount,
} from "@/lib/company-bank-accounts";

/** Readable by anyone who can record payments, so collections users see the deposit choices. */
export async function listCompanyBankAccounts(): Promise<CompanyBankAccount[]> {
  return meterCpu("action:company-bank-accounts.list", listCompanyBankAccountsImpl);
}

async function listCompanyBankAccountsImpl(): Promise<CompanyBankAccount[]> {
  await requireSessionPermissions();
  const tenantId = await requireTenantId("Company");
  return loadCompanyBankAccounts(tenantId);
}

export type SaveCompanyBankAccountsResult =
  | { ok: true; accounts: CompanyBankAccount[]; bankDetails: string }
  | { ok: false; message: string };

export async function saveCompanyBankAccountsAction(input: unknown): Promise<SaveCompanyBankAccountsResult> {
  try {
    const { permissions } = await requireSessionPermissions();
    guardPermission("settings.company.update" as PermissionKey, permissions);
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return { ok: false, message: err.message };
    }
    throw err;
  }

  const tenantId = await requireTenantId("Company");
  const accounts = sanitizeCompanyBankAccounts(input);
  const message = validateCompanyBankAccounts(accounts);
  if (message) return { ok: false, message };

  try {
    await saveCompanyBankAccounts(tenantId, accounts);
  } catch {
    return { ok: false, message: "Bank details could not be saved. Your changes are still here; try again." };
  }

  clearCollectionBrandingCache(tenantId);
  revalidatePath("/settings/company");
  revalidatePath("/settings/email");
  revalidatePath("/collections/receivables");
  revalidatePath("/collections/templates");
  return { ok: true, accounts, bankDetails: formatPrimaryBankAccountAsText(accounts) };
}
