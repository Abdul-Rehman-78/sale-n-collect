import "server-only";

import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { createProviderStore } from "@/lib/email-center/store/provider-store";
import { isRecord, type EmailDb } from "@/lib/email-center/store/shared";
import type { EmailBillingLogRow } from "./types";

type Delivery = NonNullable<EmailBillingLogRow["delivery"]>;

/** Resolve only this page's recorded send routes; never infer a provider from today's active route. */
export async function loadEmailBillingDeliveryRoutes(
  tenantId: string,
  messageIds: readonly string[],
  client?: EmailDb,
): Promise<Map<string, Delivery>> {
  if (!tenantId.trim()) throw new Error("Billing delivery routes require a tenantId");
  const ids = [...new Set(messageIds.filter(Boolean))];
  if (!ids.length) return new Map();

  const db = client ?? getSupabaseServiceRole();
  const { data, error } = await db.from("EmailMessage")
    .select("id,connectionKey,usedPlatformFallback")
    .eq("tenantId", tenantId)
    .in("id", ids);
  if (error) throw new Error(`Load billing delivery routes: ${error.message}`);

  const rows = (data ?? []) as { id: string; connectionKey: string; usedPlatformFallback: boolean }[];
  const hosts = new Map<string, string>();
  // Match the SMTP vendor tiles used by Email settings. Only the host leaves this server module.
  for (const [connectionKey, provider] of [["smtp_send", "smtp"], ["outlook_send", "smtp_outlook"]] as const) {
    if (!rows.some((row) => row.connectionKey === connectionKey && !row.usedPlatformFallback)) continue;
    const credentials = await createProviderStore(db).getCompanyProviderCredentials(tenantId, provider).catch(() => null);
    const payload = credentials?.credentials;
    const host = isRecord(payload) ? payload.host : null;
    if (typeof host === "string" && host) hosts.set(connectionKey, host);
  }

  return new Map(rows.map((row) => [row.id, {
    connectionKey: row.connectionKey,
    usedPlatformFallback: row.usedPlatformFallback,
    host: hosts.get(row.connectionKey) ?? null,
  }]));
}
