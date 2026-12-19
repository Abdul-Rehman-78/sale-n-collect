"use client";

import { useEffect } from "react";
import { clearActingTenantIfCompanyMissing } from "@/actions/platform";

/** Clears jadeedx_acting_tenant when the company row was deleted (safe in Server Actions). */
export function PruneStaleActingTenant() {
  useEffect(() => {
    void clearActingTenantIfCompanyMissing();
  }, []);
  return null;
}
