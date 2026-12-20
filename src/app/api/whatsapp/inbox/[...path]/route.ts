import {
  dedupeParties,
  filterPartiesForDocumentEditor,
} from "@/lib/party-utils";
import { parsePkMobile } from "@/lib/phone-pk";
import { after } from "next/server";
import {
  access,
  accessSendOnly,
  sb,
  check,
  createInboxRealtimeToken,
  conversation,
  start,
  templates,
  send,
  attachment,
  prepareMedia,
  finishUpload,
  listInboxConversations,
  loadInboxThread,
  BUCKET,
} from "@/lib/whatsapp/inbox/server";
import { allowedMimes, mediaLimit } from "@/lib/whatsapp/inbox/types";
import { apologyFamilyOf, isApologyTemplateName } from "@/lib/whatsapp/inbox/apology-templates";
import {
  isPinnedDynamicAttachment,
  resolveDynamicInboxAttachmentPdf,
} from "@/lib/whatsapp/inbox/dynamic-attachment";
import { contentDispositionHeaderValue } from "@/lib/sanitize-file-name";
import { isWhatsAppInboxLiveUpdatesEnabled } from "@/lib/whatsapp/inbox/live-updates";
import { proxyMediaRange } from "@/lib/whatsapp/inbox/media-stream";
import type { InboxAttachmentSnapshot } from "@/lib/whatsapp/inbox/client-cache";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { db } from "@/lib/db";
import { createHash } from "node:crypto";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { companyBankTemplateValues, flattenedCompanyBankDetails } from "@/lib/whatsapp/inbox/bank-details";
import { getOrGenerateHandoffBrief } from "@/lib/whatsapp/ai/handoff-assist";
import { summarizeInboxTemplatesForHandoff } from "@/lib/whatsapp/ai/handoff-assist-core";
import { readWhatsAppAiSettings } from "@/lib/whatsapp/ai/knowledge";
import {
  confirmWhatsAppCombinedPayment,
  confirmWhatsAppPaymentReceipt,
  dismissWhatsAppPaymentReceipt,
  findOpenReceivablesForContact,
  processInboundPaymentProof,
} from "@/lib/whatsapp/ai/payment-proof";
import {
  extractPaymentProofFromImage,
  parseCachedImageExtraction,
  serializeImageExtraction,
  type ExtractedPaymentProof,
} from "@/lib/whatsapp/ai/media-vision";
import { transcribeWhatsAppVoice } from "@/lib/whatsapp/ai/voice-transcribe";
import { cacheMeterHooks, meterCpu, meterRoute } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";
import { assertStorageAllowance } from "@/lib/storage-quota/server";
export const runtime = "nodejs";
export const maxDuration = 180;
const contactsCache = new Map<string, { expiresAt: number; rows: unknown[] }>();
// The summary is polled by every open ERP tab, so its two reads are shared for a few seconds. The unread count
// is short-lived because the client also gets read/new-message events; the AI flag changes only from settings.
const summaryUnreadCache = createTtlCache<number>(4_000, 500, Date.now, cacheMeterHooks("inbox-summary-unread"));
const summaryAiCache = createTtlCache<boolean>(10_000, 500, Date.now, cacheMeterHooks("inbox-summary-ai"));
// Throttle stale-AI auto-resume checks so search keystrokes never pay an extra write RPC round-trip.
const AUTO_RESUME_CHECK_INTERVAL_MS = 30_000;
const autoResumeLastCheck = new Map<string, number>();
const MEDIA_AI_DAILY_CAP = 200;
/** Shared (database-backed) cap on manual STT/vision calls per tenant per UTC day. */
async function enforceMediaAiDailyCap(tenant: string) {
  const { data, error } = await sb().rpc("take_whatsapp_media_ai_slot", { p_tenant: tenant, p_limit: MEDIA_AI_DAILY_CAP });
  if (error) throw new Error("Could not check the daily extraction limit. Please retry.");
  if (data !== true) throw new Error("Daily limit for manual voice/receipt extraction reached.");
}
/** Drops cached brief for an active handoff run without wiping preserved briefs on resumed chats. */
function invalidateActiveHandoffBrief(
  tenantId: string,
  conv: { id: string; needsHuman?: boolean; handoffRunId?: string | null },
) {
  if (!conv.needsHuman) return Promise.resolve({ data: null, error: null });
  let query = sb()
    .from("WhatsAppHandoffBrief")
    .delete()
    .eq("tenantId", tenantId)
    .eq("conversationId", conv.id);
  query = conv.handoffRunId
    ? query.eq("handoffRunId", conv.handoffRunId)
    : query.is("handoffRunId", null);
  return query;
}

/** True for a send of one of the shared Amekit Sales and Collect apology templates, the only send a send-only company may make. */
async function isPlatformApologyMessage(request: Request): Promise<boolean> {
  const body = (await request.clone().json().catch(() => null)) as
    | { payload?: { type?: unknown; template?: { name?: unknown } } }
    | null;
  const name = body?.payload?.template?.name;
  return body?.payload?.type === "template" && typeof name === "string" && apologyFamilyOf(name) === "platform";
}

async function handleRequest(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const started = performance.now();
    const path = (await params).path;
    const url = new URL(request.url);
    const write = request.method === "POST";
    // Live updates are paused: never mint a realtime token (also covers stale tabs still running old JS).
    if (path[0] === "realtime" && !isWhatsAppInboxLiveUpdatesEnabled())
      return Response.json({ code: "realtime_paused", error: "Live updates are paused." }, { status: 503 });
    if (
      write &&
      request.headers.get("origin") &&
      request.headers.get("origin") !== url.origin
    )
      return Response.json({ error: "Forbidden" }, { status: 403 });
    const assignmentOnly = write && path[0] === "conversations" && path[2] === "assign";
    const receiptDismissOnly =
      write && path[0] === "conversations" && path[2] === "payment-receipts" && path[4] === "dismiss";
    const voiceTranscribeOnly =
      write &&
      path[0] === "conversations" &&
      path[2] === "messages" &&
      (path[4] === "transcribe" || path[4] === "extract-payment");
    // A company on the shared Amekit Sales and Collect number gets a read-only view of what it sent: the list, one thread, its
    // attachments and the unread summary. Everything else still needs a company-owned account (`access`).
    // The one send a send-only company may make: a platform apology template.
    const sendOnlyApology = write && path[0] === "messages" && (await isPlatformApologyMessage(request));
    const sendOnlyRead = write
      ? path[0] === "read" || sendOnlyApology // "read" only moves the user's own read marker
      : path[0] === "summary" ||
        path[0] === "templates" ||
        (path[0] === "conversations" && (!path[1] || !path[2] || path[2] === "contact")) ||
        (path[0] === "media" && Boolean(path[1]) && !path[2]);
    const sendOnlyCtx = sendOnlyRead ? await accessSendOnly(sendOnlyApology) : null;
    const ctx = sendOnlyCtx ?? await access(
      write &&
        path[0] !== "read" &&
        !assignmentOnly &&
        !receiptDismissOnly &&
        !voiceTranscribeOnly &&
        !(path[0] === "media" && path[2] === "retry"),
      // Every write except marking read, and the realtime token, act on the connection's phone number or
      // token, so they skip the 30 s connection cache. Plain reads may use it.
      (write && path[0] !== "read" && !receiptDismissOnly && !voiceTranscribeOnly) || path[0] === "realtime",
    );
    if (path[0] === "realtime") {
      const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !key) throw new Error("Supabase Realtime is not configured.");
      const tenantTopic = Buffer.from(ctx.tenant).toString("hex");
      const phoneTopic = Buffer.from(ctx.row.phoneNumberId).toString("hex");
      return Response.json({
        url,
        key,
        token: createInboxRealtimeToken(ctx),
        expiresAt: Date.now() + 5 * 60_000,
        topics: {
          messages: `wa-inbox:${tenantTopic}:${phoneTopic}:messages`,
          user: `wa-inbox:${tenantTopic}:${phoneTopic}:user:${ctx.user.id}`,
        },
      });
    }
    if (path[0] === "summary") {
      const unreadKey = `${ctx.tenant}|${ctx.row.phoneNumberId}|${ctx.user.id}`;
      const [unread, aiAutomationEnabled] = await Promise.all([
        summaryUnreadCache.get(unreadKey, async () =>
          check(
            await sb().rpc("unread_whatsapp_inbox", {
              p_tenant: ctx.tenant,
              p_phone: ctx.row.phoneNumberId,
              p_user: ctx.user.id,
            }),
          ) as number,
        ),
        summaryAiCache.get(ctx.tenant, async () =>
          Boolean(check(await sb().from("CompanyWhatsAppAiSettings").select("autoReplyEnabled").eq("tenantId", ctx.tenant).maybeSingle())?.autoReplyEnabled),
        ),
      ]);
      return Response.json({
        unread,
        available: true,
        sendOnly: Boolean(sendOnlyCtx),
        verified: ctx.verified,
        ready: ctx.account.status === "ready",
        canSend: ctx.canSend,
        canAssign: ctx.canAssign,
        canConfirmPayment: ctx.canConfirmPayment,
        aiAutomationEnabled,
      });
    }
    if (path[0] === "unreachable" && !write) {
      // WhatsApp ids (digits) of numbers Meta reported as not on WhatsApp, for the New conversation warning.
      const rows = check(
        await sb()
          .from("WhatsAppConversation")
          .select("recipient")
          .eq("tenantId", ctx.tenant)
          .eq("phoneNumberId", ctx.row.phoneNumberId)
          .not("notOnWhatsAppAt", "is", null)
          .limit(2000),
      ) as { recipient: string }[] | null;
      return Response.json((rows ?? []).map((row) => row.recipient));
    }
    if (path[0] === "assignees") {
      const members = await db.appUser.findMany({ where: { tenantId: ctx.tenant, active: true }, select: "id,name,role", orderBy: { name: "asc" }, take: 100 });
      return Response.json(members);
    }
    if (path[0] === "contacts") {
      const cacheKey = `${ctx.tenant}:${ctx.user.role === "superadmin" ? "superadmin" : "company"}`;
      const cached = contactsCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) return Response.json(cached.rows);
      const parties = check(
        await sb()
          .from("Party")
          .select("id,name,phone,kind,ntn,cnic,registrationType")
          .eq("tenantId", ctx.tenant)
          .not("phone", "is", null)
          .limit(1000),
      );
      const rows = dedupeParties(
          filterPartiesForDocumentEditor(
            parties ?? [],
            ctx.user.role === "superadmin",
          ),
        );
      contactsCache.set(cacheKey, { rows, expiresAt: Date.now() + 5 * 60_000 });
      while (contactsCache.size > 100) contactsCache.delete(contactsCache.keys().next().value!);
      return Response.json(rows);
    }
    if (path[0] === "conversations" && !path[1] && write) {
      const b = await request.json();
      return Response.json(await start(ctx, b.phone, b.partyId));
    }
    if (path[0] === "conversations" && path[1] && path[2] === "audit") {
      const c = await conversation(ctx, path[1]);
      const [runs, events] = await Promise.all([
        check(await sb().from("WhatsAppAiRun").select("id,status,decision,sourceRefs,timingsMs,error,createdAt,updatedAt,inboundWaMessageId").eq("tenantId", ctx.tenant).eq("conversationId", c.id).order("createdAt", { ascending: false }).limit(20)),
        check(await sb().from("WhatsAppConversationEvent").select("id,eventType,details,actorUserId,createdAt").eq("tenantId", ctx.tenant).eq("conversationId", c.id).order("createdAt", { ascending: false }).limit(50)),
      ]);
      const handoffIds = (runs ?? []).filter((run: { status?: string }) => run.status === "handed_off").map((run: { id: string }) => run.id);
      const notifications = handoffIds.length ? check(await sb().from("WhatsAppHandoffNotification").select("handoffRunId,channel,recipient,status,error,providerMessageId,createdAt,updatedAt").eq("tenantId", ctx.tenant).in("handoffRunId", handoffIds)) : [];
      return Response.json({ runs: runs ?? [], events: events ?? [], notifications: notifications ?? [] });
    }
    if (path[0] === "conversations" && path[1] && ["claim", "assign", "pause", "resume"].includes(path[2] ?? "") && write) {
      const c = await conversation(ctx, path[1]);
      const actor = ctx.user.id;
      const body = await request.json().catch(() => ({})) as { assigneeId?: string | null };
      let changed: unknown;
      if (path[2] === "claim") changed = check(await sb().rpc("claim_whatsapp_conversation", { p_tenant: ctx.tenant, p_phone: ctx.row.phoneNumberId, p_conversation: c.id, p_actor: actor }));
      else if (path[2] === "assign") {
        const { permissions } = await requireSessionPermissions();
        if (!hasPermission("whatsapp.inbox.assign" as PermissionKey, permissions)) throw new Error("Forbidden");
        changed = check(await sb().rpc("assign_whatsapp_conversation", { p_tenant: ctx.tenant, p_phone: ctx.row.phoneNumberId, p_conversation: c.id, p_assignee: typeof body.assigneeId === "string" ? body.assigneeId : null, p_actor: actor }));
      } else if (path[2] === "pause") changed = check(await sb().rpc("pause_whatsapp_ai", { p_tenant: ctx.tenant, p_phone: ctx.row.phoneNumberId, p_conversation: c.id, p_actor: actor, p_reason: "AI paused by a team member.", p_event: "pause" }));
      else changed = check(await sb().rpc("resume_whatsapp_ai", { p_tenant: ctx.tenant, p_phone: ctx.row.phoneNumberId, p_conversation: c.id, p_actor: actor }));
      if (!changed) throw new Error("Conversation changed. Refresh and try again.");
      return Response.json(await conversation(ctx, c.id));
    }
    if (path[0] === "conversations" && path[1] && path[2] === "contact") {
      const c = await conversation(ctx, path[1]);
      if (c.partyId) return Response.json(check(await sb().from("Party")
        .select("id,name,phone,email,address,kind").eq("tenantId", ctx.tenant).eq("id", c.partyId).maybeSingle()));
      const parties = check(await sb().from("Party")
        .select("id,name,phone,email,address,kind").eq("tenantId", ctx.tenant).not("phone", "is", null).limit(1000)) ?? [];
      const matches = parties.filter((p) => {
        const parsed = parsePkMobile(p.phone);
        return parsed.ok && !parsed.blank && parsed.e164.replace("+", "") === c.recipient;
      });
      return Response.json(matches.length === 1 ? matches[0] : null);
    }
    if (path[0] === "conversations" && path[1] && path[2] === "handoff-assist" && !write) {
      const c = await conversation(ctx, path[1]);
      const settings = await readWhatsAppAiSettings(ctx.tenant);
      const suggestionsEnabled = settings.behavior?.handoffSuggestionsEnabled !== false;
      const forceRefresh = url.searchParams.get("refresh") === "1";
      if (!suggestionsEnabled && !forceRefresh) {
        return Response.json({ disabled: true, brief: null });
      }
      const brief = await getOrGenerateHandoffBrief({
        tenantId: ctx.tenant,
        phoneNumberId: ctx.row.phoneNumberId,
        conversationId: c.id,
        forceRefresh,
        loadAvailableTemplates: async () =>
          // Apology templates are for mistakes a person chooses to correct, never AI handoff suggestions.
          summarizeInboxTemplatesForHandoff(
            (await templates(ctx).catch(() => [])).filter((item) => !isApologyTemplateName(item.name)),
          ),
      });
      return Response.json({ disabled: false, brief });
    }
    if (path[0] === "conversations" && path[1] && path[2] === "open-receivables" && !write) {
      const c = await conversation(ctx, path[1]);
      const receivables = await findOpenReceivablesForContact(ctx.tenant, c.recipient, c.partyId);
      return Response.json({ receivables, canConfirmPayment: ctx.canConfirmPayment });
    }
    if (path[0] === "conversations" && path[1] && path[2] === "payment-receipts" && path[3] && path[4] === "confirm" && write) {
      if (!ctx.canConfirmPayment) throw new Error("Forbidden");
      const c = await conversation(ctx, path[1]);
      const body = (await request.json().catch(() => ({}))) as {
        receivableId?: string;
        amount?: number;
        method?: string;
        customReplyText?: string;
        language?: string;
        sendReply?: boolean;
        resumeAi?: boolean;
        allocations?: Array<{ receivableId?: string; amount?: number }>;
      };
      const language = body.language === "en" || body.language === "ur" || body.language === "ur-ar" ? body.language : undefined;
      if (Array.isArray(body.allocations)) {
        // Combined payment: one receipt paying several invoices (one payment and one thank-you per invoice).
        const allocations = body.allocations.map((a) => ({
          receivableId: typeof a?.receivableId === "string" ? a.receivableId.trim() : "",
          amount: Number(a?.amount),
        }));
        if (!allocations.length || allocations.length > 50) throw new Error("Choose between 1 and 50 invoices.");
        const combined = await confirmWhatsAppCombinedPayment({
          tenantId: ctx.tenant,
          conversationId: c.id,
          receiptId: path[3],
          allocations,
          method: typeof body.method === "string" ? body.method : undefined,
          language,
          sendReply: body.sendReply !== false,
          actorUserId: ctx.user.id,
          actorName: ctx.user.name || ctx.user.email || "Staff",
        });
        if (!combined.ok) throw new Error(combined.error);
        if (body.resumeAi === true) {
          await sb()
            .rpc("resume_whatsapp_ai", {
              p_tenant: ctx.tenant,
              p_phone: ctx.row.phoneNumberId,
              p_conversation: c.id,
              p_actor: ctx.user.id,
            })
            .then(() => undefined, () => undefined);
        }
        return Response.json(combined);
      }
      const receivableId = typeof body.receivableId === "string" ? body.receivableId.trim() : "";
      const amount = Number(body.amount);
      if (!receivableId || !Number.isFinite(amount) || amount <= 0) {
        throw new Error("Choose an invoice and enter a valid payment amount.");
      }
      const result = await confirmWhatsAppPaymentReceipt({
        tenantId: ctx.tenant,
        conversationId: c.id,
        receiptId: path[3],
        receivableId,
        amount,
        method: typeof body.method === "string" ? body.method : undefined,
        customReplyText: typeof body.customReplyText === "string" ? body.customReplyText : undefined,
        language,
        sendReply: body.sendReply !== false,
        actorUserId: ctx.user.id,
        actorName: ctx.user.name || ctx.user.email || "Staff",
      });
      if (!result.ok) throw new Error(result.error);
      if (body.resumeAi === true) {
        await sb()
          .rpc("resume_whatsapp_ai", {
            p_tenant: ctx.tenant,
            p_phone: ctx.row.phoneNumberId,
            p_conversation: c.id,
            p_actor: ctx.user.id,
          })
          .then(() => undefined, () => undefined);
      }
      return Response.json(result);
    }
    if (path[0] === "conversations" && path[1] && path[2] === "payment-receipts" && path[3] && path[4] === "dismiss" && write) {
      if (!ctx.canSend && !ctx.canConfirmPayment) throw new Error("Forbidden");
      const c = await conversation(ctx, path[1]);
      const result = await dismissWhatsAppPaymentReceipt({
        tenantId: ctx.tenant,
        conversationId: c.id,
        receiptId: path[3],
        actorUserId: ctx.user.id,
      });
      if (!result.ok) throw new Error(result.error || "Could not dismiss payment receipt.");
      return Response.json({ ok: true });
    }
    if (path[0] === "conversations" && path[1] && path[2] === "messages" && path[3] && path[4] === "transcribe" && write) {
      if (!ctx.canSend) throw new Error("Forbidden");
      await enforceMediaAiDailyCap(ctx.tenant);
      const c = await conversation(ctx, path[1]);
      const reqBody = (await request.json().catch(() => ({}))) as { force?: boolean };
      const force = reqBody.force === true;
      const msg = check(
        await sb()
          .from("WhatsAppInboxMessage")
          .select("id,payload")
          .eq("tenantId", ctx.tenant)
          .eq("phoneNumberId", ctx.row.phoneNumberId)
          .eq("conversationId", c.id)
          .eq("id", path[3])
          .maybeSingle(),
      ) as { id: string; payload: Record<string, unknown> } | null;
      if (!msg) throw new Error("Message not found.");
      const payload = msg.payload && typeof msg.payload === "object" ? msg.payload : {};
      const existingTranscript = typeof payload.transcript === "string" ? payload.transcript.trim() : "";
      if (existingTranscript && !force) {
        return Response.json({
          ok: true,
          transcript: existingTranscript,
          transcriptLanguage: typeof payload.transcriptLanguage === "string" ? payload.transcriptLanguage : null,
          preferredReplyLanguage:
            payload.preferredReplyLanguage === "ur" || payload.preferredReplyLanguage === "ur-ar"
              ? payload.preferredReplyLanguage
              : "en",
          cached: true,
        });
      }
      const msgType = typeof payload.type === "string" ? payload.type : "";
      const attachmentId = typeof payload.attachmentId === "string" ? payload.attachmentId : "";
      if ((msgType !== "audio" && msgType !== "voice") || !attachmentId) {
        throw new Error("Only audio/voice messages can be transcribed.");
      }
      await attachment(ctx, attachmentId);
      const readyAttachment = await prepareMedia(ctx, attachmentId);
      if (readyAttachment.state !== "ready") {
        throw new Error("Voice attachment is unavailable right now. Please retry.");
      }
      const downloaded = await sb().storage.from(BUCKET).download(readyAttachment.storagePath);
      if (downloaded.error || !downloaded.data) {
        throw new Error("Could not load voice audio from storage.");
      }
      const bytes = Buffer.from(await downloaded.data.arrayBuffer());
      const sha256 = createHash("sha256").update(bytes).digest("hex");

      // Check SHA-256 extraction cache first ($0 duplicate transcription) unless force re-transcribing
      const cachedRow = force
        ? { data: null }
        : await sb()
            .from("WhatsAppInboxAttachment")
            .select("extraction")
            .eq("tenantId", ctx.tenant)
            .eq("contentSha256", sha256)
            .eq("extractionStatus", "done")
            .not("extraction", "is", null)
            .limit(1)
            .maybeSingle();
      const cachedExtraction =
        cachedRow.data && typeof (cachedRow.data as { extraction?: unknown }).extraction === "object"
          ? ((cachedRow.data as { extraction: Record<string, unknown> }).extraction)
          : null;

      let transcript = "";
      let rawTranscript: string | undefined;
      let detectedLanguage: string | null = null;
      let preferredReplyLanguage: "en" | "ur" | "ur-ar" = "en";
      let provider = "cache";
      let model = "";

      if (cachedExtraction?.kind === "voice_transcript" && typeof cachedExtraction.transcript === "string" && cachedExtraction.transcript.trim()) {
        transcript = cachedExtraction.transcript.trim();
        rawTranscript = typeof cachedExtraction.rawTranscript === "string" ? cachedExtraction.rawTranscript : undefined;
        detectedLanguage = typeof cachedExtraction.detectedLanguage === "string" ? cachedExtraction.detectedLanguage : null;
        preferredReplyLanguage =
          cachedExtraction.preferredReplyLanguage === "ur" || cachedExtraction.preferredReplyLanguage === "ur-ar"
            ? cachedExtraction.preferredReplyLanguage
            : "en";
      } else {
        const result = await transcribeWhatsAppVoice({
          tenantId: ctx.tenant,
          bytes,
          mime: readyAttachment.mime || "audio/ogg",
        });
        if (!result.ok) {
          await sb()
            .from("WhatsAppInboxAttachment")
            .update({ contentSha256: sha256, extractionStatus: "failed" })
            .eq("tenantId", ctx.tenant)
            .eq("id", attachmentId);
          throw new Error(
            result.reason === "no_provider"
              ? "No voice transcription AI provider is configured."
              : result.reason === "empty_transcript"
                ? "No speech was detected in this voice note."
                : result.reason === "too_small"
                  ? "Voice note is too short to transcribe."
                  : result.reason === "too_large"
                    ? "Voice note exceeds the 5 MB transcription limit."
                    : result.error || "Voice transcription failed.",
          );
        }
        transcript = result.transcript;
        rawTranscript = result.rawTranscript;
        detectedLanguage = result.detectedLanguage;
        preferredReplyLanguage = result.preferredReplyLanguage;
        provider = result.provider;
        model = result.model;
      }

      const nextPayload = {
        ...payload,
        transcript,
        transcriptLanguage: detectedLanguage,
        preferredReplyLanguage,
      };
      await Promise.all([
        sb()
          .from("WhatsAppInboxMessage")
          .update({ payload: nextPayload })
          .eq("tenantId", ctx.tenant)
          .eq("id", msg.id),
        sb()
          .from("WhatsAppInboxAttachment")
          .update({
            contentSha256: sha256,
            extractionStatus: "done",
            extraction: {
              kind: "voice_transcript",
              transcript,
              ...(rawTranscript ? { rawTranscript } : {}),
              detectedLanguage,
              preferredReplyLanguage,
              provider,
              model,
            },
          })
          .eq("tenantId", ctx.tenant)
          .eq("id", attachmentId),
        // Invalidate cached active handoff brief so Co-Pilot immediately reflects the newly transcribed voice note
        invalidateActiveHandoffBrief(ctx.tenant, c),
      ]);

      return Response.json({
        ok: true,
        transcript,
        transcriptLanguage: detectedLanguage,
        preferredReplyLanguage,
        provider,
        model,
        cached: provider === "cache",
      });
    }
    if (path[0] === "conversations" && path[1] && path[2] === "messages" && path[3] && path[4] === "extract-payment" && write) {
      if (!ctx.canSend || !ctx.canConfirmPayment) throw new Error("Forbidden");
      await enforceMediaAiDailyCap(ctx.tenant);
      const c = await conversation(ctx, path[1]);
      const reqBody = (await request.json().catch(() => ({}))) as { force?: boolean };
      const force = reqBody.force === true;
      const msg = check(
        await sb()
          .from("WhatsAppInboxMessage")
          .select("id,direction,payload")
          .eq("tenantId", ctx.tenant)
          .eq("phoneNumberId", ctx.row.phoneNumberId)
          .eq("conversationId", c.id)
          .eq("id", path[3])
          .maybeSingle(),
      ) as { id: string; direction: string; payload: Record<string, unknown> } | null;
      if (!msg) throw new Error("Message not found.");
      const payload = msg.payload && typeof msg.payload === "object" ? msg.payload : {};
      const msgType = typeof payload.type === "string" ? payload.type : "";
      const attachmentId = typeof payload.attachmentId === "string" ? payload.attachmentId : "";
      if (msgType !== "image" || !attachmentId) {
        throw new Error("Only image attachments can be scanned for payment receipts.");
      }
      await attachment(ctx, attachmentId);
      const readyAttachment = await prepareMedia(ctx, attachmentId);
      if (readyAttachment.state !== "ready") {
        throw new Error("Image attachment is unavailable right now. Please retry.");
      }
      const downloaded = await sb().storage.from(BUCKET).download(readyAttachment.storagePath);
      if (downloaded.error || !downloaded.data) {
        throw new Error("Could not load image from storage.");
      }
      const bytes = Buffer.from(await downloaded.data.arrayBuffer());
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const caption = typeof payload.caption === "string" ? payload.caption : "";

      const cachedRow = force
        ? { data: null }
        : await sb()
            .from("WhatsAppInboxAttachment")
            .select("extraction")
            .eq("tenantId", ctx.tenant)
            .eq("contentSha256", sha256)
            .eq("extractionStatus", "done")
            .not("extraction", "is", null)
            .limit(1)
            .maybeSingle();
      const cachedExtraction =
        cachedRow.data && typeof (cachedRow.data as { extraction?: unknown }).extraction === "object"
          ? ((cachedRow.data as { extraction: Record<string, unknown> }).extraction)
          : null;

      let extractionData: ExtractedPaymentProof | null = null;
      let provider = "cache";
      let model = "";

      const cachedImage = parseCachedImageExtraction(cachedExtraction);
      if (cachedImage) {
        extractionData = cachedImage;
      } else {
        const vision = await extractPaymentProofFromImage({
          tenantId: ctx.tenant,
          bytes,
          mime: readyAttachment.mime || "image/jpeg",
          caption,
        });
        if (!vision.ok) {
          await sb()
            .from("WhatsAppInboxAttachment")
            .update({ contentSha256: sha256, extractionStatus: "failed" })
            .eq("tenantId", ctx.tenant)
            .eq("id", attachmentId);
          throw new Error(
            vision.reason === "no_provider"
              ? "No vision AI provider is configured."
              : vision.reason === "too_small"
                ? "Image is too small to extract payment details."
                : vision.reason === "too_large"
                  ? "Image exceeds the 5 MB extraction limit."
                  : vision.reason === "unsupported_mime"
                    ? "Unsupported image format for receipt extraction."
                    : vision.error || "Image extraction failed.",
          );
        }
        extractionData = vision.data;
        provider = vision.provider;
        model = vision.model;
        await sb()
          .from("WhatsAppInboxAttachment")
          .update({
            contentSha256: sha256,
            extractionStatus: "done",
            extraction: serializeImageExtraction(extractionData, provider, model),
          })
          .eq("tenantId", ctx.tenant)
          .eq("id", attachmentId);
      }

      if (extractionData.kind !== "payment_receipt") {
        await sb()
          .from("WhatsAppInboxMessage")
          .update({ payload: { ...payload, imageSummary: extractionData.summary } })
          .eq("tenantId", ctx.tenant)
          .eq("id", msg.id);
        return Response.json({
          ok: true,
          isPaymentReceipt: false,
          summary: extractionData.summary,
          provider,
          model,
        });
      }

      // Manual extraction ALWAYS uses assist_confirm so staff review & click Confirm before recording a payment.
      const outcome = await processInboundPaymentProof({
        tenantId: ctx.tenant,
        conversationId: c.id,
        phoneNumberId: ctx.row.phoneNumberId,
        recipient: c.recipient,
        partyId: c.partyId ?? null,
        profileName: c.profileName ?? "",
        lastInboundAt: c.lastInboundAt ?? null,
        messageId: msg.id,
        attachmentId,
        contentSha256: sha256,
        caption,
        extraction: extractionData,
        language: "en",
        mode: "assist_confirm",
        confidenceThreshold: 0.9,
      });

      await invalidateActiveHandoffBrief(ctx.tenant, c);

      return Response.json({
        ok: true,
        isPaymentReceipt: true,
        outcome,
        paymentProof: outcome.paymentProof,
        openReceivables: outcome.openReceivables,
        provider,
        model,
      });
    }
    if (path[0] === "conversations" && !write) {
      // Turn the AI back on for conversations whose needs-human clock has run out.
      // Skip during active search queries, throttle per tenant+phone, and run via after() so reads never block on it.
      const isSearchRequest = !path[1] && Boolean((url.searchParams.get("q") ?? "").trim());
      if (!isSearchRequest && !sendOnlyCtx) {
        const resumeKey = `${ctx.tenant}|${ctx.row.phoneNumberId}`;
        const now = Date.now();
        if (now - (autoResumeLastCheck.get(resumeKey) ?? 0) >= AUTO_RESUME_CHECK_INTERVAL_MS) {
          autoResumeLastCheck.set(resumeKey, now);
          while (autoResumeLastCheck.size > 500) autoResumeLastCheck.delete(autoResumeLastCheck.keys().next().value!);
          const tenantId = ctx.tenant;
          const phoneNumberId = ctx.row.phoneNumberId;
          after(() => meterCpu("after:inbox-auto-resume", async () => {
            try { check(await sb().rpc("auto_resume_stale_whatsapp_ai", { p_tenant: tenantId, p_phone: phoneNumberId, p_conversation: null })); }
            catch (error) { console.warn("[whatsapp-inbox] auto-resume check failed", error); }
          }));
        }
      }
    }
    if (path[0] === "conversations" && path[1]) {
      const before = Number(url.searchParams.get("before"));
      const data = await loadInboxThread(ctx, path[1], Number.isFinite(before) ? before : 0);
      const pending = Object.values(data.attachments ?? {}).filter((item: InboxAttachmentSnapshot) => item.state !== "ready").map((item: InboxAttachmentSnapshot) => item.id);
      if (ctx.account.status === "ready" && pending.length) {
        after(() => meterCpu("after:inbox-media-prepare", async () => {
          for (let i = 0; i < pending.length; i += 4) {
            await Promise.all(pending.slice(i, i + 4).map((id) => prepareMedia(ctx, id).catch(() => null)));
          }
        }));
      }
      return Response.json(data);
    }
    if (path[0] === "conversations") {
      const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
      const q = (url.searchParams.get("q") ?? "").trim();
      const needsHuman = url.searchParams.get("needsHuman") === "1";
      const rawAssigned = url.searchParams.get("assigned") ?? "";
      const assigned: "" | "mine" | "unassigned" | "notOnWhatsApp" =
        rawAssigned === "mine" || rawAssigned === "unassigned" || rawAssigned === "notOnWhatsApp" ? rawAssigned : "";
      const lastMessageAt = url.searchParams.get("cursorAt");
      const cursorId = url.searchParams.get("cursorId");
      const result = await listInboxConversations(ctx, {
        query: q,
        unread: url.searchParams.get("unread") === "1",
        needsHuman,
        assigned,
        offset,
        cursor: !q && lastMessageAt && cursorId ? { lastMessageAt, id: cursorId } : null,
      }) as { conversations: import("@/lib/whatsapp/inbox/types").Conversation[]; hasMore: boolean; unread: number; nextCursor: { lastMessageAt: string; id: string } | null };
      console.info(`[inbox] list ${Math.round(performance.now() - started)}ms rows=${result.conversations.length} q=${q ? "1" : "0"}`);
      return Response.json({
        ...result,
        sendOnly: Boolean(sendOnlyCtx),
        verified: ctx.verified,
        ready: ctx.account.status === "ready",
        canSend: ctx.canSend,
        canAssign: ctx.canAssign,
        canConfirmPayment: ctx.canConfirmPayment,
        currentUserId: ctx.user.id,
      });
    }
    if (path[0] === "read" && write) {
      const b = await request.json();
      check(
        await sb().rpc("read_whatsapp_inbox", {
          p_tenant: ctx.tenant,
          p_conversation: b.conversationId,
          p_user: ctx.user.id,
          p_seq: Math.max(0, Number(b.seq) || 0),
        }),
      );
      // The next summary read must see the new unread count, not the cached one.
      summaryUnreadCache.invalidate(`${ctx.tenant}|`);
      return Response.json({ ok: true });
    }
    if (path[0] === "templates") {
      const [approvedTemplates, bankDetails, company] = await Promise.all([
        templates(ctx),
        ctx.canSend ? loadCompanyBankDetails(ctx.tenant) : Promise.resolve(""),
        resolveCompanyForTenant(ctx.tenant),
      ]);
      return Response.json({
        templates: approvedTemplates,
        variableDefaults: {
          bank_details: flattenedCompanyBankDetails(bankDetails),
          ...companyBankTemplateValues(bankDetails),
          // Sender name for the apology templates' company slot.
          ...(company?.name?.trim() ? { company_name: company.name.trim() } : {}),
        },
      });
    }
    if (path[0] === "messages" && write)
      return Response.json(await send(ctx, await request.json()));
    if (path[0] === "media" && write && !path[1]) {
      const b = await request.json();
      if (
        !allowedMimes.has(b.mime) ||
        !Number.isFinite(b.size) ||
        b.size <= 0 ||
        b.size > mediaLimit(b.mime)
      )
        throw new Error("Unsupported file type or size.");
      const allowance = await assertStorageAllowance(ctx.tenant, b.size);
      if (!allowance.ok) {
        return Response.json({ error: allowance.message }, { status: 403 });
      }
      const id = crypto.randomUUID();
      const storagePath = `${ctx.tenant}/${ctx.row.phoneNumberId}/${id}`;
      const a = check(
        await sb()
          .from("WhatsAppInboxAttachment")
          .insert({
            id,
            tenantId: ctx.tenant,
            phoneNumberId: ctx.row.phoneNumberId,
            storagePath,
            mime: b.mime,
            filename: String(b.filename)
              .replace(/[\r\n/\\]/g, "_")
              .slice(0, 180),
            size: b.size,
          })
          .select("id")
          .single(),
      );
      const signed = check(
        await sb().storage.from(BUCKET).createSignedUploadUrl(storagePath),
      );
      return Response.json({ ...a, url: signed!.signedUrl });
    }
    if (path[0] === "media" && path[1] && path[2] === "retry" && write) {
      await attachment(ctx, path[1]);
      check(
        await sb()
          .from("WhatsAppInboxAttachment")
          .update({ attempts: 0 })
          .eq("id", path[1])
          .eq("tenantId", ctx.tenant),
      );
      return Response.json({ ok: true });
    }
    if (path[0] === "media" && path[1] && write)
      return Response.json(await finishUpload(ctx, path[1]));
    if (path[0] === "media" && path[1]) {
      const tAccess = performance.now();
      const a = await meterCpu("media:prepare", () => prepareMedia(ctx, path[1]));
      const tPrepare = performance.now();
      if (a.state !== "ready")
        return Response.json(
          { error: "Attachment unavailable. Please try again later." },
          { status: 409 },
        );
      const download = url.searchParams.has("download");
      const serveDynamicPdf = async () => {
        const dynamic = await meterCpu("media:dynamic-pdf", () =>
          resolveDynamicInboxAttachmentPdf({
            tenantId: ctx.tenant,
            filename: a.filename,
            sourceKind: a.sourceKind,
            sourceRef: a.sourceRef,
          }),
        );
        const tDynamic = performance.now();
        console.info(
          `[inbox] media dynamic kind=${a.sourceKind} total=${Math.round(tDynamic - started)}ms access=${Math.round(tAccess - started)}ms prepare=${Math.round(tPrepare - tAccess)}ms resolve=${Math.round(tDynamic - tPrepare)}ms bytes=${dynamic?.content.byteLength ?? 0}`,
        );
        if (!dynamic) {
          return Response.json(
            { error: "Document is no longer available." },
            { status: 404 },
          );
        }
        const pinned = isPinnedDynamicAttachment(a.sourceKind, a.sourceRef);
        return new Response(new Uint8Array(dynamic.content), {
          headers: {
            "Content-Type": dynamic.mime,
            "Content-Length": String(dynamic.content.byteLength),
            "Content-Disposition": contentDispositionHeaderValue(
              download ? "attachment" : "inline",
              dynamic.filename,
            ),
            "Cache-Control": pinned ? "private, max-age=3600" : "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
          },
        });
      };

      const storagePath = typeof a.storagePath === "string" ? a.storagePath.trim() : "";
      if (!storagePath && a.sourceKind) {
        return serveDynamicPdf();
      }

      const signedRes = await sb()
        .storage.from(BUCKET)
        .createSignedUrl(storagePath, 120, {
          download: download ? a.filename : undefined,
        });
      if (signedRes.error || !signedRes.data?.signedUrl) {
        if (a.sourceKind) {
          return serveDynamicPdf();
        }
        throw new Error(signedRes.error?.message || "Attachment unavailable.");
      }
      const signed = signedRes.data;
      // Stream audio/video (Range seeking) and inline PDF/text (same-origin iframe & fetch
      // preview without cross-origin storage redirects) directly through our origin.
      if (
        !download &&
        (/^(audio|video|text)\//.test(a.mime) || a.mime === "application/pdf")
      )
        return meterCpu("media:proxy", () => proxyMediaRange(request, signed.signedUrl, a.mime, fetch, a.filename));
      return new Response(null, {
        status: 302,
        headers: { Location: signed.signedUrl },
      });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Request failed";
    const realtimeUnavailable = (await params).path[0] === "realtime" && /not configured/i.test(message);
    return Response.json(
      {
        code: realtimeUnavailable ? "realtime_unconfigured" : undefined,
        error:
          message.startsWith("Meta") || message.length < 180
            ? message
            : "WhatsApp request failed.",
      },
      { status: realtimeUnavailable ? 503 : message === "Forbidden" ? 403 : 400 },
    );
  }
}
async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const started = performance.now();
  const response = await handleRequest(request, context);
  const timing = `inbox;dur=${(performance.now() - started).toFixed(1)}`;
  try {
    response.headers.set("Server-Timing", timing);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    headers.set("Server-Timing", timing);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}
// One CPU label per endpoint, so the meter shows which inbox read or write is expensive. Every segment
// comes from a fixed set, so arbitrary URLs cannot create new labels ("other" absorbs the rest).
const METERED_INBOX_SEGMENTS = new Set(["assignees", "contacts", "media", "messages", "read", "realtime", "summary", "templates"]);
const METERED_CONVERSATION_ACTIONS = new Set([
  "audit",
  "claim",
  "assign",
  "pause",
  "resume",
  "contact",
  "handoff-assist",
  "open-receivables",
  "payment-receipts",
  "messages",
]);
function inboxMeterLabel(path: string[], method: string) {
  const first = path[0] ?? "";
  if (first === "conversations") {
    const action = path[2] ?? "";
    const kind = !path[1] ? "list" : METERED_CONVERSATION_ACTIONS.has(action) ? action : "thread";
    return `api:whatsapp/inbox/conversations/${kind} ${method}`;
  }
  return `api:whatsapp/inbox/${METERED_INBOX_SEGMENTS.has(first) ? first : "other"} ${method}`;
}
const inboxLabel = (method: "GET" | "POST") => async (_request: Request, context: { params: Promise<{ path: string[] }> }) =>
  inboxMeterLabel((await context.params).path, method);
export const GET = meterRoute(inboxLabel("GET"), handle);
export const POST = meterRoute(inboxLabel("POST"), handle);
