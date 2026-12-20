import "server-only";

import { meterCpu } from "@/lib/cpu-meter";
import {
  applyBillingStatusUpdate,
  redactStoredError,
  rememberPendingReceipt,
} from "@/lib/collections/whatsapp-billing/service";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { check, sb } from "@/lib/whatsapp/inbox/server";
import {
  updateInboxReceiptPricing,
  updateWhatsAppUsageEventStatus,
  type WebhookPricingMetadata,
} from "@/lib/whatsapp/pricing/usage-events";

export type WebhookStatusInput = {
  tenantId: string;
  phoneNumberId: string;
  providerMessageId: string;
  status: string;
  pricing?: WebhookPricingMetadata;
  /** Delivery failure text, for failed statuses only. */
  error?: string;
  /** ISO time Meta reports for the status. */
  at: string;
  /** The customer's WhatsApp id (`recipient_id` on the Meta status). */
  recipientId?: string;
  /** Set when Meta reports the recipient cannot receive WhatsApp messages (error 131026). */
  notOnWhatsApp?: boolean;
};

// Once the RPC is known to be missing (migration not applied) skip it for a while and use the separate writes.
let statusRpcMissingUntil = 0;

/**
 * Records one delivery status from a Meta webhook: the inbox receipt, its pricing, the usage event and the
 * collections billing message. The database function does all four in one call (CPU audit #5); the separate
 * writes below are the fallback while the function is missing or failing.
 */
export async function applyWebhookStatus(input: WebhookStatusInput): Promise<void> {
  await applyDeliveryStatus(input);
  if (input.status === "failed" && input.notOnWhatsApp && input.recipientId) {
    await markNotOnWhatsApp({
      tenantId: input.tenantId,
      phoneNumberId: input.phoneNumberId,
      recipient: input.recipientId,
      at: input.at,
    });
  }
}

/**
 * Flags the conversation so the inbox shows "Not on WhatsApp". Best-effort: the delivery status above is already
 * saved, and a missing migration or a transient error must not fail the webhook.
 */
export async function markNotOnWhatsApp(args: {
  tenantId: string;
  phoneNumberId: string;
  recipient: string;
  at?: string;
}): Promise<void> {
  try {
    check(
      await sb().rpc("mark_whatsapp_not_on_whatsapp", {
        p_tenant: args.tenantId,
        p_phone: args.phoneNumberId,
        p_recipient: args.recipient.replace(/[^0-9]/g, ""),
        p_at: args.at ?? new Date().toISOString(),
      }),
    );
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "whatsapp_not_on_whatsapp_mark_failed",
        tenantId: args.tenantId,
        message: error instanceof Error ? error.message : "unknown",
      }),
    );
  }
}

async function applyDeliveryStatus(input: WebhookStatusInput): Promise<void> {
  if (Date.now() >= statusRpcMissingUntil && process.env.VITEST !== "true") {
    try {
      const { data, error } = await getSupabaseServiceRole().rpc("apply_whatsapp_webhook_status", {
        p_tenant: input.tenantId,
        p_phone: input.phoneNumberId,
        p_wamid: input.providerMessageId,
        p_status: input.status,
        p_pricing: input.pricing ?? null,
        p_error: input.status === "failed" ? redactStoredError(input.error ?? "Delivery failed.") : null,
        p_at: input.at,
      });
      if (!error && data && typeof data === "object") {
        const matches = (data as { billingMatches?: number }).billingMatches;
        // No billing message yet (the send is still being recorded): keep the status to apply when it appears.
        if (matches === 0) {
          rememberPendingReceipt(input.providerMessageId.trim(), {
            status: input.status,
            error: input.error,
            at: input.at,
            ...(input.pricing ? { pricing: input.pricing } : {}),
          });
        }
        return;
      }
      if (error && /does not exist|schema cache/i.test(error.message ?? "")) {
        statusRpcMissingUntil = Date.now() + 10 * 60_000;
      }
    } catch {
      // No service-role configuration or a transport error: use the separate writes.
    }
  }
  await applyWebhookStatusSeparately(input);
}

async function applyWebhookStatusSeparately(input: WebhookStatusInput): Promise<void> {
  await meterCpu("webhook:receipt", async () =>
    check(
      await sb().rpc("receipt_whatsapp_inbox", {
        p_tenant: input.tenantId,
        p_phone: input.phoneNumberId,
        p_wamid: input.providerMessageId,
        p_status: input.status,
      }),
    ),
  );
  if (input.pricing) {
    await meterCpu("webhook:receipt-pricing", () =>
      updateInboxReceiptPricing({
        tenantId: input.tenantId,
        phoneNumberId: input.phoneNumberId,
        providerMessageId: input.providerMessageId,
        pricing: input.pricing,
      }),
    );
  }
  await meterCpu("webhook:usage-status", () =>
    updateWhatsAppUsageEventStatus({
      tenantId: input.tenantId,
      providerMessageId: input.providerMessageId,
      status: input.status,
      pricing: input.pricing,
    }),
  );
  await meterCpu("webhook:billing-status", () =>
    applyBillingStatusUpdate({
      tenantId: input.tenantId,
      providerMessageId: input.providerMessageId,
      status: input.status,
      error: input.error,
      at: input.at,
      ...(input.pricing ? { pricing: input.pricing } : {}),
    }),
  );
}

/**
 * Platform-number webhook: the shared Amekit Sales and Collect number serves every company, so the tenant is found from the send
 * itself (its usage event, else its billing message). Updates only the inbox side (receipt, pricing, "Not on
 * WhatsApp"); the platform route already updates the usage event and billing message by message id.
 * Best-effort: a message that is not in any inbox (OTPs, invites) simply has no tenant and is skipped.
 */
export async function applyPlatformInboxStatus(input: {
  phoneNumberId: string;
  providerMessageId: string;
  status: string;
  pricing?: WebhookPricingMetadata;
  recipientId?: string;
  notOnWhatsApp?: boolean;
  at: string;
}): Promise<void> {
  const wamid = input.providerMessageId.trim();
  const phone = input.phoneNumberId.trim();
  if (!wamid || !phone) return;
  try {
    const db = getSupabaseServiceRole();
    let tenantId = "";
    const usage = await db
      .from("WhatsAppApiUsageEvent")
      .select("tenantId")
      .eq("providerMessageId", wamid)
      .limit(1)
      .maybeSingle();
    tenantId = (usage.data as { tenantId?: string } | null)?.tenantId ?? "";
    if (!tenantId) {
      const billing = await db
        .from("WhatsAppBillingMessage")
        .select("tenantId")
        .eq("providerMessageId", wamid)
        .limit(1)
        .maybeSingle();
      tenantId = (billing.data as { tenantId?: string } | null)?.tenantId ?? "";
    }
    if (!tenantId) return;
    check(
      await sb().rpc("receipt_whatsapp_inbox", {
        p_tenant: tenantId,
        p_phone: phone,
        p_wamid: wamid,
        p_status: input.status,
      }),
    );
    if (input.pricing) {
      await updateInboxReceiptPricing({
        tenantId,
        phoneNumberId: phone,
        providerMessageId: wamid,
        pricing: input.pricing,
      });
    }
    if (input.status === "failed" && input.notOnWhatsApp && input.recipientId) {
      await markNotOnWhatsApp({ tenantId, phoneNumberId: phone, recipient: input.recipientId, at: input.at });
    }
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "whatsapp_platform_inbox_status_failed",
        message: error instanceof Error ? error.message : "unknown",
      }),
    );
  }
}
