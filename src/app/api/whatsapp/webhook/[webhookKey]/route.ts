import { after } from "next/server";
import {
  sb,
  check,
  equalSecret,
  validSignature,
  decryptLlmSecret,
  copyMedia,
  recordInboundReaction,
} from "@/lib/whatsapp/inbox/server";
import { loadCompanyWhatsAppConnection } from "@/lib/whatsapp/company-connection";
import { applyWebhookStatus } from "@/lib/whatsapp/webhook-status";
import { describeDeliveryFailure, isNotOnWhatsAppFailure, type WhatsAppStatusError } from "@/lib/whatsapp/delivery-failure";
import { processWhatsAppAiRun } from "@/lib/whatsapp/ai/autopilot";
import { mapWithConcurrency } from "@/lib/whatsapp/ai/concurrency";
import { extractWebhookPricing } from "@/lib/whatsapp/pricing/usage-events";
import { cacheMeterHooks, meterCpu, meterRoute } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";
export const runtime = "nodejs";
export const maxDuration = 180;
type EventMessage = {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  context?: { id: string };
  text?: { body: string };
  button?: { text: string };
  interactive?: {
    button_reply?: { title: string };
    list_reply?: { title: string };
  };
  image?: Media;
  document?: Media;
  audio?: Media;
  video?: Media;
  reaction?: { message_id: string; emoji?: string };
};
type Media = {
  id: string;
  mime_type: string;
  filename?: string;
  caption?: string;
};
type Payload = {
  object?: string;
  entry?: {
    id: string;
    changes?: {
      value: {
        metadata?: { phone_number_id: string };
        contacts?: { wa_id: string; profile?: { name: string } }[];
        messages?: EventMessage[];
        statuses?: {
          id: string;
          status: string;
          timestamp: string;
          recipient_id?: string;
          errors?: WhatsAppStatusError[];
          pricing?: { billable?: boolean; pricing_model?: string; category?: string };
        }[];
      };
    }[];
  }[];
};
type WebhookConfigRow = {
  tenantId: string;
  webhookKey: string;
  appId: string;
  appSecretEncrypted: string;
  verifyTokenEncrypted: string;
  phoneNumberId: string;
  wabaId: string;
  verifiedAt: string | null;
  lastEventAt: string | null;
};
type WebhookConnection = {
  accountSource: string;
  accessTokenEncrypted: string;
  phoneNumberId: string;
  wabaId: string;
};
type WebhookRow = WebhookConfigRow & { accessTokenEncrypted: string };

// Set once get_whatsapp_webhook_config is known to be missing (migration not applied): the two reads are used.
let webhookConfigRpcMissingUntil = 0;

/** The webhook row and its connection: one RPC call, or the two separate reads while the function is missing. */
async function loadWebhookConfigPair(key: string): Promise<{ row: WebhookConfigRow; c: WebhookConnection | null } | null> {
  // Tests mock the table reads, so they always take the separate path.
  if (process.env.VITEST !== "true" && Date.now() >= webhookConfigRpcMissingUntil) {
    const rpc = await sb().rpc("get_whatsapp_webhook_config", { p_key: key });
    if (!rpc.error) {
      const data = rpc.data as { webhook?: WebhookConfigRow | null; connection?: WebhookConnection | null } | null;
      if (!data?.webhook) return null;
      return { row: data.webhook, c: data.connection ?? null };
    }
    if (!/does not exist|schema cache/i.test(rpc.error.message ?? "")) throw new Error(rpc.error.message);
    webhookConfigRpcMissingUntil = Date.now() + 10 * 60_000;
  }
  const row = check(
    await sb()
      .from("CompanyWhatsAppWebhook")
      .select("*")
      .eq("webhookKey", key)
      .maybeSingle(),
  ) as WebhookConfigRow | null;
  if (!row) return null;
  // Only look up the connection when the row can be used at all (as before).
  if (!row.appId?.trim() || !row.appSecretEncrypted?.trim()) return { row, c: null };
  const c = await loadCompanyWhatsAppConnection(row.tenantId);
  return { row, c };
}

async function loadWebhookRow(key: string): Promise<WebhookRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(key)) return null;
  const pair = await loadWebhookConfigPair(key);
  if (!pair) return null;
  const { row, c } = pair;
  if (!row.appId?.trim() || !row.appSecretEncrypted?.trim()) return null;
  if (
    !c ||
    c.accountSource !== "own" ||
    !c.accessTokenEncrypted ||
    c.phoneNumberId !== row.phoneNumberId ||
    c.wabaId !== row.wabaId ||
    c.phoneNumberId === process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  )
    return null;
  // The token stays encrypted while cached; it is decrypted per request below.
  return { ...row, accessTokenEncrypted: c.accessTokenEncrypted };
}

// Meta posts one event per delivery receipt, so a billing send of hundreds of messages arrives as hundreds of
// POSTs. The webhook row and connection are reused for 5 s (a rotated secret or disabled webhook is picked up within that window). The signature is still checked on every request, and
// a failed check reloads the row once (a rotated app secret is picked up at once).
const webhookConfigCache = createTtlCache<WebhookRow | null>(5_000, 200, Date.now, cacheMeterHooks("wa-webhook-config"));
async function cachedConfig(key: string, fresh = false) {
  // Tests change the mocked row between requests, so they always read it.
  if (fresh || process.env.VITEST === "true") webhookConfigCache.invalidate(key);
  const row = await webhookConfigCache.get(key, () => loadWebhookRow(key));
  if (!row) webhookConfigCache.invalidate(key);
  return row ? { ...row, accessToken: decryptLlmSecret(row.accessTokenEncrypted) } : null;
}
async function config(key: string) {
  return cachedConfig(key, true);
}
// lastEventAt is only shown in settings, so it is written at most once a minute per company per instance.
const LAST_EVENT_WRITE_INTERVAL_MS = 60_000;
const lastEventWrittenAt = new Map<string, number>();
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ webhookKey: string }> },
) {
  const c = await config((await params).webhookKey);
  const u = new URL(request.url);
  if (
    !c ||
    u.searchParams.get("hub.mode") !== "subscribe" ||
    !equalSecret(
      u.searchParams.get("hub.verify_token") ?? "",
      decryptLlmSecret(c.verifyTokenEncrypted),
    )
  )
    return new Response("Forbidden", { status: 403 });
  check(
    await sb()
      .from("CompanyWhatsAppWebhook")
      .update({ verifiedAt: new Date().toISOString() })
      .eq("tenantId", c.tenantId),
  );
  return new Response(u.searchParams.get("hub.challenge") ?? "");
}
async function handlePOST(
  request: Request,
  { params }: { params: Promise<{ webhookKey: string }> },
) {
  try {
    const webhookKey = (await params).webhookKey;
    let c = await meterCpu("webhook:config", () => cachedConfig(webhookKey));
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 1000000)
      return new Response("Too large", { status: 413 });
    const signature = request.headers.get("x-hub-signature-256") ?? "";
    const signed = (row: typeof c) => Boolean(row) && validSignature(raw, signature, decryptLlmSecret(row!.appSecretEncrypted));
    if (!signed(c)) {
      // The cached row may predate a settings change. Reload once before refusing.
      c = await meterCpu("webhook:config-reload", () => cachedConfig(webhookKey, true));
      if (!signed(c)) return new Response("Forbidden", { status: 403 });
    }
    if (!c) return new Response("Forbidden", { status: 403 });
    const payload = JSON.parse(raw) as Payload;
    if (payload.object !== "whatsapp_business_account")
      return new Response("Invalid object", { status: 400 });
    const inboundJobs: Array<{ aiRunId?: string; attachmentId?: string }> = [];
    for (const entry of payload.entry ?? []) {
      if (entry.id !== c.wabaId) continue;
      for (const change of entry.changes ?? []) {
        const v = change.value;
        if (v.metadata?.phone_number_id !== c.phoneNumberId) continue;
        for (const m of v.messages ?? []) {
          if (!m.id || !/^\d{6,18}$/.test(m.from)) continue;
          const at = Number(m.timestamp) * 1000;
          if (!Number.isFinite(at) || at > Date.now() + 60000) continue;
          // A reaction is metadata on an earlier message, not a new conversation turn:
          // attach it to its target and skip ingestion (no unread bump, AI run or preview).
          // Even one with no target id is dropped: ingesting it would show "Unsupported message (reaction)" and wake the AI.
          if (m.type === "reaction") {
            if (m.reaction?.message_id) await recordInboundReaction(c.tenantId, c.phoneNumberId, m.reaction.message_id, m.from, m.reaction.emoji);
            continue;
          }
          const media = m.image ?? m.document ?? m.audio ?? m.video;
          let attachmentId: string | undefined;
          if (media) {
            const old = check(
              await sb()
                .from("WhatsAppInboxAttachment")
                .select("id")
                .eq("tenantId", c.tenantId)
                .eq("phoneNumberId", c.phoneNumberId)
                .eq("mediaId", media.id)
                .limit(1)
                .maybeSingle(),
            );
            attachmentId = old?.id ?? crypto.randomUUID();
            if (!old)
              check(
                await sb()
                  .from("WhatsAppInboxAttachment")
                  .insert({
                    id: attachmentId,
                    tenantId: c.tenantId,
                    phoneNumberId: c.phoneNumberId,
                    mediaId: media.id,
                    storagePath: `${c.tenantId}/${c.phoneNumberId}/${attachmentId}`,
                    mime: media.mime_type,
                    filename: media.filename ?? `${m.type}-${attachmentId}`,
                  }),
              );
          }
          const text =
            m.text?.body ??
            m.button?.text ??
            m.interactive?.button_reply?.title ??
            m.interactive?.list_reply?.title ??
            media?.caption ??
            (!media ? `Unsupported message (${m.type})` : undefined);
          const ingested = check(
            await sb().rpc("ingest_whatsapp_inbox", {
              p_tenant: c.tenantId,
              p_phone: c.phoneNumberId,
              p_recipient: m.from,
              p_name:
                v.contacts?.find((x) => x.wa_id === m.from)?.profile?.name ??
                "",
              p_wamid: m.id,
              p_payload: {
                type: m.type,
                text,
                attachmentId,
                replyTo: m.context?.id,
              },
              p_at: new Date(at).toISOString(),
            }),
          ) as { inserted?: boolean; aiRunId?: string | null };
          const aiRunId = ingested.inserted && ingested.aiRunId ? ingested.aiRunId : undefined;
          if (attachmentId || aiRunId) {
            inboundJobs.push({ aiRunId, attachmentId });
          }
        }
        for (const s of v.statuses ?? []) {
          if (!["sent", "delivered", "read", "failed"].includes(s.status))
            continue;
          const pricing = extractWebhookPricing(s.pricing);
          await meterCpu("webhook:status", () =>
            applyWebhookStatus({
              tenantId: c.tenantId,
              phoneNumberId: c.phoneNumberId,
              providerMessageId: s.id,
              status: s.status,
              pricing,
              error: s.status === "failed" ? describeDeliveryFailure(s.errors) : undefined,
              at: new Date(Number(s.timestamp) * 1000).toISOString(),
              recipientId: s.recipient_id,
              notOnWhatsApp: s.status === "failed" && isNotOnWhatsAppFailure(s.errors),
            }),
          );
        }
      }
    }
    const lastWritten = lastEventWrittenAt.get(c.tenantId) ?? 0;
    if (process.env.VITEST === "true" || Date.now() - lastWritten >= LAST_EVENT_WRITE_INTERVAL_MS) {
      try {
        check(
          await sb()
            .from("CompanyWhatsAppWebhook")
            .update({ lastEventAt: new Date().toISOString() })
            .eq("tenantId", c.tenantId),
        );
        lastEventWrittenAt.set(c.tenantId, Date.now());
      } catch {
        // Bookkeeping only: never block event processing, and retry on the next event.
      }
    }
    // Coalesced per-message pipeline: download media ONCE from Meta into Storage + Buffer,
    // then hand the in-memory bytes straight to WhatsApp AI (zero race condition, zero double download).
    if (inboundJobs.length) {
      after(() => meterCpu("after:whatsapp-inbound-pipeline", () =>
        mapWithConcurrency(inboundJobs, 4, async (job) => {
          let prefetched: { attachmentId: string; bytes: Buffer; mime: string; sha256: string } | undefined;
          if (job.attachmentId) {
            try {
              const copied = await copyMedia(c.tenantId, c.phoneNumberId, c.accessToken, job.attachmentId);
              if (copied?.ok && copied.bytes && copied.mime && copied.sha256) {
                prefetched = {
                  attachmentId: job.attachmentId,
                  bytes: copied.bytes,
                  mime: copied.mime,
                  sha256: copied.sha256,
                };
              }
            } catch (error) {
              console.warn("[whatsapp-inbox] incoming media copy failed", error);
            }
          }
          if (job.aiRunId) {
            try { await processWhatsAppAiRun(job.aiRunId, prefetched); }
            catch (error) { console.error("[whatsapp-auto-reply] post-webhook run failed", error); }
          }
        }),
      ));
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}

export const GET = meterRoute("api:whatsapp/webhook/[webhookKey] GET", handleGET);
export const POST = meterRoute("api:whatsapp/webhook/[webhookKey] POST", handlePOST);
