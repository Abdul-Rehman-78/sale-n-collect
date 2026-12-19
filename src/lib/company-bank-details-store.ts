import "server-only";

import { getSupabaseServiceRole } from "@/lib/supabase/server";
import {
  formatPrimaryBankAccountAsText,
  parseLegacyBankDetailsText,
  sanitizeCompanyBankAccounts,
  type CompanyBankAccount,
} from "@/lib/company-bank-accounts";

export async function loadCompanyBankDetails(tenantId: string): Promise<string> {
  const { data, error } = await getSupabaseServiceRole()
    .from("CompanyBankDetails")
    .select("bankDetails, bankAccounts")
    .eq("tenantId", tenantId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (typeof data?.bankDetails === "string" && data.bankDetails.trim()) {
    return data.bankDetails;
  }
  return formatPrimaryBankAccountAsText(sanitizeCompanyBankAccounts(data?.bankAccounts));
}

export async function saveCompanyBankDetails(tenantId: string, bankDetails: string): Promise<void> {
  const { error } = await getSupabaseServiceRole()
    .from("CompanyBankDetails")
    .upsert({ tenantId, bankDetails: bankDetails.trim(), updatedAt: new Date().toISOString() }, { onConflict: "tenantId" });
  if (error) throw new Error(error.message);
}

export async function loadCompanyBankAccounts(tenantId: string): Promise<CompanyBankAccount[]> {
  const { data, error } = await getSupabaseServiceRole()
    .from("CompanyBankDetails")
    .select("bankAccounts, bankDetails")
    .eq("tenantId", tenantId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const structured = sanitizeCompanyBankAccounts(data?.bankAccounts);
  if (structured.length > 0) return structured;
  return parseLegacyBankDetailsText(typeof data?.bankDetails === "string" ? data.bankDetails : "");
}

export async function saveCompanyBankAccounts(tenantId: string, accounts: CompanyBankAccount[]): Promise<void> {
  const bankDetails = formatPrimaryBankAccountAsText(accounts);
  const { error } = await getSupabaseServiceRole()
    .from("CompanyBankDetails")
    .upsert(
      { tenantId, bankAccounts: accounts, bankDetails, updatedAt: new Date().toISOString() },
      { onConflict: "tenantId" },
    );
  if (error) throw new Error(error.message);
}
