import type { Messages } from "@/lib/i18n/types";
import { EMAIL_CENTER_ORG_EN } from "./email-center-org-en";
import { EMAIL_CENTER_SUPERADMIN_EN } from "./email-center-superadmin-en";
import { EMAIL_CENTER_CONNECTIONS_EN } from "./email-center-connections-en";
import { EMAIL_CENTER_USAGE_EN } from "./email-center-usage-en";
import { EMAIL_CENTER_LIFECYCLE_EN } from "./email-center-lifecycle-en";
import { EMAIL_CENTER_OAUTH_EN } from "./email-center-oauth-en";

/** Email control center copy (en). Aggregates every workstream module. */
export const EMAIL_CENTER_EN: Messages = {
  ...EMAIL_CENTER_ORG_EN,
  ...EMAIL_CENTER_SUPERADMIN_EN,
  ...EMAIL_CENTER_CONNECTIONS_EN,
  ...EMAIL_CENTER_USAGE_EN,
  ...EMAIL_CENTER_LIFECYCLE_EN,
  ...EMAIL_CENTER_OAUTH_EN,
};
