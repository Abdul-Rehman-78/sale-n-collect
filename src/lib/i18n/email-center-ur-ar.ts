import type { Messages } from "@/lib/i18n/types";
import { EMAIL_CENTER_ORG_UR_AR } from "./email-center-org-ur-ar";
import { EMAIL_CENTER_SUPERADMIN_UR_AR } from "./email-center-superadmin-ur-ar";
import { EMAIL_CENTER_CONNECTIONS_UR_AR } from "./email-center-connections-ur-ar";
import { EMAIL_CENTER_USAGE_UR_AR } from "./email-center-usage-ur-ar";
import { EMAIL_CENTER_LIFECYCLE_UR_AR } from "./email-center-lifecycle-ur-ar";
import { EMAIL_CENTER_OAUTH_UR_AR } from "./email-center-oauth-ur-ar";

/** Email control center copy (ur-ar). Aggregates every workstream module. */
export const EMAIL_CENTER_UR_AR: Messages = {
  ...EMAIL_CENTER_ORG_UR_AR,
  ...EMAIL_CENTER_SUPERADMIN_UR_AR,
  ...EMAIL_CENTER_CONNECTIONS_UR_AR,
  ...EMAIL_CENTER_USAGE_UR_AR,
  ...EMAIL_CENTER_LIFECYCLE_UR_AR,
  ...EMAIL_CENTER_OAUTH_UR_AR,
};
