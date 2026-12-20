import "server-only";
import { getMetaMessageTemplateDefinitionForWaba } from "@/lib/whatsapp/meta-message-templates";
import { renderWhatsAppBody } from "@/lib/whatsapp/render-template-body";
import type { WhatsAppTemplatePayload } from "@/lib/whatsapp/templates";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { adjustCompanyFileStorageBytes } from "@/lib/storage-quota/server";
import type { InboxAttachmentSource } from "./dynamic-attachment";
import { BUCKET, type InboxPayload } from "./types";

function isMissingSourceColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42703") return true;
  // PostgREST's "could not find the 'X' column ... in the schema cache" always names the
  // column, so require that instead of matching "schema cache" alone (which an unrelated
  // error could also contain) to avoid masking real insert failures as a missing migration.
  return /\b(sourceKind|sourceRef)\b/.test(error.message ?? "");
}

/** Tracking must never change the result of an already accepted business send. */
export async function recordBusinessSend(args: {
  source: string;
  wabaId?: string | null;
  accessToken?: string;
  tenantId?: string;
  phoneNumberId: string;
  to: string;
  wamid?: string;
  payload: Record<string, unknown>;
  text: string;
  pdf?: Buffer;
  filename?: string;
  mediaId?: string;
  attachmentSource?: InboxAttachmentSource;
}) {
  // "platform" sends (the shared Amekit Sales and Collect number) are recorded too, so the company can see what it sent in a
  // send-only inbox. Replies on that number are never received, so only outbound rows exist for it.
  if ((args.source !== "own" && args.source !== "platform") || !args.tenantId || !args.wamid) return;
  try {
    const db = getSupabaseServiceRole();
    const recipient = args.to.replace(/[^0-9]/g, "");
    let text = args.text;
    if (args.wabaId && args.accessToken) {
      try {
        const template = args.payload.template as { name: string };
        const definition = await getMetaMessageTemplateDefinitionForWaba({
          templateName: template.name,
          wabaId: args.wabaId,
          accessToken: args.accessToken,
        });
        if (definition?.bodyText)
          text = renderWhatsAppBody(
            definition.bodyText,
            args.payload as unknown as WhatsAppTemplatePayload,
          );
      } catch {
        /* The accepted send still has its supplied snapshot. */
      }
    }
    const upserted = await db
      .from("WhatsAppConversation")
      .upsert(
        {
          tenantId: args.tenantId,
          phoneNumberId: args.phoneNumberId,
          recipient,
        },
        { onConflict: "tenantId,phoneNumberId,recipient" },
      )
      .select("id")
      .single();
    if (upserted.error) throw upserted.error;
    const c = upserted.data;
    if (!c) return;
    const payload: InboxPayload = {
      type: "template",
      text,
      template: args.payload.template as InboxPayload["template"],
    };
    if (args.attachmentSource) {
      const id = crypto.randomUUID();
      const filename = args.filename ?? "document.pdf";
      const inserted = await db.from("WhatsAppInboxAttachment").insert({
        id,
        tenantId: args.tenantId,
        phoneNumberId: args.phoneNumberId,
        mediaId: args.mediaId,
        storagePath: "",
        mime: "application/pdf",
        filename,
        size: 0,
        state: "ready",
        sourceKind: args.attachmentSource.kind,
        sourceRef: args.attachmentSource.ref,
      });
      if (inserted.error) {
        if (isMissingSourceColumnError(inserted.error) && args.pdf) {
          const path = `${args.tenantId}/${args.phoneNumberId}/${id}`;
          const upload = await db.storage
            .from(BUCKET)
            .upload(path, args.pdf, { contentType: "application/pdf" });
          if (upload.error) throw upload.error;
          const legacyInserted = await db.from("WhatsAppInboxAttachment").insert({
            id,
            tenantId: args.tenantId,
            phoneNumberId: args.phoneNumberId,
            mediaId: args.mediaId,
            storagePath: path,
            mime: "application/pdf",
            filename,
            size: args.pdf.length,
            state: "ready",
          });
          if (legacyInserted.error) throw legacyInserted.error;
          await adjustCompanyFileStorageBytes(args.tenantId, "whatsappMediaBytes", args.pdf.length, 1);
        } else {
          throw inserted.error;
        }
      }
      payload.attachmentId = id;
    } else if (args.pdf) {
      const id = crypto.randomUUID(),
        path = `${args.tenantId}/${args.phoneNumberId}/${id}`;
      const upload = await db.storage
        .from(BUCKET)
        .upload(path, args.pdf, { contentType: "application/pdf" });
      if (upload.error) throw upload.error;
      const inserted = await db.from("WhatsAppInboxAttachment").insert({
        id,
        tenantId: args.tenantId,
        phoneNumberId: args.phoneNumberId,
        mediaId: args.mediaId,
        storagePath: path,
        mime: "application/pdf",
        filename: args.filename ?? "document.pdf",
        size: args.pdf.length,
        state: "ready",
      });
      if (inserted.error) throw inserted.error;
      if (args.tenantId) {
        await adjustCompanyFileStorageBytes(args.tenantId, "whatsappMediaBytes", args.pdf.length, 1);
      }
      payload.attachmentId = id;
    }
    const receipt = await db
      .from("WhatsAppInboxReceipt")
      .select("status")
      .eq("tenantId", args.tenantId)
      .eq("phoneNumberId", args.phoneNumberId)
      .eq("providerMessageId", args.wamid)
      .maybeSingle();
    let knownStatus: string = receipt.data?.status ?? "sent";
    if (args.source === "platform" && !receipt.data?.status) {
      // The platform webhook is global, so a status that beat this write was only saved on the usage event.
      const usage = await db
        .from("WhatsAppApiUsageEvent")
        .select("status")
        .eq("tenantId", args.tenantId)
        .eq("providerMessageId", args.wamid)
        .maybeSingle();
      const usageStatus = (usage.data as { status?: string } | null)?.status;
      if (usageStatus && ["delivered", "read", "failed"].includes(usageStatus)) knownStatus = usageStatus;
    }
    const result = await db.from("WhatsAppInboxMessage").upsert(
      {
        tenantId: args.tenantId,
        phoneNumberId: args.phoneNumberId,
        conversationId: c.id,
        providerMessageId: args.wamid,
        direction: "outbound",
        status: knownStatus,
        payload,
      },
      {
        onConflict: "tenantId,phoneNumberId,providerMessageId",
        ignoreDuplicates: true,
      },
    );
    if (result.error) throw result.error;
    const reconciled = await db.rpc("receipt_whatsapp_inbox", {
      p_tenant: args.tenantId,
      p_phone: args.phoneNumberId,
      p_wamid: args.wamid,
      p_status: knownStatus,
    });
    if (reconciled.error) throw reconciled.error;
    // Only after the message row exists, so a failed insert never leaves a preview for a message that is not there.
    await db
      .from("WhatsAppConversation")
      .update({ preview: text, lastMessageAt: new Date().toISOString() })
      .eq("id", c.id);
  } catch {
    console.warn(
      JSON.stringify({
        event: "whatsapp_inbox_record_failed",
        tenantId: args.tenantId,
      }),
    );
  }
}
