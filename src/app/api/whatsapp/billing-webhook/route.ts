import { createHmac, timingSafeEqual } from "node:crypto";
import { applyBillingStatusUpdate } from "@/lib/collections/whatsapp-billing/service";
import { describeDeliveryFailure, isNotOnWhatsAppFailure, type WhatsAppStatusError } from "@/lib/whatsapp/delivery-failure";
import { applyPlatformInboxStatus } from "@/lib/whatsapp/webhook-status";
import { extractWebhookPricing, updateWhatsAppUsageEventStatus } from "@/lib/whatsapp/pricing/usage-events";
import { meterRoute } from "@/lib/cpu-meter";

export const dynamic = "force-dynamic";

function sameSecret(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function handleGET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token") ?? "";
  const challenge = url.searchParams.get("hub.challenge") ?? "";
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() ?? "";
  if (mode === "subscribe" && expected && sameSecret(token, expected)) {
    return new Response(challenge, { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

type StatusEvent = {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: WhatsAppStatusError[];
  recipient_id?: string;
  pricing?: { billable?: boolean; pricing_model?: string; category?: string };
};

async function handlePOST(request: Request) {
  const raw = await request.text();
  if (raw.length > 1_000_000) return new Response("Payload too large", { status: 413 });
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) return new Response("Forbidden", { status: 403 });
  const header = request.headers.get("x-hub-signature-256") ?? "";
  const expected = `sha256=${createHmac("sha256", appSecret).update(raw).digest("hex")}`;
  if (!sameSecret(header, expected)) return new Response("Forbidden", { status: 403 });

  let payload: {
    entry?: Array<{ changes?: Array<{ value?: { metadata?: { phone_number_id?: string }; statuses?: StatusEvent[] } }> }>;
  } = {};
  try {
    payload = JSON.parse(raw) as typeof payload;
  } catch {
    return Response.json({ ok: true });
  }

  let applied = 0;
  try {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const status of change.value?.statuses ?? []) {
          if (applied >= 200) return Response.json({ ok: true });
          applied += 1;
          if (!status.id || !status.status) continue;
          const stamp = Number(status.timestamp);
          const at = Number.isFinite(stamp) ? new Date(stamp * 1000).toISOString() : new Date().toISOString();
          const pricing = extractWebhookPricing(status.pricing);
          await updateWhatsAppUsageEventStatus({
            providerMessageId: status.id,
            status: status.status,
            pricing,
          });
          await applyBillingStatusUpdate({
            providerMessageId: status.id,
            status: status.status,
            error: describeDeliveryFailure(status.errors),
            at,
            ...(pricing ? { pricing } : {}),
          });
          await applyPlatformInboxStatus({
            phoneNumberId: change.value?.metadata?.phone_number_id ?? "",
            providerMessageId: status.id,
            status: status.status,
            pricing,
            recipientId: status.recipient_id,
            notOnWhatsApp: status.status === "failed" && isNotOnWhatsAppFailure(status.errors),
            at,
          });
        }
      }
    }
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }

  return Response.json({ ok: true });
}

export const GET = meterRoute("api:whatsapp/billing-webhook GET", handleGET);
export const POST = meterRoute("api:whatsapp/billing-webhook POST", handlePOST);
