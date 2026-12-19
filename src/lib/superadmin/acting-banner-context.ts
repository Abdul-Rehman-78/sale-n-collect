import "server-only";

import { companyProductionInvoicingActive } from "@/lib/fbr-sandbox-access";
import { loadSuperadminFbrFlags, pickActiveFbrFlagRow } from "@/lib/superadmin/company-fbr-flags";
import { readProductionLiveAt } from "@/lib/superadmin/platform-company-ops-persist";

export async function isCompanyFbrSandboxEnabled(tenantId: string): Promise<boolean> {
  const target = tenantId.trim();
  if (!target) return false;
  try {
    const [flagRows, productionLiveAt] = await Promise.all([
      loadSuperadminFbrFlags(target),
      readProductionLiveAt(target),
    ]);
    const flags = pickActiveFbrFlagRow(flagRows);
    if (!flags) return false;
    if (
      companyProductionInvoicingActive(
        { productionToken: flags.productionTokenSaved ? "configured" : "" },
        { productionLiveAt },
      )
    ) {
      return false;
    }
    return flags.environment !== "production";
  } catch {
    return false;
  }
}
