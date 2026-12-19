import "server-only";

import { getMetaMessageTemplateDefinition } from "@/lib/whatsapp/meta-message-templates";
import { renderWhatsAppBody } from "@/lib/whatsapp/render-template-body";
import {
  buildDocumentPdfPayload,
  getWhatsAppTemplateName,
  documentPdfTemplatePreviewBody,
} from "@/lib/whatsapp/templates";

const PREVIEW_TO_E164 = "923001234567";

/** Filled WhatsApp body for UI preview — uses the approved Meta template text when available. */
export async function buildDocumentPdfWhatsAppBodyText(args: {
  templateName?: string;
  label: string;
  documentNumber: string;
  companyName: string;
  totalFormatted: string;
  filename?: string;
}): Promise<string> {
  const templateName = args.templateName ?? getWhatsAppTemplateName("document_pdf");
  const filename =
    args.filename ??
    `${(args.documentNumber.replace(/[^\w.-]+/g, "_") || "document")}.pdf`;
  const payload = buildDocumentPdfPayload({
    to: PREVIEW_TO_E164,
    templateName,
    mediaId: "preview",
    filename,
    label: args.label,
    documentNumber: args.documentNumber,
    companyName: args.companyName,
    totalFormatted: args.totalFormatted,
  });
  const meta = await getMetaMessageTemplateDefinition(templateName);
  const bodyTemplate = meta?.bodyText?.trim() || documentPdfTemplatePreviewBody();
  return renderWhatsAppBody(bodyTemplate, payload);
}
