import "server-only";

import { after } from "next/server";
import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { getAccountSetting } from "@/lib/app-settings";
import { userProfileSettingKey } from "@/lib/user-profile";
import { findUserIdByVerifiedPhone } from "@/lib/auth/whatsapp-login";
import { sendSystemMail } from "@/lib/email/company-mail";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { recordWhatsAppUsageEvent } from "@/lib/whatsapp/pricing/usage-events";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { loadCompanyWhatsAppConnection, resolveCompanyWhatsAppSendingAccountFromRow } from "@/lib/whatsapp/company-connection";
import { WHATSAPP_GRAPH_API_BASE } from "@/lib/whatsapp/platform-account";
import { WHATSAPP_AI_HANDOFF_BODY, inboxConversationButtonParameter, whatsappInboxConversationLink } from "@/lib/whatsapp/templates";
import {
  asksHowToPayOrBankDetails,
  canAnswerWithSavedBankDetails,
  decideAutoReply,
  handoffAcknowledgement,
  isBankOrPaymentRequest,
  isBasicGreeting,
  isContextualAmountFollowUp,
  isFastPathMessage,
  isModelHandoffForBalanceInquiry,
  isPaymentSentAcknowledgement,
  isSensitiveDocumentRequest,
  kbPaymentDetailsQuery,
  mentionsOpenBalanceContext,
  requestsSpecificOrAlternativePaymentChannel,
  resolveCustomerLanguage,
  shouldLookupCustomerBalance,
  toCustomerBalanceItem,
  unsupportedMessageReason,
  type AiBehavior,
  type CustomerAccountBalance,
  type CustomerLanguage,
  type KnowledgeSource,
} from "./core";
import { embedCompanyKnowledge, generateWhatsAppDecision, providerAttemptsFromError, resolveWhatsAppAiProviders } from "./providers";
import { readWhatsAppAiSettings } from "./knowledge";
import { mapWithConcurrency } from "./concurrency";
import { elapsedMs, type WhatsAppAiTimingsMs } from "./telemetry";
import { BUCKET } from "@/lib/whatsapp/inbox/types";
import { transcribeWhatsAppVoice } from "./voice-transcribe";
import {
  extractPaymentProofFromImage,
  parseCachedImageExtraction,
  serializeImageExtraction,
  type ExtractedPaymentProof,
} from "./media-vision";
import { findOpenReceivablesForContact, processInboundPaymentProof } from "./payment-proof";
import type { PaymentReceiptMode } from "./payment-proof-rules";
import { createHash } from "node:crypto";

const sb = () => getSupabaseServiceRole();
const check = <T,>(result: { data: T; error: { message: string; code?: string } | null }): T => {
  if (result.error) throw new Error(result.error.message);
  return result.data;
};
const isUuid = (value: string) => /^[0-9a-f-]{36}$/i.test(value);
const responseWindowOpen = (lastInboundAt: string | null | undefined) => {
  if (!lastInboundAt) return false;
  const age = Date.now() - Date.parse(lastInboundAt);
  return Number.isFinite(age) && age >= 0 && age < 24 * 60 * 60_000;
};

type InboxConversationRow = {
  id: string; tenantId: string; phoneNumberId: string; recipient: string; profileName: string;
  partyId?: string | null;
  lastInboundAt: string | null; lastInboundMessageId: string | null; aiMode: string;
  aiStateVersion: number; needsHuman: boolean; assignedTo: string | null;
};

async function loadLiveCustomerAccount(
  tenantId: string,
  conversation: InboxConversationRow,
): Promise<CustomerAccountBalance | undefined> {
  try {
    const candidates = await findOpenReceivablesForContact(tenantId, conversation.recipient, conversation.partyId ?? null);
    if (candidates.length === 0 && !conversation.partyId) return undefined;
    return {
      knownCustomer: true,
      customerName: candidates[0]?.partyName?.trim() || conversation.profileName?.trim() || null,
      openInvoices: candidates.map(toCustomerBalanceItem),
    };
  } catch (error) {
    console.warn("[whatsapp-auto-reply] customer balance lookup failed", error);
    return undefined;
  }
}

export type PrefetchedInboundMedia = {
  attachmentId: string;
  bytes: Buffer;
  mime: string;
  sha256: string;
};

const INBOUND_MEDIA_LABEL: Record<string, string> = { image: "an image", document: "a document", audio: "a voice message", voice: "a voice message", video: "a video", sticker: "a sticker" };

function cleanHistory(rows: Array<Record<string, unknown>>) {
  return rows.filter((row) => {
    const payload = row.payload && typeof row.payload === "object" ? row.payload as Record<string, unknown> : {};
    const direction = String(row.direction);
    const status = String(row.status ?? "");
    return !payload.isInternalNote && payload.visibility !== "internal" && payload.source !== "system" &&
      (direction === "inbound" || ["sent", "delivered", "read"].includes(status));
  }).map((row) => {
    const payload = row.payload as Record<string, unknown>;
    const direction = String(row.direction);
    const transcript = typeof payload.transcript === "string" ? payload.transcript.trim() : "";
    const paymentProof = payload.paymentProof && typeof payload.paymentProof === "object"
      ? payload.paymentProof as Record<string, unknown>
      : null;
    const imageSummary = typeof payload.imageSummary === "string" ? payload.imageSummary.trim() : "";
    const written = typeof payload.text === "string" ? payload.text : typeof payload.caption === "string" ? payload.caption : "";
    if (direction === "inbound" && transcript) {
      return { direction, text: `[Voice message]: ${transcript}` };
    }
    if (direction === "inbound" && paymentProof) {
      const amount = Number(paymentProof.amount);
      const bank = typeof paymentProof.bankName === "string" ? paymentProof.bankName : "";
      const label = Number.isFinite(amount) && amount > 0
        ? `[Payment receipt: PKR ${amount.toLocaleString("en-PK")}${bank ? ` via ${bank}` : ""}]`
        : "[Payment receipt screenshot]";
      return { direction, text: written.trim() ? `${label} ${written.trim()}` : label };
    }
    if (direction === "inbound" && imageSummary) {
      return { direction, text: written.trim() ? `[Image: ${imageSummary}] ${written.trim()}` : `[Image: ${imageSummary}]` };
    }
    // A slip or screenshot with no caption still happened. Keep a marker so the AI knows what a short follow-up
    // such as "Ref COL-0037" refers to, instead of seeing a conversation that skips the image.
    const media = direction === "inbound" && !written.trim() && typeof payload.type === "string" ? INBOUND_MEDIA_LABEL[payload.type.toLowerCase()] : undefined;
    return { direction, text: media ? `[customer sent ${media}]` : written };
  }).filter((row) => row.text.trim());
}

async function isVerifiedCompanyStaff(tenantId: string, recipient: string) {
  const e164 = `+${recipient.replace(/^\+/, "")}`;
  const userId = await findUserIdByVerifiedPhone(e164);
  if (!userId) return false;
  const user = await db.appUser.findFirst({ where: { id: userId, tenantId, active: true }, select: "id" });
  return Boolean(user);
}

async function isTeamAlertConversation(tenantId: string, recipient: string) {
  const digits = recipient.replace(/\D/g, "");
  const row = await sb().from("WhatsAppHandoffNotification").select("id")
    .eq("tenantId", tenantId).eq("channel", "whatsapp").in("recipient", [digits, `+${digits}`]).limit(1).maybeSingle();
  if (row.error) return false;
  return Boolean(row.data);
}

async function verifiedWebhook(tenantId: string, phoneNumberId: string, wabaId: string) {
  const row = check(await sb().from("CompanyWhatsAppWebhook").select("verifiedAt,phoneNumberId,wabaId")
    .eq("tenantId", tenantId).maybeSingle()) as { verifiedAt: string | null; phoneNumberId: string; wabaId: string } | null;
  return Boolean(row?.verifiedAt && row.phoneNumberId === phoneNumberId && row.wabaId === wabaId);
}

async function loadRun(runId: string) {
  return check(await sb().from("WhatsAppAiRun").select("*").eq("id", runId).maybeSingle()) as Record<string, unknown> | null;
}

async function setRun(runId: string, status: string, decision: unknown, error: string | null = null) {
  await sb().from("WhatsAppAiRun").update({ status, decision, error, updatedAt: new Date().toISOString() }).eq("id", runId);
}

async function sendCompanyMessage(input: { tenantId: string; phoneNumberId: string; accessToken: string; recipient: string; body: string; requestId: string; conversationId: string; source: string }): Promise<{ status: "duplicate" | "sent" | "failed" | "unconfirmed"; providerMessageId?: string; error?: string; metaDurationMs?: number }> {
  const request = await sb().from("WhatsAppInboxMessage").insert({
    tenantId: input.tenantId, phoneNumberId: input.phoneNumberId, conversationId: input.conversationId,
    requestId: input.requestId, direction: "outbound", status: "sending", payload: { type: "text", text: input.body, source: input.source },
  }).select("id").single();
  if (request.error?.code === "23505") return { status: "duplicate" as const };
  const message = check(request) as { id: string };
  const metaStartedAt = performance.now();
  try {
    const response = await fetch(`${WHATSAPP_GRAPH_API_BASE}/${input.phoneNumberId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${input.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: input.recipient, type: "text", text: { body: input.body } }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = await response.json().catch(() => ({})) as { messages?: Array<{ id?: string }>; error?: { message?: string } };
    const metaDurationMs = elapsedMs(metaStartedAt);
    const wamid = body.messages?.[0]?.id;
    if (!response.ok || !wamid) {
      const definite = !response.ok && Boolean(body.error?.message);
      await sb().from("WhatsAppInboxMessage").update({ status: definite ? "failed" : "unconfirmed", error: definite ? `Meta rejected: ${body.error?.message ?? "request rejected"}` : "Send outcome is unconfirmed; it will not be resent automatically." }).eq("id", message.id);
      return { status: definite ? "failed" as const : "unconfirmed" as const, metaDurationMs };
    }
    await sb().from("WhatsAppInboxMessage").update({ providerMessageId: wamid, status: "sent" }).eq("id", message.id);
    await sb().from("WhatsAppConversation").update({ preview: input.body.slice(0, 180), lastMessageAt: new Date().toISOString() }).eq("tenantId", input.tenantId).eq("id", input.conversationId);
    return { status: "sent" as const, providerMessageId: wamid, metaDurationMs };
  } catch (error) {
    const metaDurationMs = elapsedMs(metaStartedAt);
    await sb().from("WhatsAppInboxMessage").update({ status: "unconfirmed", error: "Send outcome is unconfirmed; it will not be resent automatically." }).eq("id", message.id);
    return { status: "unconfirmed" as const, error: error instanceof Error ? error.message : "network_error", metaDurationMs };
  }
}

async function recordNotification(input: { tenantId: string; runId: string; channel: "email" | "whatsapp"; recipient: string; send: () => Promise<{ status: "sent" | "skipped" | "failed" | "unconfirmed"; messageId?: string; reason?: string }> }) {
  const inserted = await sb().from("WhatsAppHandoffNotification").insert({ tenantId: input.tenantId, handoffRunId: input.runId, channel: input.channel, recipient: input.recipient, status: "pending" }).select("id").single();
  if (inserted.error?.code === "23505") return;
  const row = check(inserted) as { id: string };
  let result: Awaited<ReturnType<typeof input.send>>;
  try { result = await input.send(); }
  catch (error) { result = { status: "failed", reason: error instanceof Error ? error.message.slice(0, 400) : "send_failed" }; }
  await sb().from("WhatsAppHandoffNotification").update({ status: result.status, error: result.reason ?? null, providerMessageId: result.messageId ?? null, updatedAt: new Date().toISOString() }).eq("id", row.id).eq("tenantId", input.tenantId);
}

async function readUserProfile(userId: string) {
  const raw = await getAccountSetting(userProfileSettingKey(userId));
  if (!raw) return null;
  try { return JSON.parse(raw) as { phone?: string; phoneVerifiedAt?: string }; } catch { return null; }
}

async function sendTeamWhatsAppAlert(input: { tenantId: string; runId: string; recipientUserId: string; contactName: string; phone: string; conversation: InboxConversationRow; reason: string; customerName: string; templateName: string; templateLanguage: string }) {
  const digits = input.phone.replace(/\D/g, "");
  await recordNotification({ tenantId: input.tenantId, runId: input.runId, channel: "whatsapp", recipient: digits, send: async () => {
    const userId = await findUserIdByVerifiedPhone(`+${digits}`);
    if (userId !== input.recipientUserId) return { status: "skipped", reason: "phone_not_verified" };
    const connection = await loadCompanyWhatsAppConnection(input.tenantId);
    if (!connection || connection.accountSource !== "own" || !connection.accessTokenEncrypted || connection.health !== "ready" || connection.phoneNumberId !== input.conversation.phoneNumberId) return { status: "skipped", reason: "company_connection_not_ready" };
    const account = resolveCompanyWhatsAppSendingAccountFromRow(input.tenantId, connection);
    if (account.status !== "ready" || account.source !== "own") return { status: "skipped", reason: "company_connection_not_ready" };
    const existing = check(await sb().from("WhatsAppConversation").select("id,lastInboundAt").eq("tenantId", input.tenantId).eq("phoneNumberId", connection.phoneNumberId).eq("recipient", digits).maybeSingle()) as { id: string; lastInboundAt: string | null } | null;
    let payload: Record<string, unknown>;
    // Only the template path is a priced template message; a text alert inside the 24-hour window is a service message.
    let usedTemplate = "";
    if (existing && responseWindowOpen(existing.lastInboundAt)) {
      payload = { messaging_product: "whatsapp", to: digits, type: "text", text: { body: `Client: ${input.customerName}\nAsked: ${input.reason.slice(0, 300)}\nOpen inbox: ${whatsappInboxConversationLink(input.conversation.id)}` } };
    } else {
      const name = input.templateName || process.env.WHATSAPP_TEMPLATE_AI_HANDOFF?.trim() || "erp_ai_handoff";
      const response = await fetch(`${WHATSAPP_GRAPH_API_BASE}/${connection.wabaId}/message_templates?name=${encodeURIComponent(name)}&fields=name,status,category,language,components`, { headers: { Authorization: `Bearer ${account.accessToken}` }, signal: AbortSignal.timeout(12_000) });
      const templates = await response.json().catch(() => ({})) as { data?: Array<{ name: string; status: string; category: string; language: string; components?: Array<{ type: string; text?: string; buttons?: Array<{ type: string; url?: string }> }> }> };
      const template = templates.data?.find((item) => item.name === name && item.language === input.templateLanguage && item.status === "APPROVED" && item.category === "UTILITY");
      const body = template?.components?.find((item) => item.type.toLowerCase() === "body");
      if (!response.ok || !template || !body) return { status: "skipped", reason: "approved_utility_template_missing" };
      const variables = [...(body.text ?? WHATSAPP_AI_HANDOFF_BODY).matchAll(/\{\{([^}]+)\}\}/g)].map((match) => match[1]!);
      const values: Record<string, string> = { contact_name: input.contactName || "Team member", customer_name: input.customerName, handoff_reason: input.reason.slice(0, 300) };
      // Send the inbox button only when the approved template has one, so the old and new template both send.
      const buttons = template.components?.find((item) => item.type.toLowerCase() === "buttons")?.buttons ?? [];
      const inboxButtonIndex = buttons.findIndex((button) => button.type.toUpperCase() === "URL" && !!button.url?.includes("/whatsapp/inbox") && button.url.includes("{{1}}"));
      const inboxButton = inboxButtonIndex === -1 ? [] : [{ type: "button", sub_type: "url", index: String(inboxButtonIndex), parameters: [inboxConversationButtonParameter(input.conversation.id)] }];
      usedTemplate = name;
      payload = { messaging_product: "whatsapp", to: digits, type: "template", template: { name, language: { code: template.language }, components: [{ type: "body", parameters: variables.map((variable) => ({ type: "text", text: values[variable] ?? "Not available", ...(/\D/.test(variable) ? { parameter_name: variable } : {}) })) }, ...inboxButton] } };
    }
    try {
      const response = await fetch(`${WHATSAPP_GRAPH_API_BASE}/${connection.phoneNumberId}/messages`, { method: "POST", headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(18_000) });
      const result = await response.json().catch(() => ({})) as { messages?: Array<{ id?: string }>; error?: { message?: string } };
      const messageId = result.messages?.[0]?.id;
      if (!response.ok) return { status: "failed", reason: `Meta rejected: ${result.error?.message ?? response.status}` };
      if (!messageId) return { status: "unconfirmed", reason: "no_provider_message_id" };
      // Lets the delivery history and the API cost tab follow this alert once Meta reports delivered, read or failed.
      await recordWhatsAppUsageEvent({ tenantId: input.tenantId, providerMessageId: messageId, accountSource: "own", phoneNumberId: connection.phoneNumberId, recipient: digits, templateName: usedTemplate, category: usedTemplate ? "utility" : "service" });
      return { status: "sent", messageId };
    } catch {
      return { status: "unconfirmed", reason: "send_outcome_uncertain" };
    }
  } });
}

export async function notifyWhatsAppHandoff(tenantId: string, runId: string) {
  const run = await loadRun(runId);
  if (!run || run.tenantId !== tenantId || run.status !== "handed_off") return;
  const conversation = check(await sb().from("WhatsAppConversation").select("*").eq("tenantId", tenantId).eq("id", String(run.conversationId)).maybeSingle()) as InboxConversationRow | null;
  if (!conversation) return;
  const settings = await readWhatsAppAiSettings(tenantId);
  const behavior = settings.behavior as Partial<AiBehavior>;
  const assigned = conversation.assignedTo ? await db.appUser.findFirst({ where: { id: conversation.assignedTo, tenantId, active: true }, select: "id,name,email" }) : null;
  const customEmails = Array.isArray(behavior.notificationEmails) ? behavior.notificationEmails.filter((email): email is string => typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)).slice(0, 30) : [];
  const users = assigned ? [assigned] : customEmails.length
    ? await db.appUser.findMany({ where: { tenantId, active: true, email: { in: customEmails } }, select: "id,name,email", take: 30 })
    : await db.appUser.findMany({ where: { tenantId, role: "admin", active: true }, select: "id,name,email", take: 30 });
  const recipients = assigned?.email ? [assigned.email] : customEmails.length ? customEmails : users.map((user) => user.email).filter(Boolean);
  const runDecision = run.decision && typeof run.decision === "object" ? run.decision as Record<string, unknown> : {};
  const latestInbound = check(await sb().from("WhatsAppInboxMessage").select("payload")
    .eq("tenantId", tenantId).eq("conversationId", conversation.id).eq("direction", "inbound")
    .order("seq", { ascending: false }).limit(1).maybeSingle()) as { payload?: Record<string, unknown> } | null;
  const inboundPayload = latestInbound?.payload ?? {};
  const inboundType = typeof inboundPayload.type === "string" ? inboundPayload.type.toLowerCase() : "text";
  const inboundTranscript = typeof inboundPayload.transcript === "string" ? inboundPayload.transcript.trim() : "";
  const inboundText = typeof inboundPayload.text === "string" ? inboundPayload.text : typeof inboundPayload.caption === "string" ? inboundPayload.caption : "";
  const readableInboundText = inboundTranscript
    ? `[Voice] ${inboundTranscript}`
    : inboundText && !/^unsupported message/i.test(inboundText)
      ? inboundText
      : "";
  const decisionReason = typeof runDecision.reason === "string" ? runDecision.reason.trim() : "";
  // Prefer specific payment-proof review reason when present; otherwise use voice transcript or text.
  const requestSummary = (
    (inboundType === "image" && decisionReason)
    || readableInboundText
    || (inboundType === "text" ? "" : unsupportedMessageReason(inboundType))
    || decisionReason
    || "Needs human review."
  ).replace(/\s+/g, " ").trim().slice(0, 300);
  const inboxUrl = "https://erp.salesandcollect.com/whatsapp/inbox";
  const tasks: Array<() => Promise<void>> = [...new Set(recipients)].map((email) => async () => {
    await recordNotification({ tenantId, runId, channel: "email", recipient: email, send: async () => {
      const result = await sendSystemMail({
        tenantId,
        purpose: "whatsapp_handoff_alert",
        to: email,
        subject: `WhatsApp: ${conversation.profileName || conversation.recipient}`,
        text: `Client: ${conversation.profileName || conversation.recipient}\nAsked: ${requestSummary}\nOpen inbox: ${inboxUrl}`,
        html: `<div style="font-family:Arial,sans-serif;color:#202020"><p><b>Client:</b> ${escapeHtml(conversation.profileName || conversation.recipient)}<br><b>Asked:</b> ${escapeHtml(requestSummary)}</p><p><a href="${inboxUrl}">Open WhatsApp inbox</a></p></div>`,
      });
      return result.sent ? { status: "sent" } : { status: "failed", reason: result.warning };
    } });
  });
  if (!recipients.length) tasks.push(async () => {
    await recordNotification({ tenantId, runId, channel: "email", recipient: "unconfigured", send: async () => ({ status: "skipped", reason: "no_email_recipient_configured" }) });
  });
  const notifyUsers = assigned ? [assigned] : users;
  for (const user of notifyUsers) tasks.push(async () => {
    const profile = await readUserProfile(user.id);
    const phone = profile?.phone?.trim();
    if (!phone || !profile?.phoneVerifiedAt) {
      await recordNotification({ tenantId, runId, channel: "whatsapp", recipient: `user:${user.id}`, send: async () => ({ status: "skipped", reason: "no_verified_staff_phone" }) });
      return;
    }
    await sendTeamWhatsAppAlert({ tenantId, runId, recipientUserId: user.id, contactName: user.name || "Team member", phone, conversation, reason: requestSummary, customerName: conversation.profileName || conversation.recipient, templateName: behavior.handoffTemplateName || "erp_ai_handoff", templateLanguage: behavior.handoffTemplateLanguage || "en" });
  });
  if (!notifyUsers.length) tasks.push(async () => {
    await recordNotification({ tenantId, runId, channel: "whatsapp", recipient: "unconfigured", send: async () => ({ status: "skipped", reason: "no_team_recipient_configured" }) });
  });
  await mapWithConcurrency(tasks, 4, async (task) => {
    try { await task(); }
    catch (error) { console.warn("[whatsapp-auto-reply] handoff recipient notification failed", error); }
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

async function handoff(tenantId: string, runId: string, conversation: InboxConversationRow, reason: string, code: string, confidence: number | null, sources: KnowledgeSource[], language: CustomerLanguage, timings: WhatsAppAiTimingsMs, acceptedAt: number) {
  const run = await loadRun(runId);
  if (!run) return false;
  const refs = sources;
  const decision = { kind: "handoff", reason, code, confidence, language, sources: refs };
  const committed = check(await sb().rpc("complete_whatsapp_ai_handoff", { p_tenant: tenantId, p_run: runId, p_reason: reason, p_code: code, p_decision: decision, p_sources: refs })) as boolean;
  if (!committed) return false;
  if (responseWindowOpen(conversation.lastInboundAt)) {
    const metaStartedAt = performance.now();
    try {
      const sent = await sendCompanyMessage({ tenantId, phoneNumberId: conversation.phoneNumberId, accessToken: await resolveAccessToken(tenantId), recipient: conversation.recipient, body: handoffAcknowledgement(language), requestId: runId, conversationId: conversation.id, source: "ai-handoff" });
      timings.metaSend = sent.metaDurationMs ?? elapsedMs(metaStartedAt);
      if (sent.status === "sent") timings.customerResponse = Math.max(0, Date.now() - acceptedAt);
    } catch (error) { timings.metaSend = elapsedMs(metaStartedAt); console.warn("[whatsapp-auto-reply] handoff acknowledgement failed", error); }
  }
  try { await notifyWhatsAppHandoff(tenantId, runId); }
  catch (error) { console.warn("[whatsapp-auto-reply] handoff notifications failed", error); }
  return true;
}

async function resolveAccessToken(tenantId: string) {
  const connection = await loadCompanyWhatsAppConnection(tenantId);
  if (!connection || connection.accountSource !== "own" || !connection.accessTokenEncrypted) throw new Error("Company WhatsApp connection unavailable.");
  const account = resolveCompanyWhatsAppSendingAccountFromRow(tenantId, connection);
  if (account.status !== "ready" || account.source !== "own") throw new Error("Company WhatsApp connection unavailable.");
  return account.accessToken;
}

async function loadAttachmentForExtraction(
  tenantId: string,
  attachmentId: string,
  prefetched?: PrefetchedInboundMedia,
): Promise<{
  bytes: Buffer | null;
  mime: string;
  sha256: string;
  cachedExtraction: Record<string, unknown> | null;
} | null> {
  const row = await sb()
    .from("WhatsAppInboxAttachment")
    .select("id,storagePath,mime,state,contentSha256,extractionStatus,extraction")
    .eq("tenantId", tenantId)
    .eq("id", attachmentId)
    .maybeSingle();
  if (row.error || !row.data) return null;
  const att = row.data as {
    id: string;
    storagePath: string;
    mime: string;
    state: string;
    contentSha256?: string | null;
    extractionStatus?: string | null;
    extraction?: Record<string, unknown> | null;
  };
  if (att.extractionStatus === "done" && att.extraction && typeof att.extraction === "object") {
    return {
      bytes: null,
      mime: att.mime,
      sha256: att.contentSha256 ?? prefetched?.sha256 ?? "",
      cachedExtraction: att.extraction,
    };
  }
  let bytes: Buffer | null =
    prefetched && prefetched.attachmentId === attachmentId ? prefetched.bytes : null;
  let mime = prefetched && prefetched.attachmentId === attachmentId ? prefetched.mime : att.mime;
  let sha256 =
    (prefetched && prefetched.attachmentId === attachmentId ? prefetched.sha256 : null) ??
    att.contentSha256 ??
    "";

  if (!bytes && att.state === "ready" && att.storagePath?.trim()) {
    const dl = await sb().storage.from(BUCKET).download(att.storagePath);
    if (!dl.error && dl.data) {
      bytes = Buffer.from(await dl.data.arrayBuffer());
      if (!sha256) sha256 = createHash("sha256").update(bytes).digest("hex");
    }
  }
  if (!mime) mime = att.mime;

  // Content-hash deduplication cache across identical re-sent images/voice clips
  if (sha256) {
    const prior = await sb()
      .from("WhatsAppInboxAttachment")
      .select("extraction")
      .eq("tenantId", tenantId)
      .eq("contentSha256", sha256)
      .eq("extractionStatus", "done")
      .not("extraction", "is", null)
      .limit(1)
      .maybeSingle();
    if (!prior.error && prior.data && typeof (prior.data as { extraction?: unknown }).extraction === "object") {
      const cachedExtraction = (prior.data as { extraction: Record<string, unknown> }).extraction;
      await sb()
        .from("WhatsAppInboxAttachment")
        .update({ contentSha256: sha256, extractionStatus: "done", extraction: cachedExtraction })
        .eq("id", attachmentId)
        .eq("tenantId", tenantId);
      return { bytes, mime, sha256, cachedExtraction };
    }
  }

  return { bytes, mime, sha256, cachedExtraction: null };
}

async function persistAttachmentExtraction(
  tenantId: string,
  attachmentId: string,
  status: "done" | "failed" | "skipped",
  extraction: Record<string, unknown> | null,
  sha256?: string,
) {
  const patch: Record<string, unknown> = { extractionStatus: status };
  if (extraction !== null) patch.extraction = extraction;
  if (sha256) patch.contentSha256 = sha256;
  await sb()
    .from("WhatsAppInboxAttachment")
    .update(patch)
    .eq("id", attachmentId)
    .eq("tenantId", tenantId)
    .then(() => undefined, () => undefined);
}

async function claimAttachmentExtraction(tenantId: string, attachmentId: string): Promise<boolean> {
  const res = await sb()
    .from("WhatsAppInboxAttachment")
    .update({ extractionStatus: "processing" })
    .eq("id", attachmentId)
    .eq("tenantId", tenantId)
    .in("extractionStatus", ["none", "failed"])
    .select("id")
    .maybeSingle();
  return !res.error && Boolean(res.data);
}

/**
 * Flags a conversation for staff when a payment receipt needs review but the AI run could not hand
 * off itself. Re-reads the live conversation so a staff takeover or manual resume that happened
 * meanwhile is never overridden.
 */
async function flagConversationForReceiptReview(
  tenantId: string,
  conversation: InboxConversationRow,
  reason: string,
) {
  try {
    const live = await sb()
      .from("WhatsAppConversation")
      .select("aiMode,needsHuman")
      .eq("id", conversation.id)
      .eq("tenantId", tenantId)
      .maybeSingle();
    const row = live.data as { aiMode?: string; needsHuman?: boolean } | null;
    if (live.error || !row || row.aiMode !== "active" || row.needsHuman) return;
    await sb().rpc("pause_whatsapp_ai", {
      p_tenant: tenantId,
      p_phone: conversation.phoneNumberId,
      p_conversation: conversation.id,
      p_actor: "system",
      p_reason: reason,
      p_event: "handoff",
    });
  } catch {
    // best-effort: the pending receipt card is still visible in the inbox
  }
}

/**
 * Extracts inbound voice notes and payment receipt images even when the AI reply run itself is
 * skipped (human_takeover) or superseded by a quick follow-up text message (stale). Uses an atomic
 * extractionStatus claim so duplicate webhooks never double-invoke Vision or STT.
 */
async function extractMediaForNonClaimedRun(args: {
  reason: "stale" | "human_takeover";
  tenantId: string;
  conversation: InboxConversationRow;
  messageRow: { id: string; payload: Record<string, unknown>; createdAt: string };
  behavior: Partial<AiBehavior>;
  inboundType: string;
  attachmentId: string | null;
  customerText: string;
  prefetchedMedia?: PrefetchedInboundMedia;
  timings: WhatsAppAiTimingsMs;
}) {
  const { reason, tenantId, conversation, messageRow, behavior, inboundType, attachmentId, customerText, prefetchedMedia, timings } = args;
  if (!attachmentId) return;

  const wantsVoice = (inboundType === "audio" || inboundType === "voice") && behavior.voiceTranscriptionEnabled !== false;
  const wantsReceipt = inboundType === "image" && (behavior.paymentReceiptMode ?? "assist_confirm") !== "off";
  if (!wantsVoice && !wantsReceipt) return;

  const claimed = await claimAttachmentExtraction(tenantId, attachmentId);
  if (!claimed) return;

  const mediaStartedAt = performance.now();
  if (wantsVoice) {
    try {
      const loaded = await loadAttachmentForExtraction(tenantId, attachmentId, prefetchedMedia);
      if (loaded?.cachedExtraction && loaded.cachedExtraction.kind === "voice_transcript" && typeof loaded.cachedExtraction.transcript === "string" && loaded.cachedExtraction.transcript.trim()) {
        const transcript = loaded.cachedExtraction.transcript.trim();
        const preferredLang = (loaded.cachedExtraction.preferredReplyLanguage === "ur" || loaded.cachedExtraction.preferredReplyLanguage === "ur-ar" || loaded.cachedExtraction.preferredReplyLanguage === "en")
          ? (loaded.cachedExtraction.preferredReplyLanguage as CustomerLanguage)
          : null;
        await patchInboundMessagePayload(tenantId, messageRow.id, messageRow.payload, {
          transcript,
          transcriptLanguage: loaded.cachedExtraction.detectedLanguage ?? null,
          preferredReplyLanguage: preferredLang ?? undefined,
        });
      } else if (loaded?.bytes) {
        const stt = await transcribeWhatsAppVoice({ tenantId, bytes: loaded.bytes, mime: loaded.mime });
        timings.providerAttempts?.push(...stt.providerAttempts);
        if (stt.ok) {
          await Promise.all([
            persistAttachmentExtraction(tenantId, attachmentId, "done", {
              kind: "voice_transcript",
              transcript: stt.transcript,
              ...(stt.rawTranscript ? { rawTranscript: stt.rawTranscript } : {}),
              detectedLanguage: stt.detectedLanguage,
              preferredReplyLanguage: stt.preferredReplyLanguage,
              provider: stt.provider,
              model: stt.model,
            }, loaded.sha256),
            patchInboundMessagePayload(tenantId, messageRow.id, messageRow.payload, {
              transcript: stt.transcript,
              transcriptLanguage: stt.detectedLanguage,
              preferredReplyLanguage: stt.preferredReplyLanguage,
            }),
          ]);
        } else {
          await persistAttachmentExtraction(tenantId, attachmentId, stt.reason === "too_small" || stt.reason === "too_large" ? "skipped" : "failed", { kind: "voice_transcript", error: stt.reason }, loaded.sha256);
        }
      } else {
        await persistAttachmentExtraction(tenantId, attachmentId, "failed", { kind: "voice_transcript", error: "attachment_unavailable" });
      }
    } catch (error) {
      console.warn(`[whatsapp-auto-reply] ${reason} voice transcription failed`, error);
      await persistAttachmentExtraction(tenantId, attachmentId, "failed", { kind: "voice_transcript", error: "exception" });
    } finally {
      timings.mediaExtraction = elapsedMs(mediaStartedAt);
    }
    return;
  }

  // Image payment receipt extraction
  // Human takeover never gets an unsolicited AI reply — surface the 1-click Confirm card instead.
  // A run superseded by a quick follow-up text ("paid") keeps the company's configured mode so
  // auto_record still works, but only while auto-reply is on and the AI is still active; `stale`
  // is also returned when auto-reply is disabled or the conversation was paused meanwhile.
  let effectiveMode: PaymentReceiptMode = "assist_confirm";
  if (reason === "stale" && behavior.paymentReceiptMode === "auto_record") {
    const [settings, live] = await Promise.all([
      sb().from("CompanyWhatsAppAiSettings").select("autoReplyEnabled").eq("tenantId", tenantId).maybeSingle(),
      sb().from("WhatsAppConversation").select("aiMode,needsHuman").eq("id", conversation.id).eq("tenantId", tenantId).maybeSingle(),
    ]);
    const liveRow = live.data as { aiMode?: string; needsHuman?: boolean } | null;
    const autoReplyOn = !settings.error && Boolean((settings.data as { autoReplyEnabled?: boolean } | null)?.autoReplyEnabled);
    if (autoReplyOn && liveRow?.aiMode === "active" && !liveRow.needsHuman) effectiveMode = "auto_record";
  }
  const autoConfidence = Number.isFinite(Number(behavior.paymentReceiptAutoConfidence))
    ? Math.max(0.5, Math.min(0.99, Number(behavior.paymentReceiptAutoConfidence)))
    : 0.9;
  let extractionPersisted = false;
  try {
    const loaded = await loadAttachmentForExtraction(tenantId, attachmentId, prefetchedMedia);
    let extracted: ExtractedPaymentProof | null = null;
    const cachedImage = parseCachedImageExtraction(loaded?.cachedExtraction);
    if (cachedImage) {
      extracted = cachedImage;
    } else if (loaded?.bytes) {
      const vision = await extractPaymentProofFromImage({
        tenantId,
        bytes: loaded.bytes,
        mime: loaded.mime,
        caption: customerText || undefined,
      });
      timings.providerAttempts?.push(...vision.providerAttempts);
      if (vision.ok) {
        extracted = vision.data;
        await persistAttachmentExtraction(
          tenantId,
          attachmentId,
          "done",
          serializeImageExtraction(vision.data, vision.provider, vision.model),
          loaded.sha256,
        );
        extractionPersisted = true;
      } else {
        await persistAttachmentExtraction(tenantId, attachmentId, vision.reason === "too_small" || vision.reason === "too_large" ? "skipped" : "failed", { kind: "image_extraction", error: vision.reason }, loaded.sha256);
      }
    } else {
      await persistAttachmentExtraction(tenantId, attachmentId, "failed", { kind: "image_extraction", error: "attachment_unavailable" });
    }

    if (extracted && extracted.kind === "payment_receipt") {
      const defaultLang = (behavior.defaultLanguage === "ur" || behavior.defaultLanguage === "ur-ar") ? behavior.defaultLanguage : "en";
      const replyLang = resolveCustomerLanguage(customerText, [], defaultLang);
      const proofOutcome = await processInboundPaymentProof({
        tenantId,
        conversationId: conversation.id,
        phoneNumberId: conversation.phoneNumberId,
        recipient: conversation.recipient,
        partyId: conversation.partyId ?? null,
        profileName: conversation.profileName,
        lastInboundAt: conversation.lastInboundAt,
        messageId: messageRow.id,
        attachmentId,
        contentSha256: loaded?.sha256 ?? "",
        caption: customerText || undefined,
        extraction: extracted,
        language: replyLang,
        mode: effectiveMode,
        confidenceThreshold: autoConfidence,
      });
      // When a superseded (stale) receipt still needs human review, flag the conversation so staff sees it.
      if (reason === "stale" && proofOutcome.action === "pending_review") {
        await flagConversationForReceiptReview(tenantId, conversation, proofOutcome.reason);
      }
    } else if (extracted && extracted.summary) {
      await patchInboundMessagePayload(tenantId, messageRow.id, messageRow.payload, {
        imageSummary: extracted.summary,
      });
    }
  } catch (error) {
    console.warn(`[whatsapp-auto-reply] ${reason} image payment proof processing failed`, error);
    // Keep a successful extraction as "done" so a retry does not pay for Vision again.
    if (!extractionPersisted) await persistAttachmentExtraction(tenantId, attachmentId, "failed", { kind: "image_extraction", error: "exception" });
  } finally {
    timings.mediaExtraction ??= elapsedMs(mediaStartedAt);
  }
}

async function patchInboundMessagePayload(
  tenantId: string,
  messageId: string,
  existingPayload: Record<string, unknown>,
  patch: Record<string, unknown>,
) {
  await sb()
    .from("WhatsAppInboxMessage")
    .update({ payload: { ...existingPayload, ...patch } })
    .eq("tenantId", tenantId)
    .eq("id", messageId);
}

export async function processWhatsAppAiRun(runId: string, prefetchedMedia?: PrefetchedInboundMedia) {
  if (!isUuid(runId)) return;
  const timings: WhatsAppAiTimingsMs = { providerAttempts: [] };
  const startedAt = performance.now();
  let acceptedAt = Date.now();
  let persistTimings = false;
  try {
    await processWhatsAppAiRunInternal(runId, timings, (value) => { acceptedAt = value; persistTimings = true; }, prefetchedMedia);
  } finally {
    if (persistTimings) {
      timings.preflight ??= elapsedMs(startedAt);
      timings.endToEnd = Math.max(0, Date.now() - acceptedAt);
      try {
        const saved = await sb().from("WhatsAppAiRun").update({ timingsMs: timings }).eq("id", runId)
          .select("tenantId,phoneNumberId,conversationId").maybeSingle();
        if (saved.error) console.warn("[whatsapp-auto-reply] timing record failed", saved.error.message);
        else if (saved.data) {
          const run = saved.data as { tenantId: string; phoneNumberId: string; conversationId: string };
          const broadcast = await sb().rpc("broadcast_whatsapp_inbox_event", {
            p_tenant: run.tenantId,
            p_phone: run.phoneNumberId,
            p_event: "ai.run.updated",
            p_payload: { conversationId: run.conversationId, runId },
          });
          if (broadcast.error) console.warn("[whatsapp-auto-reply] timing update broadcast failed", broadcast.error.message);
        }
      } catch (error) { console.warn("[whatsapp-auto-reply] timing record failed", error); }
    }
  }
}

async function processWhatsAppAiRunInternal(
  runId: string,
  timings: WhatsAppAiTimingsMs,
  onAcceptedAt: (timestamp: number) => void,
  prefetchedMedia?: PrefetchedInboundMedia,
) {
  const preflightStartedAt = performance.now();
  const run = await loadRun(runId);
  if (!run || run.status !== "received") return;
  const acceptedAt = Date.parse(String(run.createdAt));
  if (Number.isFinite(acceptedAt)) onAcceptedAt(acceptedAt);
  const tenantId = String(run.tenantId);
  // Turn the AI back on first if this conversation's needs-human clock has run out. Best effort: a failure keeps the flag as it is.
  try { check(await sb().rpc("auto_resume_stale_whatsapp_ai", { p_tenant: tenantId, p_phone: null, p_conversation: String(run.conversationId) })); }
  catch (error) { console.warn("[whatsapp-auto-reply] auto-resume check failed", error); }
  const [conversationResult, settings, connection, messageResult] = await Promise.all([
    sb().from("WhatsAppConversation").select("*").eq("tenantId", tenantId).eq("id", String(run.conversationId)).maybeSingle(),
    readWhatsAppAiSettings(tenantId),
    loadCompanyWhatsAppConnection(tenantId),
    sb().from("WhatsAppInboxMessage").select("id,payload,createdAt").eq("tenantId", tenantId).eq("id", String(run.inboundMessageId)).maybeSingle(),
  ]);
  const conversation = check(conversationResult) as InboxConversationRow | null;
  const messageRow = check(messageResult) as { id: string; payload: Record<string, unknown>; createdAt: string } | null;
  if (!conversation) { await setRun(runId, "stale", { reason: "conversation_missing" }); return; }
  if (!settings.autoReplyEnabled) { await setRun(runId, "skipped", { reason: "automation_disabled" }); return; }
  if (!connection || connection.accountSource !== "own" || connection.health !== "ready" || connection.phoneNumberId !== conversation.phoneNumberId || !connection.accessTokenEncrypted) { await setRun(runId, "skipped", { reason: "company_connection_not_ready" }); return; }
  if (!messageRow) { await setRun(runId, "stale", { reason: "inbound_missing" }); return; }
  const behavior = settings.behavior as Partial<AiBehavior>;
  const inboundType = typeof messageRow.payload.type === "string" ? messageRow.payload.type.toLowerCase() : "text";
  const attachmentId = typeof messageRow.payload.attachmentId === "string" ? messageRow.payload.attachmentId : null;
  let customerText = typeof messageRow.payload.text === "string" ? messageRow.payload.text : typeof messageRow.payload.caption === "string" ? messageRow.payload.caption : "";
  let forcedReplyLanguage: CustomerLanguage | null = null;
  const [webhookIsVerified, staffConversation, alertConversation] = await Promise.all([
    verifiedWebhook(tenantId, connection.phoneNumberId, connection.wabaId),
    isVerifiedCompanyStaff(tenantId, conversation.recipient),
    isTeamAlertConversation(tenantId, conversation.recipient),
  ]);
  if (!webhookIsVerified) { await setRun(runId, "skipped", { reason: "webhook_not_verified" }); return; }
  if (staffConversation || alertConversation) { await setRun(runId, "skipped", { reason: "team_conversation" }); return; }
  if (conversation.aiMode !== "active" || conversation.needsHuman) {
    await setRun(runId, "skipped", { reason: "human_takeover" });
    await extractMediaForNonClaimedRun({
      reason: "human_takeover",
      tenantId,
      conversation,
      messageRow,
      behavior,
      inboundType,
      attachmentId,
      customerText,
      prefetchedMedia,
      timings,
    });
    return;
  }
  if (!responseWindowOpen(conversation.lastInboundAt)) { await setRun(runId, "skipped", { reason: "reply_window_closed" }); return; }
  const claim = check(await sb().rpc("claim_whatsapp_ai_run", { p_tenant: tenantId, p_run: runId })) as { ok: boolean; reason?: string; stateVersion?: number };
  if (!claim.ok) {
    // When a quick follow-up text supersedes an inbound receipt image or voice note, still extract
    // the media so the payment proof card / voice transcript appears automatically in the inbox.
    if (claim.reason === "stale") {
      await extractMediaForNonClaimedRun({
        reason: "stale",
        tenantId,
        conversation,
        messageRow,
        behavior,
        inboundType,
        attachmentId,
        customerText,
        prefetchedMedia,
        timings,
      });
    }
    return;
  }

  // --- MULTIMEDIA EXTRACTION STAGE (Voice STT & Bank Payment Receipt Vision) ---
  // Runs after run-claim so duplicate webhook deliveries never invoke Vision/STT twice.
  if (attachmentId && (inboundType === "audio" || inboundType === "voice") && behavior.voiceTranscriptionEnabled !== false) {
    const mediaStartedAt = performance.now();
    try {
      const loaded = await loadAttachmentForExtraction(tenantId, attachmentId, prefetchedMedia);
      if (loaded?.cachedExtraction && loaded.cachedExtraction.kind === "voice_transcript" && typeof loaded.cachedExtraction.transcript === "string" && loaded.cachedExtraction.transcript.trim()) {
        const transcript = loaded.cachedExtraction.transcript.trim();
        const preferredLang = (loaded.cachedExtraction.preferredReplyLanguage === "ur" || loaded.cachedExtraction.preferredReplyLanguage === "ur-ar" || loaded.cachedExtraction.preferredReplyLanguage === "en")
          ? (loaded.cachedExtraction.preferredReplyLanguage as CustomerLanguage)
          : null;
        customerText = transcript;
        forcedReplyLanguage = preferredLang;
        await patchInboundMessagePayload(tenantId, messageRow.id, messageRow.payload, {
          transcript,
          transcriptLanguage: loaded.cachedExtraction.detectedLanguage ?? null,
          preferredReplyLanguage: preferredLang ?? undefined,
        });
      } else if (loaded?.bytes) {
        const stt = await transcribeWhatsAppVoice({ tenantId, bytes: loaded.bytes, mime: loaded.mime });
        timings.providerAttempts?.push(...stt.providerAttempts);
        if (stt.ok) {
          customerText = stt.transcript;
          forcedReplyLanguage = stt.preferredReplyLanguage;
          await Promise.all([
            persistAttachmentExtraction(tenantId, attachmentId, "done", {
              kind: "voice_transcript",
              transcript: stt.transcript,
              ...(stt.rawTranscript ? { rawTranscript: stt.rawTranscript } : {}),
              detectedLanguage: stt.detectedLanguage,
              preferredReplyLanguage: stt.preferredReplyLanguage,
              provider: stt.provider,
              model: stt.model,
            }, loaded.sha256),
            patchInboundMessagePayload(tenantId, messageRow.id, messageRow.payload, {
              transcript: stt.transcript,
              transcriptLanguage: stt.detectedLanguage,
              preferredReplyLanguage: stt.preferredReplyLanguage,
            }),
          ]);
        } else {
          await persistAttachmentExtraction(tenantId, attachmentId, stt.reason === "too_small" || stt.reason === "too_large" ? "skipped" : "failed", { kind: "voice_transcript", error: stt.reason }, loaded.sha256);
        }
      }
    } catch (error) {
      console.warn("[whatsapp-auto-reply] voice transcription failed", error);
    } finally {
      timings.mediaExtraction = elapsedMs(mediaStartedAt);
    }
  } else if (attachmentId && inboundType === "image" && (behavior.paymentReceiptMode ?? "assist_confirm") !== "off") {
    const mediaStartedAt = performance.now();
    const receiptMode: PaymentReceiptMode =
      behavior.paymentReceiptMode === "auto_record" || behavior.paymentReceiptMode === "off"
        ? behavior.paymentReceiptMode
        : "assist_confirm";
    const autoConfidence = Number.isFinite(Number(behavior.paymentReceiptAutoConfidence))
      ? Math.max(0.5, Math.min(0.99, Number(behavior.paymentReceiptAutoConfidence)))
      : 0.9;
    try {
      const loaded = await loadAttachmentForExtraction(tenantId, attachmentId, prefetchedMedia);
      let extracted: ExtractedPaymentProof | null = null;
      const cachedImage = parseCachedImageExtraction(loaded?.cachedExtraction);
      if (cachedImage) {
        extracted = cachedImage;
      } else if (loaded?.bytes) {
        const vision = await extractPaymentProofFromImage({
          tenantId,
          bytes: loaded.bytes,
          mime: loaded.mime,
          caption: customerText || undefined,
        });
        timings.providerAttempts?.push(...vision.providerAttempts);
        if (vision.ok) {
          extracted = vision.data;
          await persistAttachmentExtraction(
            tenantId,
            attachmentId,
            "done",
            serializeImageExtraction(vision.data, vision.provider, vision.model),
            loaded.sha256,
          );
        } else {
          await persistAttachmentExtraction(tenantId, attachmentId, vision.reason === "too_small" || vision.reason === "too_large" ? "skipped" : "failed", { kind: "image_extraction", error: vision.reason }, loaded.sha256);
        }
      }
      if (extracted && extracted.kind === "payment_receipt") {
        const defaultLang = (behavior.defaultLanguage === "ur" || behavior.defaultLanguage === "ur-ar") ? behavior.defaultLanguage : "en";
        const replyLang = resolveCustomerLanguage(customerText, [], defaultLang);
        const proofOutcome = await processInboundPaymentProof({
          tenantId,
          conversationId: conversation.id,
          phoneNumberId: conversation.phoneNumberId,
          recipient: conversation.recipient,
          partyId: conversation.partyId ?? null,
          profileName: conversation.profileName,
          lastInboundAt: conversation.lastInboundAt,
          messageId: messageRow.id,
          attachmentId,
          contentSha256: loaded?.sha256 ?? "",
          caption: customerText || undefined,
          extraction: extracted,
          language: replyLang,
          mode: receiptMode,
          confidenceThreshold: autoConfidence,
        });
        timings.mediaExtraction = elapsedMs(mediaStartedAt);
        timings.preflight = elapsedMs(preflightStartedAt);
        if (proofOutcome.action === "auto_recorded") {
          if (proofOutcome.replySent) timings.customerResponse = Math.max(0, Date.now() - acceptedAt);
          await setRun(runId, "answered", {
            kind: "payment_auto_recorded",
            receiptId: proofOutcome.receiptId,
            paymentId: proofOutcome.paymentId,
            paymentKind: proofOutcome.paymentKind,
            amount: proofOutcome.amount,
            remainingAfter: proofOutcome.remainingAfter,
            invoiceNo: proofOutcome.invoiceNo,
            replySent: proofOutcome.replySent,
          });
          return;
        }
        if (proofOutcome.action === "duplicate") {
          const metaStartedAt = performance.now();
          const sent = await sendCompanyMessage({
            tenantId,
            phoneNumberId: conversation.phoneNumberId,
            accessToken: await resolveAccessToken(tenantId),
            recipient: conversation.recipient,
            body: proofOutcome.replyText,
            requestId: runId,
            conversationId: conversation.id,
            source: "ai-payment-duplicate",
          });
          timings.metaSend = sent.metaDurationMs ?? elapsedMs(metaStartedAt);
          if (sent.status === "sent") timings.customerResponse = Math.max(0, Date.now() - acceptedAt);
          await setRun(runId, "answered", { kind: "payment_duplicate", receiptId: proofOutcome.receiptId });
          return;
        }
        // pending_review (assist_confirm mode OR guardrail triggered) -> hand off cleanly for 1-click Inbox confirmation.
        const committed = await handoff(
          tenantId,
          runId,
          conversation,
          proofOutcome.reason,
          "needs_person",
          extracted.confidence,
          [],
          replyLang,
          timings,
          acceptedAt,
        );
        if (!committed) {
          await setRun(runId, "stale", { reason: "handoff_state_changed" });
          // A quick follow-up text changed aiStateVersion mid-Vision; still flag needsHuman so staff sees the pending receipt.
          await flagConversationForReceiptReview(tenantId, conversation, proofOutcome.reason);
        }
        return;
      } else if (extracted && extracted.summary) {
        await patchInboundMessagePayload(tenantId, messageRow.id, messageRow.payload, {
          imageSummary: extracted.summary,
        });
        if (customerText.trim()) {
          customerText = `${customerText.trim()}\n[Image: ${extracted.summary}]`;
        }
      }
    } catch (error) {
      console.warn("[whatsapp-auto-reply] image payment proof processing failed", error);
    } finally {
      timings.mediaExtraction ??= elapsedMs(mediaStartedAt);
    }
  }
  const paymentSentAcknowledgement = isPaymentSentAcknowledgement(customerText);
  const sensitiveDocumentRequest = isSensitiveDocumentRequest(customerText);
  const isBalanceInquiry = shouldLookupCustomerBalance({
    customerMessage: customerText,
    history: [],
    behavior,
    inboundType,
  });
  const isContextualFollowUp = isContextualAmountFollowUp(customerText);
  const balanceWantsPaymentDetailsInitial = isBalanceInquiry && asksHowToPayOrBankDetails(customerText);
  // Acknowledgements, thanks, payment references, promises to pay and account questions are settled by fixed rules
  // in decideAutoReply. "?" stands in for the not-yet-loaded last reply, so a bare "yes" is never settled here.
  const settledWithoutModel = !isBalanceInquiry && isFastPathMessage(customerText, "?");
  const shouldLoadBankDetails =
    balanceWantsPaymentDetailsInitial ||
    (!isBalanceInquiry &&
      isBankOrPaymentRequest(customerText) &&
      !paymentSentAcknowledgement &&
      !sensitiveDocumentRequest &&
      !settledWithoutModel);
  const shouldLoadAccountUpfront =
    isBalanceInquiry || (shouldLoadBankDetails && mentionsOpenBalanceContext(customerText));
  const bankDetailsPromise = shouldLoadBankDetails
    ? loadCompanyBankDetails(tenantId).catch((error: unknown) => {
        console.warn("[whatsapp-auto-reply] company bank details unavailable", error);
        return "";
      })
    : Promise.resolve("");
  const openReceivablesPromise = shouldLoadAccountUpfront
    ? loadLiveCustomerAccount(tenantId, conversation)
    : Promise.resolve(undefined);
  const providerProfilesPromise =
    customerText.trim() &&
    !isBalanceInquiry &&
    !isContextualFollowUp &&
    !isBasicGreeting(customerText) &&
    !shouldLoadBankDetails &&
    !paymentSentAcknowledgement &&
    !sensitiveDocumentRequest &&
    !settledWithoutModel
      ? resolveWhatsAppAiProviders(tenantId)
          .then((profiles) => ({ profiles, error: null as unknown }))
          .catch((error: unknown) => ({ profiles: null, error }))
      : Promise.resolve({ profiles: null, error: null as unknown });
  const [recentResult, resumeResult, bankDetailsInitial, customerAccountInitial, providerProfilesResult] = await Promise.all([
    sb().from("WhatsAppInboxMessage").select("direction,payload,createdAt,status").eq("tenantId", tenantId).eq("conversationId", conversation.id).order("seq", { ascending: false }).limit(60),
    sb().from("WhatsAppConversationEvent").select("createdAt").eq("tenantId", tenantId).eq("conversationId", conversation.id).eq("eventType", "resume").order("createdAt", { ascending: false }).limit(1).maybeSingle(),
    bankDetailsPromise,
    openReceivablesPromise,
    providerProfilesPromise,
  ]);
  let bankDetails = bankDetailsInitial;
  let customerAccount = customerAccountInitial;
  const recent = check(recentResult) as Array<Record<string, unknown>>;
  const lastResume = check(resumeResult) as { createdAt: string } | null;
  const chronological = [...recent].reverse();
  const history = cleanHistory(chronological);
  const activationAt = (settings as typeof settings & { autoReplyActivatedAt?: string | null }).autoReplyActivatedAt;
  const activityAnchor = [lastResume?.createdAt, activationAt].filter((value): value is string => Boolean(value)).sort().at(-1);
  const sinceActivation = activityAnchor ? cleanHistory(chronological.filter((row) => String(row.createdAt) > activityAnchor)) : history;
  // A short "Thanks" or a captionless slip says nothing about language, so it inherits what the customer wrote recently.
  // For Urdu voice notes, forcedReplyLanguage ("ur") prefers Roman Urdu replies over Urdu Arabic script.
  const customerLanguage = forcedReplyLanguage ?? resolveCustomerLanguage(customerText, history, String((settings.behavior as Partial<AiBehavior>).defaultLanguage ?? "en"));
  const isBalanceInquiryWithHistory =
    isBalanceInquiry ||
    shouldLookupCustomerBalance({
      customerMessage: customerText,
      history: sinceActivation,
      behavior,
      inboundType,
    });
  if (isBalanceInquiryWithHistory && !shouldLoadAccountUpfront) {
    customerAccount = await loadLiveCustomerAccount(tenantId, conversation);
  }
  const balanceWantsPaymentDetails = isBalanceInquiryWithHistory && asksHowToPayOrBankDetails(customerText);
  const canUseSavedBank =
    Boolean(bankDetails.trim()) && !requestsSpecificOrAlternativePaymentChannel(customerText, bankDetails);
  const balanceNeedsKbPaymentDetails = Boolean(
    balanceWantsPaymentDetails && customerAccount?.knownCustomer && !canUseSavedBank,
  );
  const directBankReply =
    !isBalanceInquiryWithHistory &&
    canAnswerWithSavedBankDetails(customerText, bankDetails) &&
    !paymentSentAcknowledgement &&
    !sensitiveDocumentRequest &&
    !settledWithoutModel;
  const needsModel = isBalanceInquiryWithHistory
    ? balanceNeedsKbPaymentDetails
    : Boolean(customerText.trim()) &&
      !isBasicGreeting(customerText) &&
      !directBankReply &&
      !paymentSentAcknowledgement &&
      !sensitiveDocumentRequest &&
      !settledWithoutModel;
  timings.preflight = elapsedMs(preflightStartedAt);
  const embeddingProfile = { provider: settings.embeddingProvider, model: settings.embeddingModel };
  let sources: Array<{ title: string; text: string; score: number; source: KnowledgeSource }> = [];
  let generated: Awaited<ReturnType<typeof generateWhatsAppDecision>> | null = null;
  let providerFailed = Boolean(providerProfilesResult.error);
  let modelIdentifiedInquiryKind: "balance" | "due_date" | null = null;
  let modelWantsPaymentDetails = false;
  let modelBalanceLanguage: CustomerLanguage | null = null;
  try {
    if (providerProfilesResult.error) throw providerProfilesResult.error;
    if (needsModel) {
      const profiles = providerProfilesResult.profiles ?? (await resolveWhatsAppAiProviders(tenantId));
      const runKbDecision = async (queryMessage: string, queryHistory: Array<{ direction: string; text: string }>) => {
        const targetSources: Array<{ title: string; text: string; score: number; source: KnowledgeSource }> = [];
        const embeddingStartedAt = performance.now();
        let query: number[];
        try { [query] = await embedCompanyKnowledge(tenantId, embeddingProfile, [queryMessage], "RETRIEVAL_QUERY", profiles?.embedding); }
        finally { timings.embedding = (timings.embedding ?? 0) + elapsedMs(embeddingStartedAt); }
        const retrievalStartedAt = performance.now();
        try {
          const rawHits = check(await sb().rpc("match_company_knowledge", { p_tenant: tenantId, p_embedding: query, p_take: 6 })) as Array<Record<string, unknown>>;
          for (const hit of rawHits) {
            if (typeof hit.documentId !== "string" || typeof hit.revisionId !== "string" || typeof hit.chunkId !== "string" || typeof hit.title !== "string" || typeof hit.content !== "string") continue;
            const score = Number(hit.score);
            if (!Number.isFinite(score)) continue;
            const coverageThreshold = Number((settings.behavior as Partial<AiBehavior>).retrievalCoverageThreshold ?? 0.35);
            if (score < coverageThreshold) continue;
            const source = { documentId: hit.documentId, revisionId: hit.revisionId, chunkId: hit.chunkId, title: hit.title, excerpt: hit.content.slice(0, 300), score };
            targetSources.push({ title: hit.title, text: hit.content, score, source });
          }
          targetSources.splice(6);
        } finally {
          timings.retrieval = (timings.retrieval ?? 0) + elapsedMs(retrievalStartedAt);
        }
        let decision: Awaited<ReturnType<typeof generateWhatsAppDecision>> | null = null;
        if (!/^unsupported message/i.test(queryMessage)) {
          const generationStartedAt = performance.now();
          try {
            decision = await generateWhatsAppDecision(tenantId, {
              behavior: settings.behavior,
              message: queryMessage,
              history: queryHistory,
              sources: targetSources.map((source) => ({ title: source.title, text: source.text, score: source.score, chunkId: source.source.chunkId })),
              providers: profiles?.reply,
              preferredLanguage: forcedReplyLanguage ?? undefined,
            });
            timings.providerAttempts?.push(...decision.providerAttempts);
          } catch (error) {
            timings.providerAttempts = providerAttemptsFromError(error);
            throw error;
          } finally {
            timings.generation = (timings.generation ?? 0) + elapsedMs(generationStartedAt);
          }
        }
        return { decision, sources: targetSources };
      };

      const queryMessage = balanceNeedsKbPaymentDetails ? kbPaymentDetailsQuery(customerLanguage, customerText) : customerText;
      const queryHistory = balanceNeedsKbPaymentDetails ? [] : history;
      const initial = await runKbDecision(queryMessage, queryHistory);
      sources = initial.sources;
      generated = initial.decision;

      const coercedBalanceInquiry =
        generated?.action === "handoff" && isModelHandoffForBalanceInquiry(generated.reason, customerText);
      if (
        (generated?.action === "balance_inquiry" ||
          generated?.action === "due_date_inquiry" ||
          coercedBalanceInquiry) &&
        !balanceNeedsKbPaymentDetails
      ) {
        modelIdentifiedInquiryKind = generated?.action === "due_date_inquiry" ? "due_date" : "balance";
        modelWantsPaymentDetails = Boolean(generated?.wantsPaymentDetails) || asksHowToPayOrBankDetails(customerText);
        modelBalanceLanguage = generated?.language ?? null;
        if (!customerAccount) {
          customerAccount = await loadLiveCustomerAccount(tenantId, conversation);
        }
        if (modelWantsPaymentDetails && !bankDetails.trim()) {
          bankDetails = await loadCompanyBankDetails(tenantId).catch((error: unknown) => {
            console.warn("[whatsapp-auto-reply] company bank details unavailable", error);
            return "";
          });
        }
        const modelCanUseSavedBank =
          Boolean(bankDetails.trim()) && !requestsSpecificOrAlternativePaymentChannel(customerText, bankDetails);
        if (modelWantsPaymentDetails && customerAccount?.knownCustomer && !modelCanUseSavedBank) {
          const kbLang = forcedReplyLanguage ?? modelBalanceLanguage ?? customerLanguage;
          try {
            const kbResult = await runKbDecision(kbPaymentDetailsQuery(kbLang, customerText), []);
            sources = kbResult.sources;
            generated = kbResult.decision;
          } catch {
            providerFailed = true;
          }
        }
      }
    }
  } catch (error) {
    console.warn("[whatsapp-auto-reply] provider/retrieval failed", error);
    providerFailed = true;
  }
  const hits = sources.map((item) => ({ text: item.text, score: item.score, source: item.source }));
  const effectiveBankDetails =
    bankDetails.trim() && !requestsSpecificOrAlternativePaymentChannel(customerText, bankDetails)
      ? bankDetails
      : "";
  const result = decideAutoReply({
    customerMessage: customerText,
    bankDetails: (directBankReply || balanceWantsPaymentDetails || modelWantsPaymentDetails) ? effectiveBankDetails : undefined,
    customerAccount,
    history: sinceActivation,
    hits,
    confidence: generated?.confidence ?? null,
    answer: generated?.answer ?? null,
    language: isBalanceInquiryWithHistory
      ? customerLanguage
      : (forcedReplyLanguage ?? modelBalanceLanguage ?? generated?.language ?? customerLanguage),
    modelWantsHandoff: !modelIdentifiedInquiryKind && generated?.action === "handoff",
    modelWantsSkip: !modelIdentifiedInquiryKind && generated?.action === "skip",
    modelWantsAck: !modelIdentifiedInquiryKind && generated?.action === "ack",
    modelWantsClarify: generated?.action === "clarify",
    modelWantsBalanceInquiry: modelIdentifiedInquiryKind === "balance",
    modelWantsDueDateInquiry: modelIdentifiedInquiryKind === "due_date",
    modelWantsPaymentDetails,
    modelHandoffReason: generated?.reason,
    providerFailed,
    // Only a message with no readable text is "unsupported". The model's own flag no longer decides this.
    unsupported: !customerText.trim() || /^unsupported message/i.test(customerText),
    inboundType: typeof messageRow.payload.type === "string" ? messageRow.payload.type : null,
    windowOpen: responseWindowOpen(conversation.lastInboundAt),
    paused: false,
    enabled: settings.autoReplyEnabled,
    behavior: settings.behavior as Partial<AiBehavior>,
  });
  if (result.kind === "skip") { await setRun(runId, "skipped", result); return; }
  if (result.kind === "handoff") {
    const reason = result.reason || generated?.reason || "The AI needs a human to review this conversation.";
    const committed = await handoff(tenantId, runId, conversation, reason, result.code, result.confidence, result.sources, customerLanguage, timings, acceptedAt);
    if (!committed) await setRun(runId, "stale", { reason: "handoff_state_changed" });
    return;
  }
  const finalCheckStartedAt = performance.now();
  const [currentSettings, currentConnection, latest] = await Promise.all([
    readWhatsAppAiSettings(tenantId),
    loadCompanyWhatsAppConnection(tenantId),
    sb().from("WhatsAppConversation").select("*").eq("tenantId", tenantId).eq("id", conversation.id).maybeSingle().then(check),
  ]);
  if (!latest || !currentSettings.autoReplyEnabled || currentSettings.embeddingProvider !== settings.embeddingProvider || currentSettings.embeddingModel !== settings.embeddingModel || !currentConnection || currentConnection.accountSource !== "own" || currentConnection.health !== "ready" || currentConnection.phoneNumberId !== conversation.phoneNumberId || !responseWindowOpen(latest.lastInboundAt)) {
    timings.sourceRecheck = elapsedMs(finalCheckStartedAt);
    await setRun(runId, "stale", { reason: "pre_send_recheck_failed" }); return;
  }
  const [validSources, validChunks, sourceWebhookVerified] = await Promise.all([
    result.sources.length ? sb().from("CompanyKnowledgeDocument").select("id,activeRevisionId,status").eq("tenantId", tenantId).in("id", result.sources.map((item) => item.documentId)).then(check) : Promise.resolve([]),
    result.sources.length ? sb().from("CompanyKnowledgeChunk").select("id,documentId,revisionId,text").eq("tenantId", tenantId).in("id", result.sources.map((item) => item.chunkId)).then(check) : Promise.resolve([]),
    verifiedWebhook(tenantId, currentConnection.phoneNumberId, currentConnection.wabaId),
  ]) as [Array<Record<string, unknown>>, Array<Record<string, unknown>>, boolean];
  timings.sourceRecheck = elapsedMs(finalCheckStartedAt);
  if (!sourceWebhookVerified) { await setRun(runId, "stale", { reason: "pre_send_recheck_failed" }); return; }
  if (result.sources.some((source) => !validSources.some((doc) => doc.id === source.documentId && doc.activeRevisionId === source.revisionId && doc.status === "ready") || !validChunks.some((chunk) => chunk.id === source.chunkId && chunk.documentId === source.documentId && chunk.revisionId === source.revisionId && typeof chunk.text === "string" && chunk.text.slice(0, 300) === source.excerpt))) { await setRun(runId, "stale", { reason: "source_revision_changed" }); return; }
  const reservationStartedAt = performance.now();
  const reserved = check(await sb().rpc("reserve_whatsapp_ai_send", { p_tenant: tenantId, p_run: runId, p_expected_version: Number(claim.stateVersion) })) as boolean;
  timings.sendReservation = elapsedMs(reservationStartedAt);
  if (!reserved) { await setRun(runId, "stale", { reason: "reservation_lost" }); return; }
  const account = resolveCompanyWhatsAppSendingAccountFromRow(tenantId, currentConnection);
  if (account.status !== "ready") { await setRun(runId, "stale", { reason: "company_connection_not_ready" }); return; }
  const payload = {
    messaging_product: "whatsapp", to: conversation.recipient, type: "text", text: { body: result.answer },
  };
  const inserted = await sb().from("WhatsAppInboxMessage").insert({ tenantId, phoneNumberId: conversation.phoneNumberId, conversationId: conversation.id, requestId: runId, direction: "outbound", status: "sending", payload: { type: "text", text: result.answer, source: "ai", runId, sourceRefs: result.sources } }).select("id").single();
  if (inserted.error?.code === "23505") { await setRun(runId, "unconfirmed", { ...result, reason: "duplicate_request_reservation" }); return; }
  const message = check(inserted) as { id: string };
  const metaStartedAt = performance.now();
  try {
    const response = await fetch(`${WHATSAPP_GRAPH_API_BASE}/${conversation.phoneNumberId}/messages`, { method: "POST", headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000) });
    const sent = await response.json().catch(() => ({})) as { messages?: Array<{ id?: string }>; error?: { message?: string } };
    timings.metaSend = elapsedMs(metaStartedAt);
    const wamid = sent.messages?.[0]?.id;
    if (!response.ok || !wamid) {
      const definite = !response.ok && Boolean(sent.error?.message);
      await sb().from("WhatsAppInboxMessage").update({ status: definite ? "failed" : "unconfirmed", error: definite ? `Meta rejected: ${sent.error?.message ?? "request rejected"}` : "Send outcome is unconfirmed; it will not be resent automatically." }).eq("id", message.id);
      await setRun(runId, definite ? "failed" : "unconfirmed", result, definite ? sent.error?.message ?? "meta_rejected" : "send_unconfirmed");
      return;
    }
    timings.customerResponse = Math.max(0, Date.now() - acceptedAt);
    await sb().from("WhatsAppInboxMessage").update({ providerMessageId: wamid, status: "sent" }).eq("id", message.id);
    await sb().from("WhatsAppConversation").update({ preview: result.answer, lastMessageAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", conversation.id);
    await setRun(runId, "answered", result);
  } catch (error) {
    timings.metaSend = elapsedMs(metaStartedAt);
    await sb().from("WhatsAppInboxMessage").update({ status: "unconfirmed", error: "Send outcome is unconfirmed; it will not be resent automatically." }).eq("id", message.id);
    await setRun(runId, "unconfirmed", result, error instanceof Error ? error.message.slice(0, 300) : "send_unconfirmed");
  }
}

export function scheduleWhatsAppAiRun(runId: string | null | undefined) {
  if (!runId || !isUuid(runId)) return;
  after(() => meterCpu("after:whatsapp-ai-run", async () => {
    try { await processWhatsAppAiRun(runId); }
    catch (error) {
      console.error("[whatsapp-auto-reply] run failed", error);
      const run = await loadRun(runId).catch(() => null);
      if (run && run.status === "sending") {
        await sb().from("WhatsAppInboxMessage").update({ status: "unconfirmed", error: "Send processing was interrupted; the message will not be resent automatically." }).eq("tenantId", String(run.tenantId)).eq("requestId", runId).eq("status", "sending");
        await setRun(runId, "unconfirmed", run.decision ?? null, "send_processing_interrupted");
      } else if (run && (run.status === "received" || run.status === "processing")) await setRun(runId, "failed", run.decision ?? null, error instanceof Error ? error.message.slice(0, 500) : "processing_failed");
    }
  }));
}
