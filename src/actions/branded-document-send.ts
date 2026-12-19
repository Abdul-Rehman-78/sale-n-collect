"use server";

import { takePrewarmedPdf } from "@/lib/document-email/pdf-prewarm";
import { composeDocumentEmailWithAi } from "@/lib/document-email/compose-ai";
import { buildTemplateContext } from "@/lib/document-email/context";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { defaultTemplateFor } from "@/lib/document-email/defaults";
import {
  buildDocumentFollowupEmailPackage,
  buildDocumentFollowupPreviewHtml,
} from "@/lib/document-email/followup-shell/build";
import type { DocumentFollowupEmailPackage } from "@/lib/document-email/followup-shell/types";
import {
  DOCUMENT_EMAIL_BRANDS,
  grantedEmailBrandIds,
  isDocumentEmailBrandId,
  type DocumentEmailBrandId,
} from "@/lib/document-email/followup-shell/theme";
import {
  omitEmptyLines,
  plainTextToEmailHtml,
  renderTemplateBodyText,
  renderTemplateHtml,
  renderTemplateString,
} from "@/lib/document-email/placeholders";
import { normalizeCcList, normalizeToList, parseRecipientList } from "@/lib/document-email/recipients";
import { partyEmailList } from "@/lib/party-emails";
import { loadCustomTemplates, loadTenantEmailSettings } from "@/lib/document-email/settings-store";
import { buildSmartEmailSubject } from "@/lib/document-email/subject";
import type { DocumentEmailDocType, TemplateContext } from "@/lib/document-email/types";
import { getAppSetting, INVOICE_LOGO_KEY, setAppSetting } from "@/lib/app-settings";
import { buildManualEmailEventKey } from "@/lib/document-email/idempotency";
import {
  loadDocumentPdfAttachment,
  sendBrandedDocumentEmailNow,
} from "@/lib/document-email/send-document-email";
import { sendDocumentWhatsApp } from "@/lib/whatsapp/send-document";
import { resolveCompanyForDocument, resolveCompanyForTenant } from "@/lib/company-context";
import { db } from "@/lib/db";
import { resolveCompanySendIdentity } from "@/lib/email/company-send-identity";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { documentViewKey } from "@/lib/permissions/document-actions";
import { INVALID_MOBILE_MESSAGE, parsePkMobile } from "@/lib/phone-pk";
import { resolveInvoiceFooter } from "@/lib/resolve-invoice-footer";
import {
  assertMessageTemplateGrant,
  getMessageTemplateGrants,
} from "@/lib/superadmin/message-template-grants";
import { currentTenantId } from "@/lib/tenant-scope";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import { getMetaTemplateApproval, getMetaTemplateApprovalForWaba } from "@/lib/whatsapp/meta-message-templates";
import type { MetaTemplateApproval } from "@/lib/superadmin/template-catalog-list";
import {
  formatPartyDocumentDate,
  formatPartyDocumentMoney,
  summarizePartyCollections,
} from "@/lib/whatsapp/party-document-rules";
import {
  documentWhatsAppTypeLabel,
  fillPartyDocumentBody,
  getWhatsAppTemplateName,
  PARTY_DOCUMENT_NOTICE_TYPES,
} from "@/lib/whatsapp/templates";
import { isDocumentWhatsAppAllowed } from "@/lib/whatsapp/send-document";
import type { Document, DocumentLine, Party } from "@/types/database";

async function requireEmailSendPermission() {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission("settings.email.send" as PermissionKey, permissions);
  return user;
}

export type BrandedDocumentSendFooterInput = {
  name: string;
  ntn: string;
  strn?: string;
  address: string;
  province: string;
  phone: string;
  landline?: string;
  logoDataUrl?: string | null;
};

export type BrandedDocumentSendFooterDraft = {
  name: string;
  ntn: string;
  strn: string;
  address: string;
  province: string;
  phone: string;
  landline: string;
  logoDataUrl: string | null;
};

export type BrandedDocumentSendDraftDto = {
  /** The client's saved addresses, comma separated (primary first). */
  to: string;
  /** The same addresses as a list, for the recipient checklist. */
  toOptions: string[];
  fromLine: string;
  replyToLine: string;
  subject: string;
  middleHtml: string;
  plainBody: string;
  previewHtml: string;
  footer: BrandedDocumentSendFooterDraft;
  defaultCc: string[];
  defaultBcc: string;
  documentNumber: string;
  partyName: string;
  emailBrand: DocumentEmailBrandId;
  emailBrands: { id: DocumentEmailBrandId; label: string }[];
  whatsapp: {
    phone: string;
    phoneValid: boolean;
    previewBody: string;
    typeAllowed: boolean;
    grantEnabled: boolean;
    templateApproved: boolean;
    typeLabel: string | null;
  };
};

export type SendBrandedDocumentEmailInput = {
  documentType: string;
  documentId: string;
  clientIdempotencyKey: string;
  mode: "html" | "plain";
  to: string;
  /** CC chosen in the dialog (pre-filled from the company default). Final: not re-added. */
  cc?: string[];
  subject: string;
  middleHtml?: string;
  bodyText?: string;
  footer: BrandedDocumentSendFooterInput;
  emailBrand?: DocumentEmailBrandId;
};

export type SendDocumentWhatsAppActionInput = {
  documentType: string;
  documentId: string;
  clientIdempotencyKey: string;
  phone: string;
};

/** After validation + package build; Agent G delivers email and writes DocumentEmailLog. */
export type BrandedDocumentEmailSendPayload = {
  eventKey: string;
  documentType: string;
  documentId: string;
  to: string;
  cc: string;
  ccExplicit: boolean;
  bcc: string;
  fromLogEmail: string;
  mode: "html" | "plain";
  emailPackage: DocumentFollowupEmailPackage;
  clientIdempotencyKey: string;
};

/** After validation; Agent G calls sendDocumentWhatsApp and handles idempotency. */
export type DocumentWhatsAppSendPayload = {
  eventKey: string;
  documentType: string;
  documentId: string;
  phoneE164: string;
  clientIdempotencyKey: string;
};

export type BrandedSendActionResult =
  | { ok: true; message: string; payload?: BrandedDocumentEmailSendPayload | DocumentWhatsAppSendPayload }
  | { ok: false; message: string };

const WHATSAPP_SEND_IDEM_PREFIX = "document_whatsapp_manual_v1:";

async function readWhatsAppIdempotentSend(
  eventKey: string,
): Promise<BrandedSendActionResult | null> {
  const raw = (await getAppSetting(`${WHATSAPP_SEND_IDEM_PREFIX}${eventKey}`))?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as BrandedSendActionResult;
    if (typeof parsed.ok === "boolean" && typeof parsed.message === "string") {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

async function storeWhatsAppIdempotentSend(
  eventKey: string,
  result: BrandedSendActionResult,
): Promise<void> {
  await setAppSetting(`${WHATSAPP_SEND_IDEM_PREFIX}${eventKey}`, JSON.stringify(result));
}

const DOCUMENT_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SendDocumentRecord = Document & { lines: DocumentLine[] };

function isDocumentUuid(ref: string): boolean {
  return DOCUMENT_UUID_RE.test(ref);
}

async function readDocumentWithLines(where: { id: string }): Promise<SendDocumentRecord | null> {
  const doc = (await db.document.findUnique({
    where,
    include: { lines: true },
  })) as (Document & { lines?: DocumentLine[] }) | null;
  if (!doc) return null;
  return { ...doc, lines: doc.lines ?? [] };
}

/** One document read. UUID ids skip the number probe and omit FBR logs. */
async function loadSendDocument(
  documentType: string,
  documentId: string,
): Promise<SendDocumentRecord | null> {
  const { permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey(documentType), permissions);
  const ref = decodeURIComponent(documentId.trim());
  if (isDocumentUuid(ref)) {
    const byId = await readDocumentWithLines({ id: ref });
    if (!byId || byId.type !== documentType) return null;
    return byId;
  }

  const byNumber = (await db.document.findMany({
    where: { type: documentType, number: ref },
    take: 1,
    include: { lines: true },
  })) as Array<Document & { lines?: DocumentLine[] }>;
  const numbered = byNumber[0];
  if (numbered) return { ...numbered, lines: numbered.lines ?? [] };

  const byId = await readDocumentWithLines({ id: ref });
  if (!byId || byId.type !== documentType) return null;
  return byId;
}

async function loadDocumentMergeContext(documentType: string, documentId: string) {
  const doc = await loadSendDocument(documentType, documentId);
  if (!doc) throw new Error("Document not found.");
  const [company, party, settings] = await Promise.all([
    resolveCompanyForDocument(doc),
    doc.partyId ? db.party.findFirst({ where: { id: doc.partyId } }) : Promise.resolve(null),
    loadTenantEmailSettings(),
  ]);
  if (!company) throw new Error("Company not found.");
  const ctx = buildTemplateContext({
    company,
    party,
    doc,
    lines: doc.lines,
    signature: settings.signature || company.name,
    bankDetails: settings.bankDetails,
  });
  return { doc, company, party, ctx, settings };
}

function renderFollowupDraftCopy(input: {
  documentType: string;
  doc: Pick<Document, "number" | "poNo" | "deliveryChallanNo">;
  party: Pick<Party, "email" | "additionalEmails"> | null;
  ctx: TemplateContext;
  custom: Awaited<ReturnType<typeof loadCustomTemplates>>;
}) {
  const base =
    input.custom[input.documentType] ??
    defaultTemplateFor(input.documentType as DocumentEmailDocType);
  const subjectFromTemplate = omitEmptyLines(renderTemplateString(base.subject, input.ctx));
  const subject =
    input.documentType === "sale_invoice" || input.documentType === "sale_invoice_nontax"
      ? buildSmartEmailSubject(input.ctx, input.doc)
      : subjectFromTemplate;
  const bodyText = omitEmptyLines(renderTemplateBodyText(base.bodyText, input.ctx));
  const htmlTemplate = base.bodyHtml.replace(/\{\{items_table\}\}/g, input.ctx.items_table ?? "");
  const renderedHtml = renderTemplateHtml(htmlTemplate, input.ctx);
  const bodyHtml = renderedHtml.includes("<table") ? renderedHtml : plainTextToEmailHtml(bodyText);
  return {
    to: partyEmailList(input.party).join(", "),
    toOptions: partyEmailList(input.party),
    subject,
    bodyHtml,
    bodyText,
  };
}

async function loadPrintLogoDataUrl(): Promise<string | null> {
  const raw = (await getAppSetting(INVOICE_LOGO_KEY))?.trim() ?? "";
  if (!raw) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);/i.test(raw)) return raw;
  return null;
}

function footerInputToSnapshot(footer: BrandedDocumentSendFooterInput) {
  return {
    name: footer.name.trim(),
    ntn: footer.ntn.trim(),
    strn: footer.strn?.trim() || undefined,
    address: footer.address.trim(),
    province: footer.province.trim(),
    phone: footer.phone.trim(),
    landline: footer.landline?.trim() || undefined,
    logoBytes: null as Buffer | null,
  };
}

async function resolveGrantedEmailBrand(
  tenantId: string,
  requested?: string | null,
): Promise<DocumentEmailBrandId> {
  const grants = await getMessageTemplateGrants(tenantId);
  const allowed = grantedEmailBrandIds(grants);
  if (!allowed.length) {
    throw new Error("This email template is not enabled for your company.");
  }
  if (requested) {
    if (!isDocumentEmailBrandId(requested) || !allowed.includes(requested)) {
      throw new Error("This email template is not enabled for your company.");
    }
    return requested;
  }
  return allowed[0];
}

const APPROVAL_LOOKUP_TIMEOUT_MS = 1500;

async function resolveApprovalBounded(
  promise: Promise<MetaTemplateApproval>,
): Promise<MetaTemplateApproval> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => ({ state: "pending" as const })),
      new Promise<MetaTemplateApproval>((resolve) => {
        timer = setTimeout(() => resolve({ state: "pending" as const }), APPROVAL_LOOKUP_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getBrandedDocumentSendDraft(
  documentType: string,
  documentId: string,
): Promise<BrandedDocumentSendDraftDto> {
  await requireEmailSendPermission();
  const tenantId = await currentTenantId();
  if (!tenantId) throw new Error("No company context.");

  const templateName = getWhatsAppTemplateName("party_document");
  const accountAndApprovalPromise = resolveCompanyWhatsAppSendingAccount(tenantId).then(
    async (account) => {
      const approval = await resolveApprovalBounded(
        account.status === "ready" && account.source === "own" && account.wabaId
          ? getMetaTemplateApprovalForWaba({
              templateName,
              wabaId: account.wabaId,
              accessToken: account.accessToken,
            })
          : account.status === "ready"
            ? getMetaTemplateApproval(templateName)
            : Promise.resolve({ state: "pending" as const }),
      );
      return { account, approval };
    },
  );

  const [grants, doc, company, logoDataUrl, settings, custom, { account, approval }, receivables] = await Promise.all([
    getMessageTemplateGrants(tenantId),
    loadSendDocument(documentType, documentId),
    resolveCompanyForTenant(tenantId),
    loadPrintLogoDataUrl(),
    loadTenantEmailSettings(),
    loadCustomTemplates(),
    accountAndApprovalPromise,
    db.receivable.findMany({
      where: { tenantId, deletedAt: null, status: { notIn: ["paid", "written_off"] } },
      select: "partyId,partyName,dueDate,amountTotal,amountPaid,status,deletedAt",
    }),
  ]);

  const emailBrandIds = grantedEmailBrandIds(grants);
  if (!emailBrandIds.length) {
    throw new Error("This email template is not enabled for your company.");
  }
  if (!doc) throw new Error("Document not found.");
  if (!company) throw new Error("Company not found.");
  const emailBrand = emailBrandIds[0];

  const [party, invoiceFooter, identity] = await Promise.all([
    doc.partyId ? db.party.findFirst({ where: { id: doc.partyId } }) : Promise.resolve(null),
    resolveInvoiceFooter(company),
    // Same identity the gateway applies to the send, so the preview shows the real From and Reply-To.
    resolveCompanySendIdentity({ tenantId, companyName: company.name }),
  ]);
  const collections = summarizePartyCollections({
    partyId: party?.id ?? doc.partyId ?? "",
    partyName: party?.name ?? "",
    receivables,
  });

  const ctx = buildTemplateContext({
    company,
    party,
    doc,
    lines: doc.lines,
    signature: settings.signature || company.name,
    bankDetails: settings.bankDetails,
  });
  const base = renderFollowupDraftCopy({
    documentType,
    doc,
    party,
    ctx,
    custom,
  });

  const footerDraft: BrandedDocumentSendFooterDraft = {
    name: company.name?.trim() ?? "",
    ntn: company.ntn?.trim() ?? "",
    strn: company.strn?.trim() ?? "",
    address: company.address?.trim() ?? "",
    province: company.province?.trim() ?? "",
    phone: company.phone?.trim() ?? invoiceFooter.phone?.trim() ?? "",
    landline: invoiceFooter.landline?.trim() ?? "",
    logoDataUrl,
  };

  const middleHtml = base.bodyHtml.includes("<")
    ? base.bodyHtml
    : plainTextToEmailHtml(base.bodyText);
  const footerSnapshot = footerInputToSnapshot(footerDraft);
  const typeLabel = documentWhatsAppTypeLabel(documentType);
  const whatsappPreviewBody = typeLabel
    ? fillPartyDocumentBody({
        partyName: party?.name ?? "",
        partyKind: party?.kind === "vendor" ? "vendor" : "customer",
        noticeType: PARTY_DOCUMENT_NOTICE_TYPES.document,
        documentLabel: typeLabel,
        documentNumber: doc.number,
        documentDate: formatPartyDocumentDate(doc.date),
        companyName: company.name ?? "",
        totalAmount: formatPartyDocumentMoney(documentPayableAmount(doc)),
        dueDate: collections.dueDate,
        balanceAmount: collections.balanceAmount,
      })
    : "";

  const previewHtml = await buildDocumentFollowupPreviewHtml({
    subject: base.subject,
    middleHtml,
    mergeContext: ctx,
    footer: footerSnapshot,
    logoOverrideBytes: logoDataUrl,
    brand: emailBrand,
  });

  const partyPhone = party?.phone?.trim() ?? "";
  const parsedPhone = partyPhone ? parsePkMobile(partyPhone) : null;
  const phoneValid =
    parsedPhone?.ok === true && parsedPhone.blank === false && Boolean(parsedPhone.e164);

  return {
    to: base.to,
    toOptions: base.toOptions,
    fromLine: identity.fromLine,
    replyToLine: identity.replyTo,
    subject: base.subject,
    middleHtml,
    plainBody: base.bodyText,
    previewHtml,
    footer: footerDraft,
    defaultCc: parseRecipientList(settings.defaultCc ?? ""),
    defaultBcc: settings.defaultBcc ?? "",
    documentNumber: doc.number,
    partyName: party?.name ?? "",
    emailBrand,
    emailBrands: emailBrandIds.map((id) => ({ id, label: DOCUMENT_EMAIL_BRANDS[id].label })),
    whatsapp: {
      phone: partyPhone,
      phoneValid,
      previewBody: whatsappPreviewBody,
      typeAllowed: isDocumentWhatsAppAllowed(documentType),
      grantEnabled: grants.includes("document-whatsapp"),
      templateApproved: approval.state === "approved",
      typeLabel,
    },
  };
}

export async function refreshBrandedDocumentSendPreview(input: {
  documentType: string;
  documentId: string;
  subject: string;
  middleHtml: string;
  footer: BrandedDocumentSendFooterInput;
  emailBrand?: DocumentEmailBrandId;
}): Promise<{ previewHtml: string }> {
  await requireEmailSendPermission();
  const tenantId = await currentTenantId();
  if (!tenantId) throw new Error("No company context.");
  const emailBrand = await resolveGrantedEmailBrand(tenantId, input.emailBrand);

  const { ctx } = await loadDocumentMergeContext(input.documentType, input.documentId);
  const footerSnapshot = footerInputToSnapshot(input.footer);
  const logoOverride = input.footer.logoDataUrl?.trim() || null;

  const previewHtml = await buildDocumentFollowupPreviewHtml({
    subject: input.subject,
    middleHtml: input.middleHtml,
    mergeContext: ctx,
    footer: footerSnapshot,
    logoOverrideBytes: logoOverride,
    brand: emailBrand,
  });

  return { previewHtml };
}

export async function enhanceBrandedDocumentEmailWithAi(
  documentType: string,
  documentId: string,
  currentSubject: string,
  currentMiddleHtml: string,
): Promise<{ subject: string; middleHtml: string }> {
  await requireEmailSendPermission();
  const tenantId = await currentTenantId();
  if (!tenantId) throw new Error("No company context.");
  await resolveGrantedEmailBrand(tenantId);

  const { doc, party } = await loadDocumentMergeContext(documentType, documentId);
  const plainMiddle = currentMiddleHtml.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim();

  const enhanced = await composeDocumentEmailWithAi({
    tenantId,
    documentSummary: `${documentType} ${doc.number} to ${party?.name ?? ""}`,
    draftSubject: currentSubject,
    draftBody: plainMiddle || currentSubject,
  });

  if (!enhanced) {
    return { subject: currentSubject, middleHtml: currentMiddleHtml };
  }

  const middleHtml = enhanced.bodyText.includes("<")
    ? enhanced.bodyText
    : plainTextToEmailHtml(enhanced.bodyText);

  return { subject: enhanced.subject, middleHtml };
}

export async function sendBrandedDocumentEmail(
  input: SendBrandedDocumentEmailInput,
): Promise<BrandedSendActionResult> {
  const session = await requireEmailSendPermission();
  const tenantId = await currentTenantId();
  if (!tenantId) throw new Error("No company context.");

  const key = input.clientIdempotencyKey?.trim();
  if (!key) {
    return { ok: false, message: "Missing send idempotency key." };
  }
  const toChecked = normalizeToList(input.to);
  if (!toChecked.ok) {
    return { ok: false, message: toChecked.message };
  }
  const ccChecked = input.cc ? normalizeCcList(input.cc, toChecked.to) : null;
  if (ccChecked && !ccChecked.ok) {
    return { ok: false, message: ccChecked.message };
  }

  let emailBrand: DocumentEmailBrandId;
  let doc: Awaited<ReturnType<typeof loadSendDocument>>;
  let party: Awaited<ReturnType<typeof loadDocumentMergeContext>>["party"];
  let ctx: ReturnType<typeof buildTemplateContext>;
  let settings: Awaited<ReturnType<typeof loadTenantEmailSettings>>;
  try {
    const [brand, merge] = await Promise.all([
      resolveGrantedEmailBrand(tenantId, input.emailBrand),
      loadDocumentMergeContext(input.documentType, input.documentId),
    ]);
    emailBrand = brand;
    ({ doc, party, ctx, settings } = merge);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Template not enabled." };
  }

  const footerSnapshot = footerInputToSnapshot(input.footer);
  const logoOverride = input.footer.logoDataUrl?.trim() || null;
  const partyName = party?.name ?? "";

  const identity = await resolveCompanySendIdentity({ tenantId });

  let emailPackage: DocumentFollowupEmailPackage;
  let pdfAttachment: { filename: string; content: Buffer } | null;
  try {
    const [pkg, pdf] = await Promise.all([
      buildDocumentFollowupEmailPackage({
        mode: input.mode,
        subject: input.subject,
        middleHtml: input.mode === "html" ? input.middleHtml ?? "" : undefined,
        bodyText: input.mode === "plain" ? input.bodyText ?? "" : undefined,
        mergeContext: ctx,
        footer: footerSnapshot,
        logoOverrideBytes: logoOverride,
        brand: emailBrand,
      }),
      takePrewarmedPdf(tenantId, input.documentType, doc as { id: string; updatedAt?: string | null })
        .then((ready) => ready ?? loadDocumentPdfAttachment(input.documentType, doc, partyName))
        .catch(() => null),
    ]);
    emailPackage = pkg;
    pdfAttachment = pdf;
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Could not build email.",
    };
  }

  const payload: BrandedDocumentEmailSendPayload = {
    eventKey: buildManualEmailEventKey(session.id, key),
    documentType: input.documentType,
    documentId: input.documentId,
    to: toChecked.to.join(", "),
    // A dialog that sent a CC list owns it (even an empty one). Older clients get the default.
    cc: ccChecked ? ccChecked.cc.join(", ") : settings.defaultCc ?? "",
    ccExplicit: Boolean(ccChecked),
    bcc: settings.defaultBcc ?? "",
    fromLogEmail: identity.from,
    mode: input.mode,
    emailPackage,
    clientIdempotencyKey: key,
  };

  const delivery = await sendBrandedDocumentEmailNow({
    tenantId,
    userId: session.id,
    eventKey: payload.eventKey,
    documentType: payload.documentType,
    documentId: payload.documentId,
    to: payload.to,
    cc: payload.cc,
    ccExplicit: payload.ccExplicit,
    bcc: payload.bcc,
    fromLogEmail: payload.fromLogEmail,
    emailPackage: payload.emailPackage,
    preload: {
      doc: { id: doc.id, number: doc.number, partyId: doc.partyId },
      partyName,
      settings,
      ...(pdfAttachment ? { pdfAttachment } : {}),
    },
  });

  return delivery.ok
    ? { ok: true, message: delivery.message }
    : { ok: false, message: delivery.message };
}

export async function sendDocumentWhatsAppAction(
  input: SendDocumentWhatsAppActionInput,
): Promise<BrandedSendActionResult> {
  const session = await requireEmailSendPermission();
  const tenantId = await currentTenantId();
  if (!tenantId) throw new Error("No company context.");

  const key = input.clientIdempotencyKey?.trim();
  if (!key) {
    return { ok: false, message: "Missing send idempotency key." };
  }

  if (!isDocumentWhatsAppAllowed(input.documentType)) {
    return { ok: false, message: "WhatsApp is not available for this document type." };
  }

  try {
    await assertMessageTemplateGrant(tenantId, "document-whatsapp");
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "WhatsApp template not enabled." };
  }

  const parsed = parsePkMobile(input.phone.trim());
  if (parsed.ok !== true || parsed.blank || !parsed.e164) {
    const message = parsed.ok === false ? parsed.message : INVALID_MOBILE_MESSAGE;
    return { ok: false, message };
  }

  const payload: DocumentWhatsAppSendPayload = {
    eventKey: buildManualEmailEventKey(session.id, key),
    documentType: input.documentType,
    documentId: input.documentId,
    phoneE164: parsed.e164,
    clientIdempotencyKey: key,
  };

  const cached = await readWhatsAppIdempotentSend(payload.eventKey);
  if (cached) {
    return cached;
  }

  const waResult = await sendDocumentWhatsApp({
    actor: session.name || session.email || undefined,
    createdBy: session.id,
    tenantId,
    documentType: payload.documentType,
    documentId: payload.documentId,
    phone: payload.phoneE164,
  });

  const actionResult: BrandedSendActionResult = waResult.ok
    ? { ok: true, message: "WhatsApp message sent." }
    : { ok: false, message: waResult.message };

  if (waResult.ok) {
    await storeWhatsAppIdempotentSend(payload.eventKey, actionResult);
  }

  return actionResult;
}
