import { describe, expect, it } from "vitest";
import {
  canShowSuperadminInvoiceSandboxUi,
  canUseFbrSandboxTesting,
  companyProductionInvoicingActive,
  isDocumentSandboxFiscal,
  isInvoiceSandboxTest,
  resolvePersistedFbrEnvironment,
} from "@/lib/fbr-sandbox-access";
import type { ResolvedPermissions } from "@/lib/permissions/types";
import type { FbrConfig } from "@/types/database";

const config = (environment: string): FbrConfig => ({
  id: "1",
  tenantId: "t1",
  environment,
  useSimulator: false,
  sandboxToken: "s",
  productionToken: "",
  businessActivity: "Manufacturer",
  businessSector: "All Other Sectors",
  assignedScenarios: "SN018",
  statlCheckEnabled: true,
  refDataSyncedAt: null,
  updatedAt: "",
});

const superadmin: ResolvedPermissions = { isSuperadminBypass: true, keys: new Set() };
const companyUser: ResolvedPermissions = { isSuperadminBypass: false, keys: new Set() };

describe("fbr sandbox access", () => {
  it("allows sandbox invoice tests only for superadmin on sandbox tenant config", () => {
    expect(canUseFbrSandboxTesting(superadmin, config("sandbox"))).toBe(true);
    expect(canUseFbrSandboxTesting(superadmin, config("production"))).toBe(false);
    expect(
      isInvoiceSandboxTest(superadmin, config("sandbox"), "sandbox"),
    ).toBe(true);
    expect(
      isInvoiceSandboxTest(superadmin, config("production"), "sandbox"),
    ).toBe(false);
  });

  it("hides invoice sandbox UI after production is marked live", () => {
    expect(
      canShowSuperadminInvoiceSandboxUi(superadmin, config("sandbox"), {
        productionLiveAt: "2026-01-01",
      }),
    ).toBe(false);
    expect(canShowSuperadminInvoiceSandboxUi(superadmin, config("sandbox"), {})).toBe(true);
  });

  it("treats persisted invoices as sandbox-fiscal only when tenant config is sandbox", () => {
    expect(isDocumentSandboxFiscal({ fbrEnvironment: "sandbox" }, config("sandbox"))).toBe(
      true,
    );
    expect(isDocumentSandboxFiscal({ fbrEnvironment: "sandbox" }, config("production"))).toBe(
      false,
    );
    expect(isDocumentSandboxFiscal({ fbrEnvironment: "production" }, config("sandbox"))).toBe(
      false,
    );
  });

  it("locks admin and staff invoices to production once a production token is saved", () => {
    const live = { ...config("sandbox"), productionToken: "prod-token" };
    expect(companyProductionInvoicingActive(live)).toBe(true);
    expect(canUseFbrSandboxTesting(superadmin, live)).toBe(false);
    expect(canUseFbrSandboxTesting(companyUser, live)).toBe(false);
    expect(canShowSuperadminInvoiceSandboxUi(superadmin, live)).toBe(false);
    expect(isInvoiceSandboxTest(companyUser, live, "sandbox")).toBe(false);
    expect(isInvoiceSandboxTest(superadmin, live, "sandbox")).toBe(false);
    expect(isDocumentSandboxFiscal({ fbrEnvironment: "sandbox" }, live)).toBe(false);
    expect(resolvePersistedFbrEnvironment("sandbox", "prod-token")).toBe("production");
  });

  it("locks production when superadmin confirmed production live", () => {
    const sandbox = config("sandbox");
    expect(
      companyProductionInvoicingActive(sandbox, { productionLiveAt: "2026-04-01" }),
    ).toBe(true);
    expect(
      isInvoiceSandboxTest(superadmin, sandbox, "sandbox", { productionLiveAt: "2026-04-01" }),
    ).toBe(false);
    expect(
      isDocumentSandboxFiscal({ fbrEnvironment: "sandbox" }, sandbox, {
        productionLiveAt: "2026-04-01",
      }),
    ).toBe(false);
    expect(isInvoiceSandboxTest(companyUser, sandbox, "sandbox")).toBe(false);
  });
});
