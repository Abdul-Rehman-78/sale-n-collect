"use client";

import { useEffect, useState } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { openCompanyErp } from "@/actions/platform";
import { CompanyFbrTabSkeleton } from "@/components/superadmin/company-detail-tab-skeleton";

export function EnsureActingCompany({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void openCompanyErp(tenantId).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      router.refresh();
    }).catch(() => { if (active) setMessage("Could not open company workspace."); });
    return () => {
      active = false;
    };
  }, [tenantId, router]);

  if (message) {
    return <p className="text-sm text-pretty text-destructive">{message}</p>;
  }

  return <CompanyFbrTabSkeleton />;
}
