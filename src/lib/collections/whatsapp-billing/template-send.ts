import "server-only";

import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import type { WhatsAppSendingAccount } from "@/lib/whatsapp/company-connection-rules";
import {
  getMetaMessageTemplateDefinition,
  getMetaMessageTemplateDefinitionForWaba,
  getMetaTemplateApproval,
  getMetaTemplateApprovalForWaba,
} from "@/lib/whatsapp/meta-message-templates";
import { whatsAppSkipMessage } from "@/lib/whatsapp/platform-account";
import {
  documentPdfTemplatePreviewBody,
  getWhatsAppTemplateName,
  unsupportedPartyDocumentPlaceholder,
  WHATSAPP_PARTY_DOCUMENT_BODY,
  WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY,
} from "@/lib/whatsapp/templates";

type FetchImpl = typeof fetch;
type ReadyAccount = Extract<WhatsAppSendingAccount, { status: "ready" }>;

async function approvalFor(account: ReadyAccount, templateName: string, fetchImpl: FetchImpl) {
  if (account.source === "own" && account.wabaId) {
    return getMetaTemplateApprovalForWaba({
      templateName,
      wabaId: account.wabaId,
      accessToken: account.accessToken,
      fetchImpl,
    });
  }
  return getMetaTemplateApproval(templateName);
}

function fallbackTemplateBody(templateName: string): string {
  if (templateName === getWhatsAppTemplateName("document_pdf")) return documentPdfTemplatePreviewBody();
  return templateName === getWhatsAppTemplateName("party_document_first_notice")
    ? WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY
    : WHATSAPP_PARTY_DOCUMENT_BODY;
}

async function approvedTemplateBody(account: ReadyAccount, templateName: string, fetchImpl: FetchImpl): Promise<string> {
  const fallback = fallbackTemplateBody(templateName);
  try {
    const definition = account.source === "own" && account.wabaId
      ? await getMetaMessageTemplateDefinitionForWaba({
          templateName,
          wabaId: account.wabaId,
          accessToken: account.accessToken,
          fetchImpl,
        })
      : await getMetaMessageTemplateDefinition(templateName);
    return definition?.bodyText.trim() || fallback;
  } catch {
    return fallback;
  }
}

export function billingTemplatePlaceholderError(body: string): string | null {
  const missing = unsupportedPartyDocumentPlaceholder(body);
  return missing
    ? `The approved WhatsApp template includes {{${missing}}}, which this message cannot fill.`
    : null;
}

/**
 * Approval plus the approved body for every billing notice.
 * First Notice, Friendly reminder, and Overdue notice each send only the placeholders in that body.
 */
export async function resolveBillingTemplateSend(args: {
  tenantId: string;
  templateName: string;
  fetchImpl?: FetchImpl;
  /** Pre-resolved ready account (avoids duplicate DB reads in batch sends). */
  account?: ReadyAccount;
}): Promise<
  | { ok: true; body: string }
  | { ok: false; error: string; retryable: boolean; code: "account" | "unapproved" | "placeholder" }
> {
  const fetchImpl = args.fetchImpl ?? fetch;
  let account: ReadyAccount;
  if (args.account) {
    account = args.account;
  } else {
    const resolved = await resolveCompanyWhatsAppSendingAccount(args.tenantId);
    if (resolved.status !== "ready") {
      return { ok: false, error: whatsAppSkipMessage(resolved.reason), retryable: false, code: "account" };
    }
    account = resolved;
  }
  const templateName = args.templateName.trim() || getWhatsAppTemplateName("party_document");
  // approvalFor populates the 10-minute WABA cache, so approvedTemplateBody hits cache with zero extra HTTP call.
  const approval = await approvalFor(account, templateName, fetchImpl);
  if (approval.state !== "approved") {
    return { ok: false, error: `WhatsApp template ${templateName} is not approved yet.`, retryable: false, code: "unapproved" };
  }
  const body = await approvedTemplateBody(account, templateName, fetchImpl);
  const mismatch = billingTemplatePlaceholderError(body);
  if (mismatch) return { ok: false, error: mismatch, retryable: false, code: "placeholder" };
  return { ok: true, body };
}
