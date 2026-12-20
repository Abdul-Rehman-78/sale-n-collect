import "server-only";
import { createHash, createPrivateKey, createSign, randomBytes } from "node:crypto";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requireTenantId } from "@/lib/tenant-scope";
import { traced } from "@/lib/db-trace";
import {
  resolveCompanyWhatsAppSendingAccountFromRow,
  loadCompanyWhatsAppConnection,
} from "@/lib/whatsapp/company-connection";
import { canEditCompanyWhatsApp } from "@/lib/whatsapp/company-connection-rules";
import {
  encryptLlmSecret,
  decryptLlmSecret,
} from "@/lib/security/llm-secrets-crypto";
import { parsePkMobile } from "@/lib/phone-pk";
import { isNotOnWhatsAppMessage } from "@/lib/whatsapp/delivery-failure";
import {
  WHATSAPP_GRAPH_API_BASE as GRAPH,
  readPlatformWhatsAppCredentials,
} from "@/lib/whatsapp/platform-account";
import { normalizeInboxTemplateParameter } from "./bank-details";
import { apologyFamilyOf } from "./apology-templates";
import { applyReactionToPayload } from "./reactions";
import { isHumanReviewRequest } from "@/lib/whatsapp/ai/core";
import { adjustCompanyFileStorageBytes } from "@/lib/storage-quota/server";
import {
  BUCKET,
  allowedMimes,
  mediaKind,
  mediaLimit,
  freeFormAllowed,
  freeFormConversionAllowed,
  renderFreeFormText,
  templateFreeFormConvertible,
  slots,
  templateUnsupported,
  isInboxReplyTemplate,
  type InboxTemplate,
  type InboxPayload,
} from "./types";
import type { InboxAttachmentSnapshot, InboxThreadSnapshot } from "@/lib/whatsapp/inbox/client-cache";
export { BUCKET };
export const sb = () => getSupabaseServiceRole();
const templateCache = new Map<string, { expiresAt: number; rows: InboxTemplate[] }>();
export function check<T>(result: {
  data: T;
  error: { message: string } | null;
}): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
// Every inbox request used to reload the connection and webhook rows (about six round trips with the
// permission reads). Plain reads reuse them for a short TTL. Sends always load fresh rows, and so does any
// caller that passes `fresh` (writes that act on the connection's phone number or token, and the realtime
// token), so a disconnect, a token rotation or a changed number cannot act through a stale row.
const INBOX_CONNECTION_CACHE_TTL_MS = 30_000;
const INBOX_CONNECTION_CACHE_MAX = 200;
type InboxConnectionRows = {
  row: Awaited<ReturnType<typeof loadCompanyWhatsAppConnection>>;
  webhook: Awaited<ReturnType<typeof loadInboxWebhook>>;
};
const inboxConnectionCache = new Map<string, { expiresAt: number; value: Promise<InboxConnectionRows> }>();

async function loadInboxWebhook(tenant: string) {
  return traced("whatsapp.inbox.webhook", () => sb()
    .from("CompanyWhatsAppWebhook")
    .select("appId,webhookKey,verifiedAt,lastEventAt,phoneNumberId,wabaId")
    .eq("tenantId", tenant)
    .maybeSingle()).then(check);
}

/** Drops cached connection rows. Tests use it so each case reads its own connection state. */
export function clearInboxConnectionCache(): void {
  inboxConnectionCache.clear();
}

async function loadInboxConnectionRows(tenant: string, fresh: boolean): Promise<InboxConnectionRows> {
  const cached = inboxConnectionCache.get(tenant);
  if (!fresh && cached && cached.expiresAt > Date.now()) return cached.value;
  const load = Promise.all([loadCompanyWhatsAppConnection(tenant), loadInboxWebhook(tenant)]).then(
    ([row, webhook]) => ({ row, webhook }),
  );
  if (fresh) return load;
  inboxConnectionCache.set(tenant, { expiresAt: Date.now() + INBOX_CONNECTION_CACHE_TTL_MS, value: load });
  load.catch(() => {
    if (inboxConnectionCache.get(tenant)?.value === load) inboxConnectionCache.delete(tenant);
  });
  while (inboxConnectionCache.size > INBOX_CONNECTION_CACHE_MAX) {
    inboxConnectionCache.delete(inboxConnectionCache.keys().next().value!);
  }
  return load;
}

export async function access(send = false, fresh = send) {
  const { user, permissions } = await requireSessionPermissions();
  if (
    !hasPermission(
      (send ? "whatsapp.inbox.send" : "whatsapp.inbox.view") as PermissionKey,
      permissions,
    ) ||
    !hasPermission("whatsapp.inbox.view" as PermissionKey, permissions)
  )
    throw new Error("Forbidden");
  const tenant = await requireTenantId();
  const { row, webhook } = await loadInboxConnectionRows(tenant, fresh);
  if (
    !row ||
    row.accountSource !== "own" ||
    !row.accessTokenEncrypted ||
    row.phoneNumberId === process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  )
    throw new Error("Company-owned WhatsApp is required.");
  const account = resolveCompanyWhatsAppSendingAccountFromRow(tenant, row);
  if (
    account.status === "ready" &&
    (account.source !== "own" || account.phoneNumberId !== row.phoneNumberId)
  )
    throw new Error("Company connection changed. Reload the inbox.");
  const verified = Boolean(
    webhook?.verifiedAt &&
    webhook.phoneNumberId === row.phoneNumberId &&
    webhook.wabaId === row.wabaId,
  );
  if (
    send &&
    (account.status !== "ready" || account.source !== "own" || !verified)
  )
    throw new Error(
      "Verify the company connection and receiving webhook before sending.",
    );
  return {
    user,
    tenant,
    row,
    account,
    webhook,
    verified,
    sendOnly: false,
    canSend: hasPermission("whatsapp.inbox.send" as PermissionKey, permissions),
    canAssign: hasPermission("whatsapp.inbox.assign" as PermissionKey, permissions),
    canConfirmPayment: hasPermission("collections.payment.confirm" as PermissionKey, permissions),
  };
}
export type Context = Awaited<ReturnType<typeof access>>;

/** True for the read-only context of a company that sends through the shared Amekit Sales and Collect number. */
export function isSendOnlyContext(ctx: Context): boolean {
  return (ctx.row.accountSource as string) !== "own";
}

/**
 * Inbox access for a company on the shared Amekit Sales and Collect (platform) number. Those companies cannot receive replies
 * there, so they see what they sent. With `send`, they may send the platform apology templates and nothing else.
 * Returns null when the company has its own connected account (use `access`). Never grants assign or payment
 * confirmation, and never carries a company token: the shared number's credentials are read on each Meta call.
 */
export async function accessSendOnly(send = false): Promise<Context | null> {
  const { user, permissions } = await requireSessionPermissions();
  if (!hasPermission("whatsapp.inbox.view" as PermissionKey, permissions)) throw new Error("Forbidden");
  const canSend = hasPermission("whatsapp.inbox.send" as PermissionKey, permissions);
  if (send && !canSend) throw new Error("Forbidden");
  const tenant = await requireTenantId();
  const platform = readPlatformWhatsAppCredentials();
  const platformPhone = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? "";
  const { row } = await loadInboxConnectionRows(tenant, false);
  if (row && row.accountSource === "own" && row.accessTokenEncrypted && row.phoneNumberId !== platformPhone) {
    return null;
  }
  if (!platform) throw new Error("Amekit Sales and Collect WhatsApp is not configured.");
  return {
    user,
    tenant,
    row: {
      tenantId: tenant,
      accountSource: "platform",
      phoneNumberId: platform.phoneNumberId,
      wabaId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() ?? "",
      credentialFingerprint: "platform",
    } as unknown as NonNullable<Context["row"]>,
    account: { status: "skipped", reason: "company_not_ready" },
    sendOnly: true,
    webhook: null,
    verified: false,
    canSend,
    canAssign: false,
    canConfirmPayment: false,
  };
}

/**
 * Rebuild a PEM whose line breaks were lost or altered by an env-var UI (literal `\n`,
 * newlines stripped, or replaced by spaces). OpenSSL rejects those with
 * `DECODER routines::unsupported`, which made production realtime fail on every attempt.
 */
function normalizePem(raw: string) {
  const text = raw.replace(/\\n/g, "\n").trim();
  const match = text.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!match) return text;
  const body = match[2].replace(/\s+/g, "");
  return `-----BEGIN ${match[1]}-----\n${body.match(/.{1,64}/g)?.join("\n") ?? ""}\n-----END ${match[1]}-----\n`;
}

/** Mint a short-lived, receive-only token for the isolated Realtime database role. */
export function createInboxRealtimeToken(ctx: Context, now = Date.now()) {
  const rawPem = process.env.SUPABASE_INBOX_REALTIME_ES256_PRIVATE_KEY;
  const privatePem = rawPem ? normalizePem(rawPem) : undefined;
  const kid = process.env.SUPABASE_INBOX_REALTIME_ES256_KID?.trim();
  if (!privatePem || !kid) throw new Error("WhatsApp inbox realtime signing is not configured.");
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("Supabase URL is not configured.");
  const key = createPrivateKey(privatePem);
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1")
    throw new Error("WhatsApp inbox realtime requires an ES256 P-256 signing key.");
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "ES256", typ: "JWT", kid });
  const issuedAt = Math.floor(now / 1000);
  const claims = encode({
    iss: `${url.replace(/\/$/, "")}/auth/v1`,
    sub: ctx.user.id,
    aud: "authenticated",
    role: "whatsapp_inbox_realtime",
    iat: issuedAt,
    exp: issuedAt + 300,
    inbox_tenant: ctx.tenant,
    inbox_phone: ctx.row.phoneNumberId,
    inbox_tenant_topic: Buffer.from(ctx.tenant).toString("hex"),
    inbox_phone_topic: Buffer.from(ctx.row.phoneNumberId).toString("hex"),
    inbox_can_view: true,
  });
  const content = `${header}.${claims}`;
  const signer = createSign("SHA256");
  signer.update(content);
  signer.end();
  const signature = signer.sign({ key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${content}.${signature}`;
}
export async function graph(ctx: Context, path: string, body?: unknown) {
  // A send-only company reaches Meta only through the shared Amekit Sales and Collect number, for its apology templates.
  const token = ctx.sendOnly
    ? readPlatformWhatsAppCredentials()?.accessToken
    : ctx.account.status === "ready" && ctx.account.source === "own"
      ? ctx.account.accessToken
      : undefined;
  if (!token) throw new Error("Company WhatsApp needs attention.");
  const res = await fetch(`${GRAPH}/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    const details = String(
      data.error?.error_data?.details ?? data.error?.message ?? "",
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
    throw new Error(
      `Meta rejected the request (${data.error?.code ?? res.status})${details ? `: ${details}` : "."}`,
    );
  }
  return data;
}
export async function conversation(ctx: Context, id: string) {
  const row = check(
    await sb()
      .from("WhatsAppConversation")
      .select("*")
      .eq("id", id)
      .eq("tenantId", ctx.tenant)
      .eq("phoneNumberId", ctx.row.phoneNumberId)
      .maybeSingle(),
  );
  if (!row) throw new Error("Conversation not found.");
  return row;
}
export async function start(ctx: Context, phone: string, partyId?: string) {
  const parsed = parsePkMobile(phone);
  if (!parsed.ok || parsed.blank)
    throw new Error("Enter a valid WhatsApp number.");
  let name = "";
  if (partyId) {
    const party = check(
      await sb()
        .from("Party")
        .select("id,name,phone")
        .eq("tenantId", ctx.tenant)
        .eq("id", partyId)
        .single(),
    );
    const p = parsePkMobile(party!.phone);
    if (!p.ok || p.blank || p.e164 !== parsed.e164)
      throw new Error("The number must match the selected contact.");
    name = party!.name;
  }
  const existing = check(
    await sb()
      .from("WhatsAppConversation")
      .select("*")
      .eq("tenantId", ctx.tenant)
      .eq("phoneNumberId", ctx.row.phoneNumberId)
      .eq("recipient", parsed.e164.replace("+", ""))
      .maybeSingle(),
  );
  if (existing) return existing;
  return check(
    await sb()
      .from("WhatsAppConversation")
      .upsert(
        {
          tenantId: ctx.tenant,
          phoneNumberId: ctx.row.phoneNumberId,
          recipient: parsed.e164.replace("+", ""),
          profileName: name,
          partyId: partyId || null,
        },
        {
          onConflict: "tenantId,phoneNumberId,recipient",
          ignoreDuplicates: true,
        },
      )
      .select("*")
      .single(),
  );
}
export async function templates(ctx: Context): Promise<InboxTemplate[]> {
  // A send-only company sees only the platform apology templates, never the shared number's other templates.
  const scoped = (rows: InboxTemplate[]) =>
    ctx.sendOnly ? rows.filter((t) => apologyFamilyOf(t.name) === "platform") : rows;
  const cacheKey = `${ctx.tenant}:${ctx.row.wabaId}:${ctx.row.credentialFingerprint}`;
  const cached = templateCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now())
    return scoped(cached.rows.filter(isInboxReplyTemplate));
  let path = `${ctx.row.wabaId}/message_templates?limit=100`;
  const rows: InboxTemplate[] = [];
  for (let i = 0; i < 20; i++) {
    const data = await graph(ctx, path);
    rows.push(...(data.data ?? []));
    if (!data.paging?.cursors?.after || !data.paging?.next) break;
    path = `${ctx.row.wabaId}/message_templates?limit=100&after=${encodeURIComponent(data.paging.cursors.after)}`;
  }
  const approved = rows.filter(
    (t) => t.status === "APPROVED" && isInboxReplyTemplate(t),
  );
  templateCache.set(cacheKey, { rows: approved, expiresAt: Date.now() + 5 * 60_000 });
  while (templateCache.size > 100) templateCache.delete(templateCache.keys().next().value!);
  return scoped(approved);
}

export async function listInboxConversations(
  ctx: Context,
  input: {
    query?: string;
    unread?: boolean;
    needsHuman?: boolean;
    assigned?: "" | "mine" | "unassigned" | "notOnWhatsApp";
    cursor?: { lastMessageAt: string; id: string } | null;
    offset?: number;
  } = {},
) {
  const trimmedQuery = (input.query ?? "").trim();
  const result = await traced("whatsapp.inbox.list_rpc", () => sb().rpc("list_whatsapp_inbox", {
    p_tenant: ctx.tenant,
    p_phone: ctx.row.phoneNumberId,
    p_user: ctx.user.id,
    p_query: trimmedQuery,
    p_unread: input.unread === true,
    p_offset: !trimmedQuery && input.cursor ? 0 : Math.max(0, input.offset ?? 0),
    p_cursor_at: trimmedQuery ? null : (input.cursor?.lastMessageAt ?? null),
    p_cursor_id: trimmedQuery ? null : (input.cursor?.id ?? null),
    p_take: 25,
    p_needs_human: input.needsHuman === true,
    p_assigned: input.assigned ?? "",
  }));
  return check(result);
}

export async function loadInboxThread(ctx: Context, id: string, before = 0): Promise<InboxThreadSnapshot> {
  const started = performance.now();
  const [threadResult, latestBriefRes] = await Promise.all([
    traced("whatsapp.inbox.thread_rpc", () => sb().rpc("whatsapp_inbox_thread", {
      p_tenant: ctx.tenant,
      p_phone: ctx.row.phoneNumberId,
      p_conversation: id,
      p_before: before,
      p_take: 50,
    })),
    before > 0
      ? Promise.resolve({ data: null, error: null })
      : traced("whatsapp.inbox.latest_handoff_brief", () =>
          sb()
            .from("WhatsAppHandoffBrief")
            .select("id")
            .eq("tenantId", ctx.tenant)
            .eq("conversationId", id)
            .order("createdAt", { ascending: false })
            .order("throughMessageSeq", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ).catch(() => ({ data: null, error: null })),
  ]);
  const data = check(threadResult) as {
    conversation: (InboxThreadSnapshot["conversation"] & { tenantId: string; phoneNumberId: string }) | null;
    messages: InboxThreadSnapshot["messages"];
    hasMore: boolean;
    attachments: Record<string, InboxAttachmentSnapshot & { storagePath: string }>;
    paymentReceipts?: InboxThreadSnapshot["paymentReceipts"];
  } | null;
  if (!data?.conversation) throw new Error("Conversation not found.");

  const latestHandoffBriefId =
    !latestBriefRes?.error &&
    latestBriefRes?.data &&
    typeof (latestBriefRes.data as { id?: unknown }).id === "string"
      ? ((latestBriefRes.data as { id: string }).id)
      : null;

  const entries = Object.entries(data.attachments ?? {});
  // Only image attachments render directly from signed Storage URLs; audio/video/PDF/docs always stream via /api/whatsapp/inbox/media/:id.
  const readyImages = entries.filter(
    ([, attachment]) =>
      attachment.state === "ready" &&
      Boolean(attachment.storagePath?.trim()) &&
      Boolean(attachment.mime?.toLowerCase().startsWith("image/")),
  );
  const signedRows = readyImages.length
    ? check(await traced("whatsapp.inbox.thread_media_urls", () => sb().storage.from(BUCKET).createSignedUrls(readyImages.map(([, attachment]) => attachment.storagePath), 300))) ?? []
    : [];
  const signedByPath = new Map(signedRows.map((row) => [row.path ?? "", row.signedUrl]));
  const attachments = Object.fromEntries(entries.map(([attachmentId, attachment]) => [attachmentId, {
    id: attachment.id,
    mime: attachment.mime,
    filename: attachment.filename,
    state: attachment.state,
    ...(attachment.extractionStatus ? { extractionStatus: attachment.extractionStatus } : {}),
    ...(attachment.extraction !== undefined ? { extraction: attachment.extraction } : {}),
    ...(attachment.state === "ready" && signedByPath.get(attachment.storagePath) ? { url: signedByPath.get(attachment.storagePath)! } : {}),
  }]));
  console.info(`[inbox] thread ${Math.round(performance.now() - started)}ms messages=${data.messages.length} attachments=${entries.length}`);
  return {
    conversation: data.conversation,
    messages: data.messages,
    hasMore: data.hasMore,
    attachments,
    ...(Array.isArray(data.paymentReceipts) ? { paymentReceipts: data.paymentReceipts } : {}),
    ...(before === 0 ? { latestHandoffBriefId } : {}),
  };
}
export async function attachment(ctx: Context, id: string) {
  const a = check(
    await sb()
      .from("WhatsAppInboxAttachment")
      .select("*")
      .eq("tenantId", ctx.tenant)
      .eq("phoneNumberId", ctx.row.phoneNumberId)
      .eq("id", id)
      .single(),
  );
  return a;
}
export type CopiedMediaResult = {
  ok: boolean;
  attachmentId: string;
  bytes?: Buffer;
  mime?: string;
  sha256?: string;
  size?: number;
};

export async function copyMedia(
  tenant: string,
  phone: string,
  token: string,
  id: string,
): Promise<CopiedMediaResult> {
  const a = check(
    await sb()
      .from("WhatsAppInboxAttachment")
      .select("*")
      .eq("tenantId", tenant)
      .eq("phoneNumberId", phone)
      .eq("id", id)
      .single(),
  );
  if (a.state === "ready") {
    return {
      ok: true,
      attachmentId: id,
      mime: a.mime,
      sha256: typeof a.contentSha256 === "string" ? a.contentSha256 : undefined,
      size: Number(a.size ?? 0),
    };
  }
  if (a.attempts >= 3) return { ok: false, attachmentId: id };
  const now = new Date();
  const lease = check(
    await sb()
      .from("WhatsAppInboxAttachment")
      .update({ attempts: a.attempts + 1, leaseUntil: new Date(now.getTime() + 90_000).toISOString() })
      .eq("id", id).eq("tenantId", tenant).eq("phoneNumberId", phone)
      .or(`leaseUntil.is.null,leaseUntil.lt.${now.toISOString()}`)
      .select("id")
      .maybeSingle(),
  );
  if (!lease) return { ok: false, attachmentId: id };
  try {
    const info = await fetch(`${GRAPH}/${encodeURIComponent(a.mediaId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!info.ok) throw new Error("Unavailable media");
    const meta = await info.json();
    if (
      !allowedMimes.has(meta.mime_type) ||
      meta.file_size > mediaLimit(meta.mime_type)
    )
      throw new Error("Unsupported media");
    const url = new URL(meta.url);
    if (
      url.protocol !== "https:" ||
      !(
        url.hostname === "lookaside.fbsbx.com" ||
        url.hostname.endsWith(".facebook.com") ||
        url.hostname.endsWith(".fbcdn.net")
      )
    )
      throw new Error("Invalid media host");
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error("Unavailable media");
    const rawArrayBuffer = await res.arrayBuffer();
    if (rawArrayBuffer.byteLength > mediaLimit(meta.mime_type))
      throw new Error("Media too large");
    const bytes = Buffer.from(rawArrayBuffer);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    check(
      await sb().storage.from(BUCKET).upload(a.storagePath, bytes, {
        contentType: meta.mime_type,
        upsert: true,
      }),
    );
    const updatePatch: Record<string, unknown> = {
      state: "ready",
      mime: meta.mime_type,
      size: bytes.byteLength,
      leaseUntil: null,
      contentSha256: sha256,
    };
    const updated = await sb()
      .from("WhatsAppInboxAttachment")
      .update(updatePatch)
      .eq("id", id);
    if (updated.error) {
      // Safe fallback if migration adding contentSha256 hasn't been applied yet.
      delete updatePatch.contentSha256;
      check(
        await sb()
          .from("WhatsAppInboxAttachment")
          .update(updatePatch)
          .eq("id", id),
      );
    }
    await adjustCompanyFileStorageBytes(tenant, "whatsappMediaBytes", bytes.byteLength, 1);
    return {
      ok: true,
      attachmentId: id,
      bytes,
      mime: meta.mime_type,
      sha256,
      size: bytes.byteLength,
    };
  } catch {
    check(
      await sb()
        .from("WhatsAppInboxAttachment")
        .update({ state: "failed", leaseUntil: null })
        .eq("id", id).eq("tenantId", tenant).eq("phoneNumberId", phone),
    );
    return { ok: false, attachmentId: id };
  }
}
/**
 * Records a customer's emoji reaction on the message it targets. The message
 * UPDATE is broadcast to open inboxes by the existing message trigger, so the
 * reaction appears live. Returns false when the target message is unknown.
 */
export async function recordInboundReaction(
  tenant: string,
  phone: string,
  targetWamid: string,
  sender: string,
  emoji: string | undefined,
) {
  const target = check(
    await sb()
      .from("WhatsAppInboxMessage")
      .select("id,payload")
      .eq("tenantId", tenant)
      .eq("phoneNumberId", phone)
      .eq("providerMessageId", targetWamid)
      .maybeSingle(),
  );
  if (!target) return false;
  check(
    await sb()
      .from("WhatsAppInboxMessage")
      .update({ payload: applyReactionToPayload(target.payload as InboxPayload, sender, emoji) })
      .eq("id", target.id)
      .eq("tenantId", tenant),
  );
  return true;
}
export async function prepareMedia(ctx: Context, id: string) {
  let a = await attachment(ctx, id);
  if (a.state !== "ready" && !a.sourceKind && a.mediaId && ctx.account.status === "ready") {
    await copyMedia(
      ctx.tenant,
      ctx.row.phoneNumberId,
      ctx.account.accessToken,
      id,
    );
    a = await attachment(ctx, id);
  }
  return a;
}
export async function finishUpload(ctx: Context, id: string) {
  const a = await attachment(ctx, id);
  const blob = check(await sb().storage.from(BUCKET).download(a.storagePath));
  if (
    !blob ||
    blob.size === 0 ||
    blob.size > mediaLimit(a.mime) ||
    !allowedMimes.has(a.mime)
  )
    throw new Error("Invalid attachment.");
  // Check signatures for formats which can otherwise disguise active HTML as an image/PDF.
  const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  if (
    (a.mime === "image/jpeg" && !(bytes[0] === 255 && bytes[1] === 216)) ||
    (a.mime === "image/png" &&
      !(
        bytes[0] === 137 &&
        bytes[1] === 80 &&
        bytes[2] === 78 &&
        bytes[3] === 71
      )) ||
    (a.mime === "application/pdf" &&
      new TextDecoder().decode(bytes).slice(0, 5) !== "%PDF-")
  )
    throw new Error("File content does not match its type.");
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", a.mime);
  form.set("file", blob, a.filename);
  if (ctx.account.status !== "ready") throw new Error("Disconnected");
  const res = await fetch(`${GRAPH}/${ctx.row.phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ctx.account.accessToken}` },
    body: form,
    signal: AbortSignal.timeout(120000),
  });
  const data = await res.json();
  if (!res.ok || !data.id)
    throw new Error("Meta could not upload the attachment.");
  check(
    await sb()
      .from("WhatsAppInboxAttachment")
      .update({ state: "ready", size: blob.size, mediaId: data.id })
      .eq("id", id),
  );
  if (a.state !== "ready") {
    await adjustCompanyFileStorageBytes(ctx.tenant, "whatsappMediaBytes", blob.size, 1);
  }
  return { ...a, mediaId: data.id };
}
/** Runs a database write after Meta has accepted a message. Failures are logged, never turned into a send failure. */
async function bookkeepAcceptedSend(step: string, write: () => Promise<void>) {
  try {
    await write();
  } catch (error) {
    console.warn(`[whatsapp-inbox] accepted send, ${step} update failed`, error);
  }
}
export async function send(
  ctx: Context,
  input: { conversationId: string; requestId: string; payload: InboxPayload },
) {
  if (!/^[0-9a-f-]{36}$/i.test(input.requestId))
    throw new Error("Invalid request ID.");
  const p = input.payload;
  if (ctx.sendOnly && (p.type !== "template" || apologyFamilyOf(p.template?.name ?? "") !== "platform"))
    throw new Error("Only apology templates can be sent from Amekit Sales and Collect WhatsApp.");
  const [c, priorRes, latestInboundRes, replyRes] = await Promise.all([
    conversation(ctx, input.conversationId),
    sb()
      .from("WhatsAppInboxMessage")
      .select("*")
      .eq("tenantId", ctx.tenant)
      .eq("requestId", input.requestId)
      .maybeSingle(),
    sb()
      .from("WhatsAppInboxMessage")
      .select("payload")
      .eq("tenantId", ctx.tenant)
      .eq("conversationId", input.conversationId)
      .eq("direction", "inbound")
      .order("seq", { ascending: false })
      .limit(1)
      .maybeSingle(),
    p.replyTo
      ? sb()
          .from("WhatsAppInboxMessage")
          .select("id")
          .eq("tenantId", ctx.tenant)
          .eq("conversationId", input.conversationId)
          .eq("providerMessageId", p.replyTo)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const prior = check(priorRes);
  if (prior) return prior;
  const outgoing: Record<string, unknown> = {
    messaging_product: "whatsapp",
    to: c.recipient,
    type: p.type,
  };
  if (p.replyTo) {
    const reply = check(replyRes);
    if (!reply) throw new Error("Reply target not found.");
    outgoing.context = { message_id: p.replyTo };
  }
  // Set when a template is converted to text: the original template request, used if Meta rejects the text.
  let templateFallback: { outgoing: Record<string, unknown>; payload: InboxPayload } | null = null;
  if (p.type === "template") {
    const t = (await templates(ctx)).find(
      (t) => t.name === p.template?.name && t.language === p.template?.language,
    );
    if (!t || templateUnsupported(t))
      throw new Error("Template unavailable or unsupported.");
    const supplied = p.template?.components ?? [];
    const expected: unknown[] = [];
    for (const component of t.components) {
      const kind = component.type.toLowerCase();
      if (kind === "body" || kind === "header") {
        const names = slots(component.text);
        const values =
          (
            supplied.find(
              (x) =>
                !!x &&
                typeof x === "object" &&
                (x as { type: string }).type === kind,
            ) as {
              parameters?: {
                text?: string;
                parameter_name?: string;
                type: string;
                attachmentId?: string;
              }[];
            }
          )?.parameters ?? [];
        if (
          kind === "header" &&
          ["IMAGE", "DOCUMENT", "VIDEO"].includes(component.format ?? "")
        ) {
          const id = values[0]?.attachmentId;
          if (!id) throw new Error("Header attachment required.");
          const a = await attachment(ctx, id);
          p.attachmentId = id;
          if (
            a.state !== "ready" ||
            !a.mediaId ||
            mediaKind(a.mime) !== component.format?.toLowerCase()
          )
            throw new Error("Invalid header attachment.");
          expected.push({
            type: "header",
            parameters: [
              {
                type: component.format.toLowerCase(),
                [component.format.toLowerCase()]: { id: a.mediaId },
              },
            ],
          });
        } else if (names.length) {
          const normalizedValues = values.map((value, index) => ({
            ...value,
            text: normalizeInboxTemplateParameter(value.text ?? "", names[index] ?? ""),
          }));
          if (
            normalizedValues.length !== names.length ||
            normalizedValues.some((value) => !value.text || value.text.length > 1024)
          )
            throw new Error("Fill every template variable.");
          expected.push({
            type: kind,
            parameters: names.map((n, i) => ({
              type: "text",
              text: normalizedValues[i].text,
              ...(/^\d+$/.test(n) ? {} : { parameter_name: n }),
            })),
          });
        }
      }
      if (kind === "buttons") {
        for (const [i, b] of (component.buttons ?? []).entries()) {
          if (b.type === "URL" && slots(b.url).length) {
            const v = supplied.find(
              (x) =>
                !!x &&
                typeof x === "object" &&
                (x as { type: string; index: string }).type === "button" &&
                (x as { index: string }).index === String(i),
            ) as { parameters?: { text: string }[] } | undefined;
            if (!v?.parameters?.[0]?.text?.trim())
              throw new Error("URL variable required.");
            expected.push({
              type: "button",
              sub_type: "url",
              index: String(i),
              parameters: [{ type: "text", text: v.parameters[0].text }],
            });
          }
        }
      }
    }
    outgoing.template = {
      name: t.name,
      language: { code: t.language },
      components: expected,
    };
    p.text = renderFreeFormText(t.components, (componentType, key) => {
      const block = expected.find(
        (x) => (x as { type: string }).type === componentType.toLowerCase(),
      ) as
        | { parameters?: { text?: string; parameter_name?: string }[] }
        | undefined;
      return (
        block?.parameters?.find((p) => p.parameter_name === key)?.text ??
        block?.parameters?.[Number(key) - 1]?.text
      );
    });
    p.template = { name: t.name, language: t.language, components: expected };
    // Cost saving: inside the open 24h window a plain text message is free, while a template is billed.
    // Send the same rendered text instead. Closed or nearly closed windows, and media/button templates, keep the template.
    if (
      freeFormConversionAllowed(c.lastInboundAt) &&
      templateFreeFormConvertible(t.components) &&
      p.text.trim() &&
      p.text.length <= 4096
    ) {
      templateFallback = { outgoing: { ...outgoing }, payload: { ...p } };
      outgoing.type = "text";
      outgoing.text = { body: p.text };
      delete outgoing.template;
      p.type = "text";
      delete p.template;
    }
  } else {
    if (!freeFormAllowed(c.lastInboundAt))
      throw new Error(
        "The reply window is closed. Choose an approved template.",
      );
    if (p.type === "text") {
      if (!p.text?.trim() || p.text.length > 4096)
        throw new Error("Enter a message up to 4096 characters.");
      outgoing.text = { body: p.text };
    } else if (
      ["image", "document", "audio", "video"].includes(p.type) &&
      p.attachmentId
    ) {
      const a = await attachment(ctx, p.attachmentId);
      if (a.state !== "ready" || !a.mediaId || mediaKind(a.mime) !== p.type)
        throw new Error("Attachment is not ready.");
      if (p.type === "audio" && p.caption?.trim())
        throw new Error(
          "Audio messages do not support captions. Send the text separately.",
        );
      if ((p.caption?.length ?? 0) > 1024)
        throw new Error("Caption is too long.");
      outgoing[p.type] = {
        id: a.mediaId,
        ...(p.type === "document" ? { filename: a.filename } : {}),
        ...(p.type !== "audio" && p.caption ? { caption: p.caption } : {}),
      };
    } else throw new Error("Unsupported message type.");
  }
  const latestInbound = check(latestInboundRes) as { payload?: Record<string, unknown> } | null;
  const inboundPayload = latestInbound?.payload ?? {};
  const inboundType = typeof inboundPayload.type === "string" ? inboundPayload.type.toLowerCase() : "text";
  const inboundText = typeof inboundPayload.text === "string" ? inboundPayload.text : typeof inboundPayload.caption === "string" ? inboundPayload.caption : "";
  const requiresHumanReview = ["image", "audio", "voice", "video", "document", "sticker"].includes(inboundType) || isHumanReviewRequest(inboundText);
  if (requiresHumanReview) {
    const takeover = check(await sb().rpc("pause_whatsapp_ai", {
      p_tenant: ctx.tenant,
      p_phone: ctx.row.phoneNumberId,
      p_conversation: c.id,
      p_actor: ctx.user.id,
      p_reason: "A team member replied to a message that needs human review.",
      p_event: "human_reply",
    }));
    if (!takeover) throw new Error("Conversation changed before the reply could be reserved. Reload and try again.");
  }
  const insert = await sb()
    .from("WhatsAppInboxMessage")
    .insert({
      tenantId: ctx.tenant,
      phoneNumberId: ctx.row.phoneNumberId,
      conversationId: c.id,
      requestId: input.requestId,
      direction: "outbound",
      status: "sending",
      payload: p,
    })
    .select("*")
    .single();
  if (insert.error?.code === "23505")
    return check(
      await sb()
        .from("WhatsAppInboxMessage")
        .select("*")
        .eq("tenantId", ctx.tenant)
        .eq("requestId", input.requestId)
        .single(),
    );
  const m = check(insert);
  // Only the Meta call decides whether the send is unconfirmed or failed. Once Meta returns a message ID the
  // message was accepted, so local bookkeeping errors below must not relabel it.
  const dispatch = async (body: Record<string, unknown>) => {
    const data = await graph(ctx, `${ctx.row.phoneNumberId}/messages`, body);
    const accepted = data.messages?.[0]?.id;
    if (!accepted) throw new Error("Unconfirmed send");
    return accepted as string;
  };
  const markFailed = async (e: unknown) => {
    const message = e instanceof Error ? e.message : "";
    const definite = message.startsWith("Meta rejected");
    if (definite && isNotOnWhatsAppMessage(message)) {
      // Best-effort: flag the number so the inbox shows "Not on WhatsApp"; never hide the real send failure.
      await sb()
        .rpc("mark_whatsapp_not_on_whatsapp", {
          p_tenant: ctx.tenant,
          p_phone: ctx.row.phoneNumberId,
          p_recipient: c.recipient,
          p_at: new Date().toISOString(),
        })
        .then(undefined, () => undefined);
    }
    check(
      await sb()
        .from("WhatsAppInboxMessage")
        .update({
          status: definite ? "failed" : "unconfirmed",
          error: definite
            ? message
            : "Send not confirmed. It may have been accepted; check the thread before sending again.",
        })
        .eq("id", m.id),
    );
    return check(
      await sb().from("WhatsAppInboxMessage").select("*").eq("id", m.id).single(),
    );
  };
  let wamid: string;
  try {
    wamid = await dispatch(outgoing);
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    // Meta refused the plain text, typically because its 24h window already closed while ours still read open.
    // A definite rejection means nothing was delivered, so the reply goes out as the original template instead.
    if (!templateFallback || !message.startsWith("Meta rejected")) return markFailed(e);
    const fallback: { outgoing: Record<string, unknown>; payload: InboxPayload } = templateFallback;
    Object.assign(p, fallback.payload);
    check(await sb().from("WhatsAppInboxMessage").update({ payload: p }).eq("id", m.id));
    try {
      wamid = await dispatch(fallback.outgoing);
    } catch (fallbackError) {
      return markFailed(fallbackError);
    }
  }
  const nowIso = new Date().toISOString();
  await Promise.all([
    bookkeepAcceptedSend("message status", async () => {
      check(
        await sb()
          .from("WhatsAppInboxMessage")
          .update({ providerMessageId: wamid, status: "sent" })
          .eq("id", m.id),
      );
      const receipt = check(
        await sb()
          .from("WhatsAppInboxReceipt")
          .select("status")
          .eq("tenantId", ctx.tenant)
          .eq("phoneNumberId", ctx.row.phoneNumberId)
          .eq("providerMessageId", wamid)
          .maybeSingle(),
      );
      if (receipt)
        check(
          await sb().rpc("receipt_whatsapp_inbox", {
            p_tenant: ctx.tenant,
            p_phone: ctx.row.phoneNumberId,
            p_wamid: wamid,
            p_status: receipt.status,
          }),
        );
    }),
    bookkeepAcceptedSend("conversation", async () => {
      check(
        await sb()
          .from("WhatsAppConversation")
          .update({
            preview: p.text ?? p.caption ?? p.type,
            lastMessageAt: nowIso,
            // A team reply restarts the 24h needs-human clock, so the AI does not come back mid-conversation.
            needsHumanSince: nowIso,
          })
          .eq("id", c.id),
      );
    }),
  ]);
  return check(
    await sb().from("WhatsAppInboxMessage").select("*").eq("id", m.id).single(),
  );
}
export async function webhookSettings(tenant: string, role: string) {
  const conn = await loadCompanyWhatsAppConnection(tenant);
  if (!conn || !canEditCompanyWhatsApp(role, conn.managementMode))
    throw new Error("Forbidden");
  const eligible = Boolean(
    conn.accountSource === "own" &&
      conn.accessTokenEncrypted &&
      conn.phoneNumberId &&
      conn.wabaId &&
      conn.phoneNumberId !== process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  );
  if (!eligible) return { conn, config: null };

  type WebhookConfig = {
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
  let config = check(
    await sb()
      .from("CompanyWhatsAppWebhook")
      .select("*")
      .eq("tenantId", tenant)
      .maybeSingle(),
  ) as WebhookConfig | null;

  if (!config) {
    const inserted = await sb()
      .from("CompanyWhatsAppWebhook")
      .insert({
        tenantId: tenant,
        appId: "",
        appSecretEncrypted: "",
        verifyTokenEncrypted: encryptLlmSecret(randomBytes(32).toString("hex")),
        phoneNumberId: conn.phoneNumberId,
        wabaId: conn.wabaId,
      })
      .select("*")
      .single();
    if (inserted.error?.code === "23505") {
      config = check(
        await sb()
          .from("CompanyWhatsAppWebhook")
          .select("*")
          .eq("tenantId", tenant)
          .maybeSingle(),
      ) as WebhookConfig | null;
    } else if (inserted.error) {
      throw new Error(inserted.error.message);
    } else {
      config = inserted.data as WebhookConfig;
    }
  }

  return { conn, config };
}
export async function saveWebhook(
  tenant: string,
  role: string,
  appId: string,
  secret: string,
) {
  const { conn, config } = await webhookSettings(tenant, role);
  if (
    conn.accountSource !== "own" ||
    conn.phoneNumberId === process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() ||
    !conn.accessTokenEncrypted ||
    !conn.phoneNumberId ||
    !conn.wabaId
  )
    throw new Error("A separate company-owned number is required.");
  if (!appId.trim() || (!secret.trim() && !config?.appSecretEncrypted?.trim()))
    throw new Error("App ID and App Secret are required.");
  const changed = Boolean(
    secret.trim() ||
    config?.appId !== appId ||
    config?.phoneNumberId !== conn.phoneNumberId ||
    config?.wabaId !== conn.wabaId,
  );
  return check(
    await sb()
      .from("CompanyWhatsAppWebhook")
      .upsert({
        tenantId: tenant,
        appId: appId.trim(),
        appSecretEncrypted: secret.trim()
          ? encryptLlmSecret(secret.trim())
          : config?.appSecretEncrypted ?? "",
        verifyTokenEncrypted:
          config?.verifyTokenEncrypted ??
          encryptLlmSecret(randomBytes(32).toString("hex")),
        phoneNumberId: conn.phoneNumberId,
        wabaId: conn.wabaId,
        verifiedAt: changed ? null : config?.verifiedAt,
      })
      .select("webhookKey,appId,verifiedAt,lastEventAt,verifyTokenEncrypted")
      .single(),
  );
}
export { equalSecret, validSignature } from "./signature";
export { decryptLlmSecret };
