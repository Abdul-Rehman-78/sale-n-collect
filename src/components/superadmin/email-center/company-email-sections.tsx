"use client";

import { useSearchParams } from "next/navigation";
import { OrganizationEmailDetail } from "@/components/superadmin/organizations/organization-detail";
import { parseOrgEmailSection } from "./email-tabs";
import type { CompanyEmailView } from "./view-types";

/**
 * Company Email tab body. The same sections as the Organizations tab: Overview, Limits and
 * Access (?section=). The company page provides the title and the tab strip.
 */
export function CompanyEmailSections({
  view,
  companyName,
  origin,
}: {
  view: CompanyEmailView;
  companyName: string;
  /** Public app origin, read on the server (NEXT_PUBLIC_APP_URL). */
  origin: string;
}) {
  const section = parseOrgEmailSection(useSearchParams().get("section"));
  return (
    <OrganizationEmailDetail
      view={{ ...view, companyName: companyName || view.companyName }}
      section={section}
      scope="company"
      origin={origin}
    />
  );
}
