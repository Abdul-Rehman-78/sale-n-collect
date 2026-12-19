import { isSandboxEnvironment } from "@/lib/fbr-config";
import type { FbrConfig } from "@/types/database";
import type { ResolvedPermissions } from "@/lib/permissions/types";

/** Tenant row token only. A process-wide env token does not switch a company to production. */
export function companyProductionTokenSaved(config: {
  productionToken?: string | null;
}): boolean {
  const token = config.productionToken?.trim() ?? "";
  return Boolean(token) && !token.startsWith("••");
}

/**
 * Production DI is on for every admin and staff user once the company token is
 * saved, or once superadmin has confirmed production live.
 */
export function companyProductionInvoicingActive(
  config: { productionToken?: string | null },
  options?: { productionLiveAt?: string | null },
): boolean {
  if (companyProductionTokenSaved(config)) return true;
  return Boolean(options?.productionLiveAt?.trim());
}

/** Saved or newly pasted tenant token keeps the company on production. */
export function resolvePersistedFbrEnvironment(
  requested: string | null | undefined,
  productionToken: string | null | undefined,
): "sandbox" | "production" {
  if (companyProductionTokenSaved({ productionToken })) return "production";
  return requested === "production" ? "production" : "sandbox";
}

/** Sandbox PRAL testing stays platform-only, and ends once production invoicing is active. */
export function canUseFbrSandboxTesting(
  permissions: ResolvedPermissions,
  config: FbrConfig,
  options?: { productionLiveAt?: string | null },
): boolean {
  if (companyProductionInvoicingActive(config, options)) return false;
  return permissions.isSuperadminBypass && isSandboxEnvironment(config);
}

/** Sale-invoice sandbox row (superadmin acting in company ERP). */
export function canShowSuperadminInvoiceSandboxUi(
  permissions: ResolvedPermissions,
  config: FbrConfig,
  options?: { productionLiveAt?: string | null },
): boolean {
  if (companyProductionInvoicingActive(config, options)) return false;
  return canUseFbrSandboxTesting(permissions, config, options);
}

export function isInvoiceSandboxTest(
  permissions: ResolvedPermissions,
  config: FbrConfig,
  fbrEnvironment?: "sandbox" | "production" | string | null,
  options?: { productionLiveAt?: string | null },
): boolean {
  if (!permissions.isSuperadminBypass) return false;
  if (companyProductionInvoicingActive(config, options)) return false;
  return canUseFbrSandboxTesting(permissions, config, options) && fbrEnvironment === "sandbox";
}

/** Persisted invoice is sandbox-fiscal only while the company is still on sandbox testing. */
export function isDocumentSandboxFiscal(
  doc: { fbrEnvironment?: string | null },
  config: FbrConfig,
  options?: { productionLiveAt?: string | null },
): boolean {
  if (companyProductionInvoicingActive(config, options)) return false;
  return doc.fbrEnvironment === "sandbox" && isSandboxEnvironment(config);
}
