import "server-only";

import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { createEmailCenterStores } from "@/lib/email-center/store";
import type { CompanyMailDefaultsLike } from "@/lib/email-center/company-mail-defaults";

export { mergeAddressLists, withCompanyRecipientDefaults, withSignatureHtml, withSignatureText } from "@/lib/email-center/company-mail-defaults";

/**
 * Company-wide send defaults from the email control center (Settings → Email) and
 * bank details from My Company (CompanyBankDetails). Every company mail flow reads these
 * so a change on either settings page applies to document, collection and billing emails alike.
 */
export type CompanyMailDefaults = CompanyMailDefaultsLike & {
  senderName: string;
  replyTo: string;
  bankDetails: string;
};

/**
 * Null when the company has never saved the email control center. Callers then keep their own
 * fallbacks rather than treating the absence of a row as "no defaults".
 */
export async function loadCompanyMailDefaults(tenantId: string): Promise<CompanyMailDefaults | null> {
  const [row, companyBankDetails] = await Promise.all([
    createEmailCenterStores().settings.getCompanySettings(tenantId),
    loadCompanyBankDetails(tenantId).catch(() => ""),
  ]);
  if (!row) return null;
  return {
    senderName: row.senderName,
    replyTo: row.replyTo,
    defaultCc: row.defaultCc,
    defaultBcc: row.defaultBcc,
    signature: row.signature,
    bankDetails: companyBankDetails || row.bankDetails,
  };
}
