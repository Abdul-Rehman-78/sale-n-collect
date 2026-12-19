import { getBankStatementsHubData } from "@/actions/bank-statements";
import { BankStatementsHub } from "@/components/collections/bank-statements/bank-statements-hub";
import { FirecrawlCreditsBadge } from "@/components/collections/bank-statements/firecrawl-credits-badge";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

/** Dashboard and Statements are one page now. Old `?tab=` links land here and the param is ignored. */
export default async function BankStatementsPage() {
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/bank-statements", permissions);

  const { dashboard, statements, canUpload, canDelete, firecrawlCredits } = await getBankStatementsHubData();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

  return (
    <BankStatementsHub
      dashboard={dashboard}
      statements={statements}
      canUpload={canUpload}
      canDelete={canDelete}
      today={today}
      credits={<FirecrawlCreditsBadge credits={firecrawlCredits} />}
    />
  );
}
