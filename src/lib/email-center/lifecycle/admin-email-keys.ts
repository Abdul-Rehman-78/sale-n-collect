/**
 * Email permission keys that company admins receive by default. Mirrors the
 * settings.email.* and email.inbox.view entries in the permission catalog.
 * The backfill migration 20261107131250_backfill_email_admin_keys.sql inserts
 * the same four keys. A test keeps this list equal to the catalog.
 */
export const ADMIN_EMAIL_PERMISSION_KEYS = [
  "settings.email.view",
  "settings.email.send",
  "settings.email.settings",
  "email.inbox.view",
] as const;

export type AdminEmailPermissionKey = (typeof ADMIN_EMAIL_PERMISSION_KEYS)[number];
