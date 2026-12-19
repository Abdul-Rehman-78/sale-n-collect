"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getCompanyFbrSetup } from "@/actions/platform";
import {
  saveCompanyFbrSetupForSuperadmin,
  syncCompanyFbrReferenceForSuperadmin,
  testCompanyFbrSandboxForSuperadmin,
} from "@/actions/superadmin-company-access";
import {
  activateCompanyProductionInvoicing,
  confirmCompanySandboxTestingDone,
} from "@/actions/superadmin-company-ops";
import { CompanyFbrWorkspace } from "@/components/superadmin/company-fbr-workspace";
import { CompanyFbrTabSkeleton } from "@/components/superadmin/company-detail-tab-skeleton";

type Setup = NonNullable<Awaited<ReturnType<typeof getCompanyFbrSetup>>>;

function scenarioIdList(raw: string) {
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export function CompanyFbrManager({ tenantId }: { tenantId: string }) {
  const trimmedTenant = tenantId.trim();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [loading, setLoading] = useState(() => trimmedTenant.length > 0);
  const [fetchTenant, setFetchTenant] = useState(trimmedTenant);

  if (fetchTenant !== trimmedTenant) {
    setFetchTenant(trimmedTenant);
    setLoading(trimmedTenant.length > 0);
    setSetup(null);
  }

  useEffect(() => {
    if (!trimmedTenant) return;
    let active = true;
    getCompanyFbrSetup(trimmedTenant)
      .then((row) => {
        if (!active) return;
        setSetup(row);
      })
      .catch(() => {
        if (active) toast.error("Could not load FBR setup for this company.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [trimmedTenant]);

  async function refreshSetup() {
    const refreshed = await getCompanyFbrSetup(trimmedTenant);
    setSetup(refreshed);
    setFormKey((key) => key + 1);
  }

  if (!tenantId.trim()) {
    return <p className="text-sm text-pretty text-muted-foreground">Company not found.</p>;
  }

  if (loading) {
    return <CompanyFbrTabSkeleton />;
  }

  if (!setup) {
    return <p className="text-sm text-pretty text-muted-foreground">No FBR setup for this company.</p>;
  }

  const environment: "sandbox" | "production" =
    setup.environment === "production" || setup.productionTokenSaved || setup.productionLiveAt
      ? "production"
      : "sandbox";

  return (
    <CompanyFbrWorkspace
      key={`${trimmedTenant}-${formKey}`}
      tenantId={trimmedTenant}
      initialEnvironment={environment}
      useSimulator={setup.useSimulator}
      businessActivity={setup.businessActivity}
      businessSector={setup.businessSector}
      statlCheckEnabled={setup.statlCheckEnabled}
      assignedScenarios={scenarioIdList(setup.assignedScenarios)}
      scenarioStatus={setup.scenarios}
      refDataSyncedAt={setup.refDataSyncedAt}
      sandboxTokenSaved={setup.sandboxTokenSaved}
      productionTokenSaved={setup.productionTokenSaved}
      sandboxTestingDoneAt={setup.sandboxTestingDoneAt}
      productionLiveAt={setup.productionLiveAt}
      onConfirmSandboxDone={async () => {
        const result = await confirmCompanySandboxTestingDone(trimmedTenant);
        if (!result.ok) throw new Error(result.message);
        await refreshSetup();
      }}
      onConfirmProductionLive={async (input) => {
        const result = await activateCompanyProductionInvoicing(trimmedTenant, {
          productionToken: input.productionToken,
          businessActivity: input.businessActivity,
          businessSector: input.businessSector,
          assignedScenarios: input.assignedScenarios,
          statlCheckEnabled: input.statlCheckEnabled,
          useSimulator: input.useSimulator,
        });
        if (!result.ok) throw new Error(result.message);
        await refreshSetup();
      }}
      onSave={async (input) => {
        const result = await saveCompanyFbrSetupForSuperadmin(trimmedTenant, {
          environment: input.environment === "production" ? "production" : "sandbox",
          ...(input.sandboxToken.trim() ? { sandboxToken: input.sandboxToken.trim() } : {}),
          ...(input.productionToken.trim() ? { productionToken: input.productionToken.trim() } : {}),
          useSimulator: input.useSimulator,
          statlCheckEnabled: input.statlCheckEnabled,
          businessActivity: input.businessActivity,
          businessSector: input.businessSector,
          assignedScenarios: input.assignedScenarios,
        });
        if (!result.ok) throw new Error(result.message);
        await refreshSetup();
      }}
      onTestSandbox={(input) => testCompanyFbrSandboxForSuperadmin(trimmedTenant, input)}
      onSyncReference={async () => {
        const result = await syncCompanyFbrReferenceForSuperadmin(trimmedTenant);
        if (!result.ok) throw new Error(result.message);
        await refreshSetup();
        return result;
      }}
    />
  );
}
