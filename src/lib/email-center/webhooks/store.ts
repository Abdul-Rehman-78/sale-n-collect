import { createEmailCenterStores } from "@/lib/email-center/store";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import type { MessageLookup, SendWebhookDeps } from "./send-events";

/**
 * Webhook-specific persistence. Ledger status updates and suppression writes reuse
 * the email-center stores. Every query takes the tenant explicitly, except the
 * platform send-route lookup, which only picks the tenant that owns a ledger row.
 */

const PG_UNIQUE_VIOLATION = "23505";

export function createSendWebhookDeps(): SendWebhookDeps {
  const db = getSupabaseServiceRole();
  const stores = createEmailCenterStores();

  return {
    events: {
      async claim(row) {
        const { error } = await db.from("EmailSendWebhookEvent").insert({
          svixId: row.svixId,
          tenantId: row.tenantId,
          eventType: row.eventType,
          providerMessageId: row.providerMessageId,
          result: "",
          receivedAt: row.receivedAt,
        });
        if (!error) return "claimed";
        if (error.code === PG_UNIQUE_VIOLATION) return "duplicate";
        throw new Error(`EmailSendWebhookEvent insert failed: ${error.message}`);
      },
      async complete(svixId, result) {
        const { error } = await db
          .from("EmailSendWebhookEvent")
          .update({ result })
          .eq("svixId", svixId);
        if (error) throw new Error(`EmailSendWebhookEvent update failed: ${error.message}`);
      },
      async release(svixId) {
        const { error } = await db.from("EmailSendWebhookEvent").delete().eq("svixId", svixId);
        if (error) throw new Error(`EmailSendWebhookEvent release failed: ${error.message}`);
      },
    },
    messages: {
      async findByProviderMessageId(tenantId, providerMessageId): Promise<MessageLookup | null> {
        const { data, error } = await db
          .from("EmailMessage")
          .select("id, status, toEmails")
          .eq("tenantId", tenantId)
          .eq("providerMessageId", providerMessageId)
          .limit(1)
          .maybeSingle();
        if (error) throw new Error(`EmailMessage lookup failed: ${error.message}`);
        if (!data) return null;
        return {
          id: String(data.id),
          status: data.status as MessageLookup["status"],
          toEmails: Array.isArray(data.toEmails) ? (data.toEmails as string[]) : [],
        };
      },
      updateMessageStatus: stores.messages.updateMessageStatus,
    },
    suppressions: stores.suppressions,
  };
}

/**
 * Finds the company that owns a ledger row for a Resend email_id. Used by the
 * platform send-event route, whose secret does not identify a tenant.
 */
export async function resolveTenantForProviderMessage(providerMessageId: string): Promise<string | null> {
  const id = providerMessageId.trim();
  if (!id) return null;
  const { data, error } = await getSupabaseServiceRole()
    .from("EmailMessage")
    .select("tenantId")
    .eq("providerMessageId", id)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`EmailMessage tenant lookup failed: ${error.message}`);
  return data && typeof data.tenantId === "string" ? data.tenantId : null;
}
