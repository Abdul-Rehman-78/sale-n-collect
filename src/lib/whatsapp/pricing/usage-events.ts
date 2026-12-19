import "server-only";

import { getSupabaseServiceRole } from "@/lib/supabase/server";

export type WebhookPricingMetadata = {
  billable?: boolean;
  category?: string;
  model?: string;
};

type RawWebhookPricing = {
  billable?: boolean;
  category?: string;
  pricing_model?: string;
};

function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
      (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL),
  );
}

export function isMissingPricingSchemaError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "42703" || error.code === "PGRST205") return true;
  const msg = error.message ?? "";
  return (
    /WhatsAppApiUsageEvent/i.test(msg) ||
    /\b(pricingBillable|pricingCategory|pricingModel)\b/.test(msg) ||
    /schema cache/i.test(msg)
  );
}

/** Normalizes Meta's `statuses[].pricing` block without keeping unknown keys. */
export function extractWebhookPricing(
  raw: RawWebhookPricing | null | undefined,
): WebhookPricingMetadata | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const billable = typeof raw.billable === "boolean" ? raw.billable : undefined;
  const category = typeof raw.category === "string" && raw.category.trim() ? raw.category.trim().toLowerCase() : undefined;
  const model =
    typeof raw.pricing_model === "string" && raw.pricing_model.trim()
      ? raw.pricing_model.trim().toUpperCase()
      : undefined;
  if (billable === undefined && category === undefined && model === undefined) return undefined;
  return { billable, category, model };
}

/**
 * Best-effort usage log for organization outbound WhatsApp API calls across non-billing senders.
 * Never throws and never affects message delivery results.
 */
export async function recordWhatsAppUsageEvent(args: {
  tenantId?: string | null;
  providerMessageId?: string | null;
  accountSource?: string | null;
  phoneNumberId?: string | null;
  recipient?: string | null;
  templateName?: string | null;
  category?: string | null;
  status?: string | null;
}): Promise<void> {
  const tenantId = args.tenantId?.trim();
  const providerMessageId = args.providerMessageId?.trim() ?? "";
  if (!tenantId || !providerMessageId || providerMessageId.startsWith("dryrun_")) return;
  if (!hasSupabaseConfig()) return;
  try {
    const sb = getSupabaseServiceRole();
    const { error } = await sb.from("WhatsAppApiUsageEvent").insert({
      tenantId,
      providerMessageId,
      accountSource: args.accountSource === "own" ? "own" : "platform",
      phoneNumberId: args.phoneNumberId?.trim() ?? "",
      recipient: (args.recipient ?? "").replace(/\D/g, ""),
      templateName: args.templateName?.trim() ?? "",
      category: args.category?.trim().toLowerCase() || "utility",
      status: args.status?.trim().toLowerCase() || "sent",
    });
    if (error && !isMissingPricingSchemaError(error)) {
      console.warn(JSON.stringify({ event: "whatsapp_usage_event_insert_failed", code: error.code }));
    }
  } catch {
    // Non-blocking bookkeeping only.
  }
}

/** Updates delivery status and optional webhook pricing metadata on WhatsAppApiUsageEvent. */
export async function updateWhatsAppUsageEventStatus(args: {
  tenantId?: string;
  providerMessageId: string;
  status: string;
  pricing?: WebhookPricingMetadata;
}): Promise<void> {
  const providerMessageId = args.providerMessageId.trim();
  if (!providerMessageId || !hasSupabaseConfig()) return;
  if (!["sent", "delivered", "read", "failed"].includes(args.status)) return;
  try {
    const sb = getSupabaseServiceRole();
    const patch: Record<string, unknown> = { status: args.status };
    if (args.pricing?.billable !== undefined) patch.pricingBillable = args.pricing.billable;
    if (args.pricing?.category !== undefined) patch.pricingCategory = args.pricing.category;
    if (args.pricing?.model !== undefined) patch.pricingModel = args.pricing.model;

    let query = sb.from("WhatsAppApiUsageEvent").update(patch).eq("providerMessageId", providerMessageId);
    if (args.tenantId) query = query.eq("tenantId", args.tenantId);
    const { error } = await query;
    if (error && !isMissingPricingSchemaError(error)) {
      console.warn(JSON.stringify({ event: "whatsapp_usage_event_update_failed", code: error.code }));
    }
  } catch {
    // Non-blocking bookkeeping only.
  }
}

/** Stores Meta webhook pricing fields on WhatsAppInboxReceipt without changing the receipt RPC signature. */
export async function updateInboxReceiptPricing(args: {
  tenantId: string;
  phoneNumberId: string;
  providerMessageId: string;
  pricing?: WebhookPricingMetadata;
}): Promise<void> {
  if (!args.pricing || !args.providerMessageId.trim() || !hasSupabaseConfig()) return;
  const patch: Record<string, unknown> = {};
  if (args.pricing.billable !== undefined) patch.pricingBillable = args.pricing.billable;
  if (args.pricing.category !== undefined) patch.pricingCategory = args.pricing.category;
  if (args.pricing.model !== undefined) patch.pricingModel = args.pricing.model;
  if (!Object.keys(patch).length) return;
  try {
    const sb = getSupabaseServiceRole();
    const { error } = await sb
      .from("WhatsAppInboxReceipt")
      .update(patch)
      .eq("tenantId", args.tenantId)
      .eq("phoneNumberId", args.phoneNumberId)
      .eq("providerMessageId", args.providerMessageId.trim());
    if (error && !isMissingPricingSchemaError(error)) {
      console.warn(JSON.stringify({ event: "whatsapp_inbox_receipt_pricing_failed", code: error.code }));
    }
  } catch {
    // Non-blocking bookkeeping only.
  }
}
