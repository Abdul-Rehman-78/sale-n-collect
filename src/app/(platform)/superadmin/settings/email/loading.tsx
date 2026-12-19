import { EmailPageSkeleton } from "@/components/superadmin/email-center/email-page-skeleton";
import { parseOrgParam, parsePlatformEmailTab } from "@/components/superadmin/email-center/email-tabs";
import { getRequestSearchParam } from "@/lib/request-pathname";

/**
 * Route loading state for the Email page. Tab switches and organization changes change only the
 * URL, so this skeleton shows instead of the full-page loader. It reads the same URL state the page
 * reads, so it matches the tab being opened.
 */
export default async function SuperadminEmailSettingsLoading() {
  const tab = parsePlatformEmailTab(await getRequestSearchParam("tab"));
  const org = parseOrgParam(await getRequestSearchParam("org"));
  return <EmailPageSkeleton tab={tab} orgSelected={tab === "organizations" && org !== null} />;
}
