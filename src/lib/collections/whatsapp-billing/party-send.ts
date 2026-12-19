import "server-only";
import { after } from "next/server";
import { meterCpu } from "@/lib/cpu-meter";
import type { InboxAttachmentSource } from "@/lib/whatsapp/inbox/dynamic-attachment";
import { recordBusinessSend } from "@/lib/whatsapp/inbox/record-outbound";
import { renderWhatsAppBody } from "@/lib/whatsapp/render-template-body";

import { mapWhatsAppErrorCode } from "@/lib/whatsapp/client";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import type { WhatsAppSendingAccount } from "@/lib/whatsapp/company-connection-rules";
import { whatsAppSkipMessage, WHATSAPP_GRAPH_API_BASE } from "@/lib/whatsapp/platform-account";
import {
  buildPartyDocumentPayloadFromBody,
  getWhatsAppTemplateName,
  type PartyDocumentMessageValues,
} from "@/lib/whatsapp/templates";
import { uploadWhatsAppDocument } from "@/lib/whatsapp/upload-media";
import { billingDryRunActive, providerTransportFailure } from "@/lib/collections/whatsapp-billing/provider";
import { billingTemplatePlaceholderError, resolveBillingTemplateSend } from "@/lib/collections/whatsapp-billing/template-send";

type FetchImpl = typeof fetch;
type ReadyAccount = Extract<WhatsAppSendingAccount, { status: "ready" }>;

export type BillingPartySendResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; error: string; retryable: boolean };

function dryRunId(): string {
  return `dryrun_${crypto.randomUUID()}`;
}

/**
 * Uploads the PDF and posts erp_party_document on the company or platform account.
 * WHATSAPP_BILLING_DRY_RUN skips Meta and reports a local id.
 */
export async function sendBillingPartyDocument(args: {
  tenantId: string;
  toE164: string;
  pdf: Buffer;
  filename: string;
  values: PartyDocumentMessageValues;
  /** Defaults to erp_party_document. First Notice passes erp_party_document_first_notice. */
  templateName?: string;
  /** Approved body already checked before PDF render. Skips a second template lookup. */
  templateBody?: string;
  /** Pre-resolved ready account (avoids duplicate DB reads in batch sends). */
  account?: ReadyAccount;
  attachmentSource?: InboxAttachmentSource;
  fetchImpl?: FetchImpl;
}): Promise<BillingPartySendResult> {
  if (process.env.WHATSAPP_BILLING_DRY_RUN === "true") {
    if (!billingDryRunActive()) {
      return { ok: false, error: "WhatsApp billing dry run is disabled in production.", retryable: false };
    }
    return { ok: true, providerMessageId: dryRunId() };
  }

  const fetchImpl = args.fetchImpl ?? fetch;
  let account: ReadyAccount;
  if (args.account) {
    account = args.account;
  } else {
    const resolved = await resolveCompanyWhatsAppSendingAccount(args.tenantId);
    if (resolved.status !== "ready") {
      return { ok: false, error: whatsAppSkipMessage(resolved.reason), retryable: false };
    }
    account = resolved;
  }

  const templateName = args.templateName?.trim() || getWhatsAppTemplateName("party_document");
  let templateBody = args.templateBody?.trim() ?? "";
  if (!templateBody) {
    const prepared = await resolveBillingTemplateSend({
      tenantId: args.tenantId,
      templateName,
      account,
      fetchImpl,
    });
    if (!prepared.ok) return { ok: false, error: prepared.error, retryable: prepared.retryable };
    templateBody = prepared.body;
  }
  const mismatch = billingTemplatePlaceholderError(templateBody);
  if (mismatch) return { ok: false, error: mismatch, retryable: false };

  const upload = await uploadWhatsAppDocument(args.pdf, {
    fetchImpl,
    filename: args.filename,
    accessToken: account.accessToken,
    phoneNumberId: account.phoneNumberId,
  });
  if (!upload.ok) {
    return { ok: false, error: upload.message, retryable: false };
  }

  const payload = buildPartyDocumentPayloadFromBody({
    to: args.toE164,
    templateName,
    mediaId: upload.mediaId,
    filename: args.filename,
    values: args.values,
    body: templateBody,
  });

  let response: Response;
  try {
    response = await fetchImpl(`${WHATSAPP_GRAPH_API_BASE}/${account.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${account.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    return providerTransportFailure(err);
  }

  let body: { messages?: Array<{ id?: string }>; error?: { code?: number } } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    body = {};
  }

  if (!response.ok || body.error) {
    const code = body.error?.code;
    const retryable = response.status === 429 || response.status >= 500 || code === 1 || code === 2 || code === 131000;
    return { ok: false, error: mapWhatsAppErrorCode(code ?? response.status), retryable };
  }

  const providerMessageId = body.messages?.[0]?.id?.trim();
  if (!providerMessageId) {
    return { ok: false, error: "WhatsApp did not return a message id.", retryable: true };
  }
  const recordWork = () => recordBusinessSend({
    source: account.source,
    wabaId: account.wabaId,
    accessToken: account.accessToken,
    tenantId: args.tenantId,
    phoneNumberId: account.phoneNumberId,
    to: args.toE164,
    wamid: providerMessageId,
    payload,
    // Render from the parameters actually posted to Meta, so the inbox shows what the client received.
    text: renderWhatsAppBody(templateBody, payload),
    pdf: args.pdf,
    filename: args.filename,
    mediaId: upload.mediaId,
    attachmentSource: args.attachmentSource,
  });
  try {
    after(() => meterCpu("after:billing-inbox-record", recordWork));
  } catch {
    await recordWork();
  }
  return { ok: true, providerMessageId };
}
