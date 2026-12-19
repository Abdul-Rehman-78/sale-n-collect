import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { BILLING_FIRST_NOTICE_NAME } from "@/lib/collections/whatsapp-billing/render";
import { loadWhatsAppNoticeGrants } from "@/lib/collections/whatsapp-billing/notice-grants";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import {
  getMetaMessageTemplateDefinition,
  getMetaMessageTemplateDefinitionForWaba,
  getMetaTemplateApproval,
  getMetaTemplateApprovalForWaba,
} from "@/lib/whatsapp/meta-message-templates";
import {
  PARTY_DOCUMENT_NOTICE_TYPES,
  WHATSAPP_PARTY_DOCUMENT_BODY,
  WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY,
  getWhatsAppTemplateName,
} from "@/lib/whatsapp/templates";
import type { PartyDocumentTemplateChoice } from "@/lib/whatsapp/party-document-send";

export const RECURRING_WHATSAPP_TEMPLATE_KEY = "recurring_whatsapp_notice";

export type RecurringWhatsAppTemplateOption = {
  /** Stored value. Equals the notice label. */
  id: string;
  label: string;
  metaTemplateName: string;
  body: string;
  approved: boolean;
};

const NOTICES: Array<{ id: string; metaKind: "party_document" | "party_document_first_notice"; fallback: string }> = [
  { id: PARTY_DOCUMENT_NOTICE_TYPES.document, metaKind: "party_document", fallback: WHATSAPP_PARTY_DOCUMENT_BODY },
  { id: BILLING_FIRST_NOTICE_NAME, metaKind: "party_document_first_notice", fallback: WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY },
  { id: PARTY_DOCUMENT_NOTICE_TYPES.friendly, metaKind: "party_document", fallback: WHATSAPP_PARTY_DOCUMENT_BODY },
  { id: PARTY_DOCUMENT_NOTICE_TYPES.overdue, metaKind: "party_document", fallback: WHATSAPP_PARTY_DOCUMENT_BODY },
];

export const DEFAULT_RECURRING_WHATSAPP_NOTICE = PARTY_DOCUMENT_NOTICE_TYPES.document;

/**
 * Notices the company can pick for recurring invoices, each marked approved or not on its WhatsApp account.
 * Only notices granted to the company (superadmin template grants) are listed.
 */
export async function listRecurringWhatsAppTemplateOptions(
  tenantId: string,
): Promise<RecurringWhatsAppTemplateOption[]> {
  const grants = await loadWhatsAppNoticeGrants(tenantId);
  const granted = NOTICES.filter((notice) => grants[notice.id] === true);
  if (!granted.length) return [];
  const account = await resolveCompanyWhatsAppSendingAccount(tenantId);
  const ownWaba = account.status === "ready" && account.source === "own" && account.wabaId ? account : null;
  const cache = new Map<string, { approved: boolean; body: string | null }>();
  async function inspect(name: string) {
    const hit = cache.get(name);
    if (hit) return hit;
    let result = { approved: false, body: null as string | null };
    try {
      if (account.status === "ready") {
        const approval = ownWaba
          ? await getMetaTemplateApprovalForWaba({ templateName: name, wabaId: ownWaba.wabaId!, accessToken: ownWaba.accessToken })
          : await getMetaTemplateApproval(name);
        const def = ownWaba
          ? await getMetaMessageTemplateDefinitionForWaba({ templateName: name, wabaId: ownWaba.wabaId!, accessToken: ownWaba.accessToken })
          : await getMetaMessageTemplateDefinition(name);
        result = { approved: approval.state === "approved", body: def?.bodyText.trim() || null };
      }
    } catch {
      /* treated as not approved */
    }
    cache.set(name, result);
    return result;
  }
  const out: RecurringWhatsAppTemplateOption[] = [];
  for (const notice of granted) {
    const metaTemplateName = getWhatsAppTemplateName(notice.metaKind);
    const info = await inspect(metaTemplateName);
    out.push({
      id: notice.id,
      label: notice.id,
      metaTemplateName,
      body: info.body ?? notice.fallback,
      approved: info.approved,
    });
  }
  return out;
}

export async function loadRecurringWhatsAppNotice(): Promise<string> {
  const stored = (await getAppSetting(RECURRING_WHATSAPP_TEMPLATE_KEY))?.trim();
  return stored && NOTICES.some((n) => n.id === stored) ? stored : DEFAULT_RECURRING_WHATSAPP_NOTICE;
}

export async function saveRecurringWhatsAppNotice(id: string): Promise<void> {
  await setAppSetting(RECURRING_WHATSAPP_TEMPLATE_KEY, id);
}

export function isRecurringWhatsAppNotice(id: string): boolean {
  return NOTICES.some((n) => n.id === id);
}

/** Lightweight summary of one notice without calling Meta Graph API. */
export function describeRecurringWhatsAppNotice(noticeId: string): {
  id: string;
  label: string;
  metaTemplateName: string;
} {
  const notice = NOTICES.find((n) => n.id === noticeId) ?? NOTICES[0];
  return {
    id: notice.id,
    label: notice.id,
    metaTemplateName: getWhatsAppTemplateName(notice.metaKind),
  };
}

/** Template choice for the send path. Undefined means the default erp_party_document Document notice. */
export function recurringTemplateChoice(noticeId: string): PartyDocumentTemplateChoice | undefined {
  const notice = NOTICES.find((n) => n.id === noticeId);
  if (!notice || noticeId === DEFAULT_RECURRING_WHATSAPP_NOTICE) return undefined;
  return {
    templateName: getWhatsAppTemplateName(notice.metaKind),
    noticeType: noticeId,
  };
}

/** Explicit template choice for every notice (including Document notice), used by collection invoice dispatch. */
export function recurringTemplateChoiceForAny(noticeId: string): PartyDocumentTemplateChoice {
  const notice = NOTICES.find((n) => n.id === noticeId) ?? NOTICES[0];
  return {
    templateName: getWhatsAppTemplateName(notice.metaKind),
    noticeType: notice.id,
  };
}
