import type { Messages } from "@/lib/i18n/types";
import { EMAIL_CENTER_ORG_UR } from "./email-center-org-ur";
import { EMAIL_CENTER_SUPERADMIN_UR } from "./email-center-superadmin-ur";
import { EMAIL_CENTER_CONNECTIONS_UR } from "./email-center-connections-ur";
import { EMAIL_CENTER_USAGE_UR } from "./email-center-usage-ur";
import { EMAIL_CENTER_LIFECYCLE_UR } from "./email-center-lifecycle-ur";
import { EMAIL_CENTER_OAUTH_UR } from "./email-center-oauth-ur";

/** Email control center copy (ur). Aggregates every workstream module. */
export const EMAIL_CENTER_UR: Messages = {
  ...EMAIL_CENTER_ORG_UR,
  ...EMAIL_CENTER_SUPERADMIN_UR,
  ...EMAIL_CENTER_CONNECTIONS_UR,
  ...EMAIL_CENTER_USAGE_UR,
  ...EMAIL_CENTER_LIFECYCLE_UR,
  ...EMAIL_CENTER_OAUTH_UR,
};
