import { renderBackupBillSampleHtml, renderRentalBillSampleHtml } from "@/lib/invoice-templates/utility-bill/sample";
import { validateTemplateDraft, type TemplateDraftDefinition } from "./template-draft";
import { resolveAppUrl } from "@/lib/app-url";
import {
  DEFAULT_TEMPLATE_SAMPLE,
  TEMPLATE_CATALOG,
  catalogTemplateLanguage,
  resolveDocumentTemplateSample,
  type MetaTemplateApproval,
  type TemplateId,
  type TemplatePreview,
  type TemplatePreviewSample,
  type WhatsAppButtonPreview,
} from "@/lib/superadmin/template-catalog-list";
import { buildOnboardingWelcomeEmailContent } from "@/lib/email/send-onboarding-welcome";
import { buildInvitationEmailContent } from "@/lib/email/send-invitation";
import { buildPasswordChangedEmailContent, buildPasswordResetOtpEmailContent } from "@/lib/email/send-password-reset";
import { buildSignupOtpEmailContent } from "@/lib/email/send-signup-otp";
import {
  buildDocumentPdfPayload,
  buildPartyDocumentFirstNoticePayload,
  buildPartyDocumentPayload,
  buildAiHandoffPayload,
  buildFiscalizeReviewDecidedPayload,
  buildFiscalizeReviewRequestedPayload,
  buildInvitePayload,
  buildPasswordChangedPayload,
  buildSignupOtpPayload,
  buildWelcomePayload,
  getWhatsAppTemplateName,
  documentPdfTemplatePreviewBody,
  WHATSAPP_PARTY_DOCUMENT_BODY,
  WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY,
  WHATSAPP_AI_HANDOFF_BODY,
  WHATSAPP_PAYMENT_THANKS_BODY,
  WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY,
  WHATSAPP_PAYMENT_THANKS_BODY_UR,
  WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY_UR,
  WHATSAPP_FISCALIZE_REVIEW_REQUESTED_BODY,
  WHATSAPP_FISCALIZE_REVIEW_DECIDED_BODY,
  buildPaymentThanksPayload,
  type WhatsAppTemplateKind,
  type WhatsAppTemplatePayload,
} from "@/lib/whatsapp/templates";
import { renderWhatsAppBody } from "@/lib/whatsapp/render-template-body";

export { renderWhatsAppBody } from "@/lib/whatsapp/render-template-body";
import { getMetaMessageTemplateDefinition, getMetaTemplateApproval, getMetaTemplateApprovals } from "@/lib/whatsapp/meta-message-templates";
import {
  buildDocumentFollowupCatalogEmailPreview,
  buildCompanyDocumentMessagePreviews,
} from "@/lib/superadmin/document-template-preview";
import { renderFbrTaxInvoicePreviewHtml } from "@/lib/superadmin/fbr-invoice-preview-html";
import { wrapTransactionalEmailHtml } from "@/lib/email/layout";
import { loadCompanyMailDefaults } from "@/lib/email-center/company-defaults";
import { lakeCityBillLogoDataUrl } from "@/lib/document-email/bill-email";
import { buildLakeCityBillEmailHtml } from "@/lib/document-email/lake-city-bill-shell";
import {
  getCanonicalSeedTemplate,
  TEMPLATE_ID_TO_COLLECTION_STRUCTURE_ID,
} from "@/lib/templates/catalog";
import { plainTextToHtmlBody, renderTemplateString } from "@/lib/templates/placeholders";
import { getPlatformTemplate, resolveEffectiveTemplate, resolvePlatformEmailCopy } from "@/lib/templates/service";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import { collectionFlyerDocument } from "@/lib/collections/flyer-sheet";
import { systemTemplateById, type CollectionTemplateLayout } from "@/lib/collections/templates";
import {
  COLLECTIONS_TEMPLATE_CUSTOM_KEY,
  readCollectionCustomizationStore,
} from "@/lib/collections/template-customization";
import { collectionCompanyBankDetails } from "@/lib/collections/company-bank-details";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { getCollectionFlyerGrant } from "@/lib/superadmin/collection-flyer-grants";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { db } from "@/lib/db";
import { runUnscoped } from "@/lib/tenant-scope";
import {
  COMPANY_LANDLINE_KEY,
  INVOICE_FBR_PLACEMENT_KEY,
  INVOICE_FOOTER_KEY,
  INVOICE_LOGO_KEY,
  INVOICE_LOGO_POSITION_KEY,
  INVOICE_LOGO_SIZE_KEY,
  INVOICE_PRINT_OPTIONS_KEY,
} from "@/lib/app-settings";
import {
  parseFbrBlockAlign,
  parseInvoiceFooter,
  parseLogoPosition,
  parseLogoSize,
  parsePrintFormatSettings,
} from "@/lib/print-format-editor";

/**
 * Server-side previews for superadmin templates. Previews use the same builders as the senders.
 */

export * from "@/lib/superadmin/template-catalog-list";

/** Fixed preview values, so previews are stable. Test sends generate a fresh code instead. */
const PREVIEW_CODE = "482913";
const PREVIEW_EXPIRES_AT = "2026-10-16T12:30:00.000Z";
const PREVIEW_PHONE_E164 = "923001234567";

/** Body text used for the WhatsApp preview. Named `{{key}}` or positional `{{1}}` placeholders. */
const WHATSAPP_BODY: Record<string, string> = {
  salesflow_auth: "{{1}} is your verification code. For your security, do not share this code with anyone.",
  jadeedx_invite:
    "You have been invited to join {{company_name}} as {{role}} on JadeedX ERP. Tap the button below to accept and set up your account.",
  erp_password_changed:
    "Hello {{user_name}}, the password for your {{company_name}} JadeedX ERP account was updated. If this was not you, contact your administrator.",
  erp_welcome:
    "Hi {{user_name}}, welcome to {{company_name}} on JadeedX ERP. Next step: {{next_step}} We are glad to have you.",
  erp_document_pdf: documentPdfTemplatePreviewBody(),
  erp_party_document: WHATSAPP_PARTY_DOCUMENT_BODY,
  erp_party_document_first_notice: WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY,
  erp_ai_handoff: WHATSAPP_AI_HANDOFF_BODY,
  erp_payment_thanks: WHATSAPP_PAYMENT_THANKS_BODY,
  erp_payment_thanks_partial: WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY,
  erp_payment_thanks_ur: WHATSAPP_PAYMENT_THANKS_BODY_UR,
  erp_payment_thanks_partial_ur: WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY_UR,
  erp_fiscalize_review_requested: WHATSAPP_FISCALIZE_REVIEW_REQUESTED_BODY,
  erp_fiscalize_review_decided: WHATSAPP_FISCALIZE_REVIEW_DECIDED_BODY,
};

type ButtonComponent = {
  type: "button";
  sub_type: "copy_code" | "url";
  parameters: Array<{ type: string; text?: string; coupon_code?: string }>;
};

function whatsappButtons(payload: WhatsAppTemplatePayload, urlLabel: string): WhatsAppButtonPreview[] {
  const buttons: WhatsAppButtonPreview[] = [];
  for (const c of payload.template.components) {
    if (c.type !== "button") continue;
    const button = c as unknown as ButtonComponent;
    const param = button.parameters[0];
    const authCopyCode = payload.template.name === "salesflow_auth" && button.sub_type === "url";
    if (button.sub_type === "copy_code" || authCopyCode) {
      buttons.push({ kind: "copy_code", label: "Copy code", value: param?.coupon_code ?? param?.text ?? "" });
    } else {
      buttons.push({ kind: "url", label: urlLabel, value: param?.text ?? "" });
    }
  }
  return buttons;
}

function mergeWhatsAppButtons(
  metaButtons: WhatsAppButtonPreview[],
  payloadButtons: WhatsAppButtonPreview[],
): WhatsAppButtonPreview[] {
  if (metaButtons.length === 0) return payloadButtons;
  return metaButtons.map((meta, index) => {
    const fromPayload = payloadButtons[index];
    if (meta.kind === "copy_code" && fromPayload?.kind === "copy_code") {
      return { ...meta, value: fromPayload.value };
    }
    if (meta.kind === "url" && fromPayload?.kind === "url") {
      return { ...meta, value: fromPayload.value };
    }
    return meta;
  });
}

const WA_TEMPLATE_KIND_BY_ID: Record<string, WhatsAppTemplateKind> = {
  wa_signup_otp: "signup_otp",
  wa_invite: "invite",
  wa_password_reset_otp: "password_reset_otp",
  wa_password_changed: "password_changed",
  wa_welcome: "welcome",
  wa_document_pdf: "document_pdf",
  wa_party_document: "party_document",
  wa_party_document_first_notice: "party_document_first_notice",
  wa_ai_handoff: "ai_handoff",
  wa_payment_thanks: "payment_thanks",
  wa_payment_thanks_partial: "payment_thanks_partial",
  wa_payment_thanks_ur: "payment_thanks",
  wa_payment_thanks_partial_ur: "payment_thanks_partial",
  wa_fiscalize_review_requested: "fiscalize_review_requested",
  wa_fiscalize_review_decided: "fiscalize_review_decided",
};

/** Meta approval state for each WhatsApp row in the superadmin catalog. */
export async function getWhatsAppCatalogApprovals(): Promise<Partial<Record<TemplateId, MetaTemplateApproval>>> {
  const out: Partial<Record<TemplateId, MetaTemplateApproval>> = {};
  const approvals = await getMetaTemplateApprovals(Object.values(WA_TEMPLATE_KIND_BY_ID).map((kind) => getWhatsAppTemplateName(kind)));
  await Promise.all(
    TEMPLATE_CATALOG.map(async (entry) => {
      if (entry.channel !== "whatsapp") return;
      const kind = WA_TEMPLATE_KIND_BY_ID[entry.id];
      if (!kind) return;
      const name = getWhatsAppTemplateName(kind);
      const language = catalogTemplateLanguage(entry.id);
      if (language) {
        // A name lookup falls back to another language, so accept only the translation itself.
        const translated = await getMetaTemplateApproval(name, language);
        out[entry.id] = translated.language?.toLowerCase().startsWith(language) ? translated : { state: "not_found" };
      } else {
        out[entry.id] = approvals[name];
      }
    }),
  );
  return out;
}

async function whatsappPreview(
  payload: WhatsAppTemplatePayload,
  bodyKey: keyof typeof WHATSAPP_BODY,
  urlLabel = "Open link",
): Promise<TemplatePreview> {
  const requestedLang = payload.template.language.code.toLowerCase().replace("_", "-");
  const langMatches = (actual: string | undefined) => {
    if (!actual) return false;
    const norm = actual.toLowerCase().replace("_", "-");
    return norm === requestedLang || norm.startsWith(`${requestedLang}-`);
  };
  const [rawMeta, rawApproval] = await Promise.all([
    getMetaMessageTemplateDefinition(payload.template.name, payload.template.language.code),
    getMetaTemplateApproval(payload.template.name, payload.template.language.code),
  ]);
  // Name lookups can fall back to another language; keep Meta data only when it matches the requested language.
  const meta = rawMeta && langMatches(rawMeta.language) ? rawMeta : null;
  const metaApproval: MetaTemplateApproval =
    rawApproval.state === "unconfigured" || langMatches(rawApproval.language)
      ? rawApproval
      : { state: "not_found" };
  const payloadButtons = whatsappButtons(payload, urlLabel);
  const bodyTemplate = meta?.bodyText ?? WHATSAPP_BODY[bodyKey];

  return {
    channel: "whatsapp",
    templateName: payload.template.name,
    bodyText: renderWhatsAppBody(bodyTemplate, payload),
    buttons: mergeWhatsAppButtons(meta?.buttons ?? [], payloadButtons),
    bodySource: meta ? "meta" : "fallback",
    metaApproval,
  };
}

/** Builds the preview for one template from the sample values (and optional tenant context). */
export async function buildTemplatePreview(
  id: TemplateId,
  sample: TemplatePreviewSample = DEFAULT_TEMPLATE_SAMPLE,
  options?: { tenantId?: string | null; draftDefinition?: TemplateDraftDefinition },
): Promise<TemplatePreview> {
  const tenantId = options?.tenantId?.trim() || null;
  const draft = options?.draftDefinition ? validateTemplateDraft(id, options.draftDefinition, Boolean(tenantId)) : undefined;
  async function platformCopy(templateId: string, vars: Record<string, string | number> = {}) {
    const saved = await resolvePlatformEmailCopy(templateId, vars);
    return { ...saved,
      ...(draft?.subject !== undefined ? { subject: draft.subject.trim() ? renderTemplateString(draft.subject, vars) : undefined } : {}),
      ...(draft?.headline !== undefined ? { headline: draft.headline.trim() ? renderTemplateString(draft.headline, vars) : undefined } : {}),
    };
  }
  const tenantCompany = tenantId
    ? await resolveCompanyForTenant(tenantId).catch(() => null)
    : null;
  const companyName =
    tenantCompany?.name?.trim() || sample.companyName.trim() || "your company";
  const name = sample.name.trim() || "there";
  const signInUrl = `${resolveAppUrl()}/login`;
  const acceptUrl = `${resolveAppUrl()}/accept-invitation/sample-token`;

  switch (id) {
    case "email_signup_otp": {
      const override = await platformCopy(id, { code: PREVIEW_CODE });
      return { channel: "email", ...buildSignupOtpEmailContent(PREVIEW_CODE, override) };
    }
    case "email_invitation": {
      const override = await platformCopy(id, {
        company_name: companyName,
        accept_url: acceptUrl,
        expires_at: PREVIEW_EXPIRES_AT,
        role: sample.role,
      });
      return {
        channel: "email",
        ...buildInvitationEmailContent({ companyName, acceptUrl, expiresAt: PREVIEW_EXPIRES_AT, override }),
      };
    }
    case "email_password_reset_otp": {
      const override = await platformCopy(id, {
        code: PREVIEW_CODE,
        expires_in_minutes: 10,
      });
      return {
        channel: "email",
        ...buildPasswordResetOtpEmailContent({ code: PREVIEW_CODE, expiresInMinutes: 10, override }),
      };
    }
    case "email_password_changed": {
      const override = await platformCopy(id, { sign_in_url: signInUrl });
      return { channel: "email", ...buildPasswordChangedEmailContent({ signInUrl, override }) };
    }
    case "email_welcome": {
      const override = await platformCopy(id, {
        name,
        company_name: companyName,
        sign_in_url: signInUrl,
      });
      return {
        channel: "email",
        ...buildOnboardingWelcomeEmailContent({ name, companyName, signInUrl, override }),
      };
    }
    case "email_welcome_pending": {
      const override = await platformCopy(id, {
        name,
        company_name: companyName,
        sign_in_url: signInUrl,
      });
      return {
        channel: "email",
        ...buildOnboardingWelcomeEmailContent({ name, companyName, pendingApproval: true, signInUrl, override }),
      };
    }
    case "email_document_followup":
    case "email_document_followup_isp": {
      const brand = id === "email_document_followup_isp" ? "isp" : undefined;
      if (tenantId && tenantCompany) {
        const [logoRow, landlineRow] = await Promise.all([
          runUnscoped(() =>
            db.appSetting.findFirst({ where: { tenantId, key: INVOICE_LOGO_KEY } }),
          ),
          runUnscoped(() =>
            db.appSetting.findFirst({ where: { tenantId, key: COMPANY_LANDLINE_KEY } }),
          ),
        ]);
        const grantKey =
          id === "email_document_followup_isp" ? "document-followup-isp" : "document-followup";
        const orgPreviews = await buildCompanyDocumentMessagePreviews(
          {
            name: tenantCompany.name,
            ntn: tenantCompany.ntn,
            strn: tenantCompany.strn,
            address: tenantCompany.address,
            province: tenantCompany.province ?? "",
            phone: tenantCompany.phone,
            landline: landlineRow?.value ?? "",
            logoDataUrl: logoRow?.value ?? null,
          },
          [grantKey],
        );
        const subject =
          id === "email_document_followup_isp"
            ? orgPreviews.ispEmailPreviewSubject
            : orgPreviews.emailPreviewSubject;
        const html =
          id === "email_document_followup_isp"
            ? orgPreviews.ispEmailPreviewHtml
            : orgPreviews.emailPreviewHtml;
        if (subject && html) {
          const fallback = await buildDocumentFollowupCatalogEmailPreview(
            { ...sample, partyOrCompanyName: tenantCompany.name },
            logoRow?.value || undefined,
            brand,
          );
          return { channel: "email", subject, html, text: fallback.text };
        }
      }
      return {
        channel: "email",
        ...(await buildDocumentFollowupCatalogEmailPreview(sample, undefined, brand)),
      };
    }
    case "wa_signup_otp":
      return await whatsappPreview(
        buildSignupOtpPayload({
          to: PREVIEW_PHONE_E164,
          code: PREVIEW_CODE,
          templateName: getWhatsAppTemplateName("signup_otp"),
        }),
        "salesflow_auth",
      );
    case "wa_password_reset_otp":
      return await whatsappPreview(
        buildSignupOtpPayload({
          to: PREVIEW_PHONE_E164,
          code: PREVIEW_CODE,
          templateName: getWhatsAppTemplateName("password_reset_otp"),
        }),
        "salesflow_auth",
      );
    case "wa_invite":
      return await whatsappPreview(
        buildInvitePayload({
          to: PREVIEW_PHONE_E164,
          companyName,
          role: sample.role,
          token: "sample-token",
          templateName: getWhatsAppTemplateName("invite"),
        }),
        "jadeedx_invite",
        "Accept invitation",
      );
    case "wa_password_changed":
      return await whatsappPreview(
        buildPasswordChangedPayload({
          to: PREVIEW_PHONE_E164,
          name,
          companyName,
          templateName: getWhatsAppTemplateName("password_changed"),
        }),
        "erp_password_changed",
      );
    case "wa_welcome":
      return await whatsappPreview(
        buildWelcomePayload({
          to: PREVIEW_PHONE_E164,
          name,
          companyName,
          templateName: getWhatsAppTemplateName("welcome"),
        }),
        "erp_welcome",
      );
    case "wa_document_pdf": {
      const doc = resolveDocumentTemplateSample(sample);
      const effectiveCompany = tenantCompany?.name?.trim() || doc.partyOrCompanyName;
      const filename = `${doc.documentNumber.replace(/[^\w.-]+/g, "_") || "document"}.pdf`;
      const preview = await whatsappPreview(
        buildDocumentPdfPayload({
          to: PREVIEW_PHONE_E164,
          templateName: getWhatsAppTemplateName("document_pdf"),
          mediaId: "preview",
          filename,
          label: "Tax invoice",
          documentNumber: doc.documentNumber,
          companyName: effectiveCompany,
          totalFormatted: doc.totalFormatted,
        }),
        "erp_document_pdf",
      );
      if (preview.channel !== "whatsapp") return preview;
      return { ...preview, documentFileName: filename };
    }
    case "wa_party_document": {
      const filename = "SI-0024.pdf";
      const preview = await whatsappPreview(
        buildPartyDocumentPayload({
          to: PREVIEW_PHONE_E164,
          templateName: getWhatsAppTemplateName("party_document"),
          mediaId: "preview",
          filename,
          values: {
            partyName: sample.partyOrCompanyName?.trim() || "Acme Traders",
            partyKind: "customer",
            documentLabel: "Tax invoice",
            documentNumber: sample.documentNumber?.trim() || "SI-0024",
            documentDate: "22 Oct 2026",
            companyName: tenantCompany?.name?.trim() || "JadeedX",
            totalAmount: sample.totalFormatted?.trim() || "PKR 125,000",
            dueDate: "31 Oct 2026",
            balanceAmount: "PKR 80,000",
          },
        }),
        "erp_party_document",
      );
      if (preview.channel !== "whatsapp") return preview;
      return { ...preview, documentFileName: filename };
    }
    case "wa_party_document_first_notice": {
      const filename = "SI-0024.pdf";
      const preview = await whatsappPreview(
        buildPartyDocumentFirstNoticePayload({
          to: PREVIEW_PHONE_E164,
          templateName: getWhatsAppTemplateName("party_document_first_notice"),
          mediaId: "preview",
          filename,
          values: {
            partyName: sample.partyOrCompanyName?.trim() || "Acme Traders",
            partyKind: "customer",
            documentLabel: "Tax invoice",
            documentNumber: sample.documentNumber?.trim() || "SI-0024",
            documentDate: "22 Oct 2026",
            companyName: tenantCompany?.name?.trim() || "JadeedX",
            totalAmount: sample.totalFormatted?.trim() || "PKR 125,000",
            dueDate: "22 Nov 2026",
            balanceAmount: sample.totalFormatted?.trim() || "PKR 125,000",
          },
        }),
        "erp_party_document_first_notice",
      );
      if (preview.channel !== "whatsapp") return preview;
      return { ...preview, documentFileName: filename };
    }
    case "wa_payment_thanks":
    case "wa_payment_thanks_partial":
    case "wa_payment_thanks_ur":
    case "wa_payment_thanks_partial_ur": {
      const variant = id.startsWith("wa_payment_thanks_partial") ? "partial" : "full";
      const urdu = id.endsWith("_ur");
      return await whatsappPreview(
        buildPaymentThanksPayload({
          to: PREVIEW_PHONE_E164,
          templateName: getWhatsAppTemplateName(variant === "partial" ? "payment_thanks_partial" : "payment_thanks"),
          amount: variant === "partial" ? 3000 : 5000,
          customerName: sample.partyOrCompanyName?.trim() || "Acme Traders",
          invoiceNo: "COL-0399",
          remainingBalance: variant === "partial" ? 2000 : 0,
          variant,
          language: urdu ? "ur" : "en",
        }),
        (variant === "partial" ? "erp_payment_thanks_partial" : "erp_payment_thanks") + (urdu ? "_ur" : "") as keyof typeof WHATSAPP_BODY,
      );
    }
    case "wa_ai_handoff":
      return await whatsappPreview(
        buildAiHandoffPayload({
          to: PREVIEW_PHONE_E164,
          templateName: getWhatsAppTemplateName("ai_handoff"),
          contactName: name,
          customerName: "Acme customer",
          reason: "The customer asked for a person to help.",
          conversationId: "preview",
        }),
        "erp_ai_handoff",
      );
    case "wa_fiscalize_review_requested":
      return await whatsappPreview(
        buildFiscalizeReviewRequestedPayload({
          to: PREVIEW_PHONE_E164,
          templateName: getWhatsAppTemplateName("fiscalize_review_requested"),
          requesterName: name,
          invoiceNumber: "SI-0024",
          companyName: tenantCompany?.name?.trim() || companyName,
          approvalId: "preview",
        }),
        "erp_fiscalize_review_requested",
      );
    case "wa_fiscalize_review_decided":
      return await whatsappPreview(
        buildFiscalizeReviewDecidedPayload({
          to: PREVIEW_PHONE_E164,
          templateName: getWhatsAppTemplateName("fiscalize_review_decided"),
          deciderName: name,
          decision: "approve",
          invoiceNumber: "SI-0024",
          decisionNote: "",
          approvalId: "preview",
        }),
        "erp_fiscalize_review_decided",
      );
    case "col_wa_invoice_dispatch": {
      const doc = resolveDocumentTemplateSample(sample);
      const effectiveCompany = tenantCompany?.name?.trim() || companyName;
      const resolved = tenantId
        ? await resolveEffectiveTemplate(tenantId, id).catch(() => null)
        : null;
      const tpl = resolved?.template ?? (await getPlatformTemplate(id)) ?? getCanonicalSeedTemplate(id);
      const def = { ...(resolved?.effectiveDefinition ?? tpl?.definition ?? {}), ...draft } as Record<string, unknown>;
      const rawBody =
        typeof def.bodyText === "string" && def.bodyText.trim()
          ? def.bodyText
          : `Assalam-o-Alaikum {{party_name}},\n\nPlease find attached invoice {{invoice_no}} for {{amount_due}} (Due: {{due_date}}).\n\nThank you,\n${effectiveCompany}`;
      const bodyText = renderTemplateString(rawBody, {
        party_name: doc.partyOrCompanyName,
        client_name: doc.partyOrCompanyName,
        invoice_no: doc.documentNumber,
        invoice_number: doc.documentNumber,
        amount_due: doc.totalFormatted,
        total_amount: doc.totalFormatted,
        due_date: "26 Nov 2026",
        company_name: effectiveCompany,
      });
      return {
        channel: "whatsapp",
        templateName: "col_wa_invoice_dispatch",
        bodyText,
        buttons: [],
        bodySource: "fallback",
        metaApproval: { state: "unconfigured" },
        documentFileName: `${doc.documentNumber.replace(/[^\w.-]+/g, "_") || "invoice"}.pdf`,
      };
    }
    case "doc_email_bill_electricity":
    case "doc_email_bill_rental": {
      const bill = await buildBillEmailPreview(id, sample, tenantId, tenantCompany?.name, draft);
      return { channel: "email", ...bill };
    }
    case "doc_email_sale_invoice":
    case "doc_email_sale_invoice_nontax":
    case "doc_email_sale_quotation":
    case "doc_email_sale_order":
    case "doc_email_delivery_challan":
    case "doc_email_credit_note":
    case "doc_email_debit_note":
    case "doc_email_payment_reminder":
    case "doc_email_payment_receipt":
    case "doc_email_purchase_order":
    case "doc_email_purchase_invoice":
    case "col_email_first_notice":
    case "col_email_friendly_reminder":
    case "col_email_overdue_notice":
    case "col_email_final_notice":
    case "col_email_invoice_dispatch":
      return await buildCentralEmailPreview(id, sample, tenantId, tenantCompany?.name, draft);
    case "inv_fbr_rental_bill":
      return {
        channel: "invoice",
        title: "Monthly Rental Bill",
        description: "Monthly rent bill for tenants, printed from the designed template bundle.",
        moduleLabel: "Sales Invoices",
        html: renderRentalBillSampleHtml(),
      };
    case "inv_fbr_backup_generation_bill":
      return {
        channel: "invoice",
        title: "Backup Generation Bill",
        description: "Backup generation bill for tenants, printed as three copies (customer, bank and office) from the designed template bundle.",
        moduleLabel: "Sales Invoices",
        html: renderBackupBillSampleHtml(),
      };
    case "inv_fbr_tax_standard":
    case "inv_col_standard":
    case "inv_col_payment_request":
    case "inv_col_statement":
    case "inv_col_reminder":
    case "inv_col_proforma":
    case "inv_col_quotation":
    case "inv_col_claim":
    case "inv_col_flyer_mab":
    case "bank_stmt_lakecity_mall_hbl":
      return await buildCentralInvoicePreview(id, sample, tenantId, draft, tenantCompany);
  }
}

/**
 * The Lake City bill email for the superadmin preview and test send. The preview shows the logo as a data
 * URL; a test send passes `logoSrc: "cid:..."` and attaches the logo.
 */
export async function buildBillEmailPreview(
  id: "doc_email_bill_electricity" | "doc_email_bill_rental",
  sample: TemplatePreviewSample,
  tenantId?: string | null,
  tenantCompanyName?: string | null,
  draft?: TemplateDraftDefinition,
  logoSrc?: string,
): Promise<{ subject: string; text: string; html: string }> {
  const doc = resolveDocumentTemplateSample(sample);
  const companyName = tenantCompanyName?.trim() || sample.companyName.trim() || "Lake City Management (Pvt) Ltd";
  const resolved = tenantId ? await resolveEffectiveTemplate(tenantId, id).catch(() => null) : null;
  const tpl = resolved?.template ?? (await getPlatformTemplate(id)) ?? getCanonicalSeedTemplate(id);
  const def = { ...(resolved?.effectiveDefinition ?? tpl?.definition ?? {}), ...draft } as Record<string, unknown>;
  const seed = getCanonicalSeedTemplate(id)?.definition as Record<string, unknown> | undefined;
  const rawSubject = typeof def.subject === "string" && def.subject.trim() ? def.subject : String(seed?.subject ?? "");
  const rawBodyText =
    typeof def.bodyText === "string" && def.bodyText.trim() ? def.bodyText : String(seed?.bodyText ?? "");

  const vars: Record<string, string> = {
    party_name: doc.partyOrCompanyName,
    invoice_number: doc.documentNumber,
    doc_date: "12 Dec 2026",
    total_amount: doc.totalFormatted,
    bill_month: "Nov 2026",
    company_name: companyName,
    // The company's saved signature when a company is selected; a sample on the platform view.
    signature: tenantId
      ? ((await loadCompanyMailDefaults(tenantId).catch(() => null))?.signature ?? "")
      : "Billing section\nLake City Management(Pvt)Ltd\n0300-0000000",
  };
  const subject = renderTemplateString(rawSubject, vars);
  const text = renderTemplateString(rawBodyText, vars);
  const html = buildLakeCityBillEmailHtml({
    bodyText: text,
    logoSrc: logoSrc ?? (await lakeCityBillLogoDataUrl()),
    preheader: subject,
  });
  return { subject, text, html };
}

async function buildCentralEmailPreview(
  id: TemplateId,
  sample: TemplatePreviewSample,
  tenantId?: string | null,
  tenantCompanyName?: string | null,
  draft?: TemplateDraftDefinition,
): Promise<TemplatePreview> {
  const doc = resolveDocumentTemplateSample(sample);
  const companyName = tenantCompanyName?.trim() || sample.companyName.trim() || "JadeedX Traders";
  const resolved = tenantId
    ? await resolveEffectiveTemplate(tenantId, id).catch(() => null)
    : null;
  const tpl = resolved?.template ?? (await getPlatformTemplate(id)) ?? getCanonicalSeedTemplate(id);
  const def = { ...(resolved?.effectiveDefinition ?? tpl?.definition ?? {}), ...draft } as Record<string, unknown>;
  const rawSubject =
    typeof def.subject === "string" && def.subject.trim()
      ? def.subject
      : `Document {{invoice_number}} – {{company_name}}`;
  const rawBodyText =
    typeof def.bodyText === "string" && def.bodyText.trim()
      ? def.bodyText
      : `Dear {{party_name}},\n\nPlease find attached {{invoice_number}} for {{total_amount}}.\n\nRegards,\n{{company_name}}`;

  const savedBank = tenantId ? await loadCompanyBankDetails(tenantId).catch(() => "") : "";

  const vars: Record<string, string> = {
    party_name: doc.partyOrCompanyName,
    client_name: doc.partyOrCompanyName,
    invoice_number: doc.documentNumber,
    invoice_no: doc.documentNumber,
    doc_number: doc.documentNumber,
    doc_date: "12 Nov 2026",
    due_date: "26 Nov 2026",
    days_overdue: "7",
    currency: "PKR",
    total_amount: doc.totalFormatted,
    amount_due: doc.totalFormatted,
    company_name: companyName,
    description: "Annual Maintenance & Consulting Services",
    project_ref: "PRJ-2026-08",
    items_table: "• Industrial Air Handler Unit (Qty: 2) — PKR 1,250,000",
    bank_details: savedBank.trim() || "Bank: [Your Bank Name] | IBAN: [Your IBAN]",
    signature: `Best regards,\n${companyName} Accounts Team`,
  };

  const subject = renderTemplateString(rawSubject, vars);
  const text = renderTemplateString(rawBodyText, vars);
  const bodyHtml = `<div style="font-size:15px;line-height:1.65;color:#1b241f;">${plainTextToHtmlBody(text)}</div>`;
  const html = wrapTransactionalEmailHtml({
    title: subject,
    preheader: subject,
    headline: tpl?.name ?? "Document Notification",
    bodyHtml,
  });

  return { channel: "email", subject, text, html };
}

function sampleCollectionLinesForStructure(
  structureId: string,
  fallbackTotalNumber: number,
): { description: string; qty: number; rate: number; amount: number }[] {
  if (structureId === "statement" || structureId === "summary") {
    return [
      { description: "RCV-2026-0004 · October retainer", qty: 1, rate: 85000, amount: 85000 },
      { description: "RCV-2026-0009 · Site visit & audit", qty: 1, rate: 22000, amount: 22000 },
      { description: "RCV-2026-0011 · Compliance filing", qty: 1, rate: 14500, amount: 14500 },
    ];
  }
  if (structureId === "reminder" || structureId === "final_notice") {
    const amt = fallbackTotalNumber > 0 ? fallbackTotalNumber : 120000;
    return [{ description: "Overdue balance on invoice COL-2026-0007", qty: 1, rate: amt, amount: amt }];
  }
  if (structureId === "claim") {
    return [{ description: "October field expense & travel claim", qty: 1, rate: 18500, amount: 18500 }];
  }
  if (structureId === "proforma") {
    return [
      { description: "Proposed ERP implementation phase 1", qty: 1, rate: 150000, amount: 150000 },
      { description: "On-site team training (days)", qty: 2, rate: 25000, amount: 50000 },
    ];
  }
  if (structureId === "payment_request") {
    const amt = fallbackTotalNumber > 0 ? fallbackTotalNumber : 175000;
    return [{ description: "Amount due on open receivables", qty: 1, rate: amt, amount: amt }];
  }
  return [
    { description: "Professional advisory & tax compliance services", qty: 2, rate: 75000, amount: 150000 },
    { description: "Annual corporate regulatory filing", qty: 1, rate: 45000, amount: 45000 },
  ];
}

function bankStatementTemplatePreviewHtml(): string {
  const cell = "padding:6px 10px;border-bottom:1px solid #e5e5e5;font:13px system-ui,sans-serif;";
  const head = `${cell}background:#f4f4f1;font-weight:600;text-align:left;`;
  const right = `${cell}text-align:right;`;
  const headRight = `${head}text-align:right;`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>LAKECITY_MALL_HBL</title></head><body style="margin:0">
<div style="padding:16px;font:13px system-ui,sans-serif;color:#1b241f">
<p style="margin:0 0 10px">Collected = <b>Cr</b>, Paid out = <b>Dr</b>. The client is read from the description (numbers and bank words ignored).</p>
<table style="border-collapse:collapse;width:100%">
<tr><th style="${head}">Date</th><th style="${head}">Description</th><th style="${headRight}">Collected</th><th style="${headRight}">Paid out</th><th style="${headRight}">Balance</th></tr>
<tr><td style="${cell}">12 May 2026</td><td style="${cell}">IBFT CR … STYLISH ASSOCIATE SMC PVT LTD</td><td style="${right}">123,194.00</td><td style="${right}"></td><td style="${right}">123,194.00</td></tr>
<tr><td style="${cell}">12 May 2026</td><td style="${cell}">RAAST P2P … AL-NASAR TRADER</td><td style="${right}">120,079.00</td><td style="${right}"></td><td style="${right}">243,273.00</td></tr>
<tr><td style="${cell}">13 May 2026</td><td style="${cell}">Utility bill</td><td style="${right}"></td><td style="${right}">3,273.00</td><td style="${right}">240,000.00</td></tr>
</table></div></body></html>`;
}

async function buildCentralInvoicePreview(
  id: TemplateId,
  sample: TemplatePreviewSample,
  tenantId?: string | null,
  draft?: TemplateDraftDefinition,
  tenantCompany?: Awaited<ReturnType<typeof resolveCompanyForTenant>> | null,
): Promise<TemplatePreview> {
  const doc = resolveDocumentTemplateSample(sample);
  const resolved = tenantId
    ? await resolveEffectiveTemplate(tenantId, id).catch(() => null)
    : null;
  const tpl = resolved?.template ?? (await getPlatformTemplate(id)) ?? getCanonicalSeedTemplate(id);
  const def = { ...(resolved?.effectiveDefinition ?? tpl?.definition ?? {}), ...draft } as Record<string, unknown>;
  const customHeading =
    typeof def.heading === "string" && def.heading.trim() ? def.heading.trim() : undefined;
  const customAccent =
    typeof def.accentColor === "string" && def.accentColor.trim() ? def.accentColor.trim() : undefined;

  // 0. Bank statement layout: shows how the bank's columns are read.
  if (id === "bank_stmt_lakecity_mall_hbl") {
    return {
      channel: "invoice",
      title: tpl?.name ?? "LAKECITY_MALL_HBL",
      description: tpl?.description ?? "",
      moduleLabel: "Bank Statements",
      html: bankStatementTemplatePreviewHtml(),
    };
  }

  // 1. Page-2 Flyer: MAB Tax & Corporate Consultants
  if (id === "inv_col_flyer_mab") {
    const flyerHtml = collectionFlyerDocument("mab-consultancy") ?? "";
    return {
      channel: "invoice",
      title: tpl?.name ?? "MAB Tax & Corporate Consultants Flyer (Page 2)",
      description: tpl?.description ?? "",
      moduleLabel: "Collections Flyers",
      html: flyerHtml,
    };
  }

  // 2. Standard FBR Tax Invoice (Production DocumentPrintView layout + invoice-print.css)
  if (id === "inv_fbr_tax_standard") {
    const defPrintOpts = {
      showPoNo: typeof def.showPoNumber === "boolean" ? def.showPoNumber : true,
      showDeliveryChallanNo: typeof def.showDeliveryChallan === "boolean" ? def.showDeliveryChallan : true,
      showNotes: typeof def.showNotes === "boolean" ? def.showNotes : true,
      showSellerAddress: typeof def.showSellerAddress === "boolean" ? def.showSellerAddress : true,
      showBuyerAddress: typeof def.showBuyerAddress === "boolean" ? def.showBuyerAddress : true,
      showNtn: true,
      showStrn: typeof def.showSellerStrn === "boolean" ? def.showSellerStrn : true,
      showLineSalesTax: true,
      showLineFurtherTax: true,
    };
    let logoUrl: string | null = null;
    let logoPosition = parseLogoPosition(typeof def.logoPosition === "string" ? def.logoPosition : null);
    let logoSize = parseLogoSize(def.logoSize !== undefined ? String(def.logoSize) : null);
    let fbrAlign = parseFbrBlockAlign(
      typeof def.fbrAlign === "string"
        ? def.fbrAlign
        : typeof def.fbrPosition === "string"
          ? def.fbrPosition
          : null,
    );
    let printOptions = defPrintOpts;
    let notesLabel =
      typeof def.notesLabel === "string" && def.notesLabel.trim()
        ? def.notesLabel.trim()
        : parsePrintFormatSettings(null).notesLabel;
    let footer = null;
    let landline = "";

    if (tenantId) {
      const rows = await runUnscoped(() => db.appSetting.findMany({ where: { tenantId, key: { in: [INVOICE_LOGO_KEY, INVOICE_LOGO_POSITION_KEY, INVOICE_LOGO_SIZE_KEY, INVOICE_FBR_PLACEMENT_KEY, INVOICE_PRINT_OPTIONS_KEY, INVOICE_FOOTER_KEY, COMPANY_LANDLINE_KEY] } }, select: "key,value" }));
      const setting = (key: string) => rows.find((row) => row.key === key);
      const [logoRow, posRow, sizeRow, fbrRow, optRow, footerRow, landlineRow] = [INVOICE_LOGO_KEY, INVOICE_LOGO_POSITION_KEY, INVOICE_LOGO_SIZE_KEY, INVOICE_FBR_PLACEMENT_KEY, INVOICE_PRINT_OPTIONS_KEY, INVOICE_FOOTER_KEY, COMPANY_LANDLINE_KEY].map(setting);
      logoUrl = logoRow?.value ?? null;
      if (posRow?.value) logoPosition = parseLogoPosition(posRow.value);
      if (sizeRow?.value) logoSize = parseLogoSize(sizeRow.value);
      if (fbrRow?.value) fbrAlign = parseFbrBlockAlign(fbrRow.value);
      if (optRow?.value) {
        const parsedOpts = parsePrintFormatSettings(optRow.value);
        printOptions = parsedOpts.options;
        notesLabel = parsedOpts.notesLabel;
      }
      landline = landlineRow?.value ?? "";
      if (tenantCompany) {
        footer = parseInvoiceFooter(footerRow?.value ?? null, {
          address: tenantCompany.address,
          email: tenantCompany.email || "",
          phone: tenantCompany.phone,
          landline,
          notes: "",
        });
      }
    }

    const html = await renderFbrTaxInvoicePreviewHtml({
      company: tenantCompany
        ? tenantCompany
        : sample.companyName.trim()
          ? {
              id: "sample",
              tenantId: "sample",
              name: sample.companyName.trim(),
              ntn: "1234567-8",
              strn: "3277876123456",
              address: "Plot 14, S.I.T.E., Karachi",
              province: "Sindh",
              phone: "021-111-667-667",
              email: "accounts@jadeedx.com",
              posId: "",
              active: true,
            }
          : null,
      landline,
      documentNumber: doc.documentNumber,
      partyName: doc.partyOrCompanyName,
      headingOverride: customHeading,
      logoUrl,
      logoPosition,
      logoSize,
      fbrAlign,
      notesLabel,
      printOptions,
      footer,
    });

    return {
      channel: "invoice",
      title: `${tpl?.name ?? "Standard FBR Tax Invoice"} (${doc.documentNumber})`,
      description: tpl?.description ?? "",
      moduleLabel: "Sales & FBR",
      html,
    };
  }

  // 3. Collections Invoice Structures (renderCollectionInvoiceHtml)
  const rawStructureId = TEMPLATE_ID_TO_COLLECTION_STRUCTURE_ID[id] ?? "standard";
  const sysTpl = systemTemplateById(rawStructureId);
  const layout: CollectionTemplateLayout = {
    ...sysTpl.layout,
    titleText: customHeading || sysTpl.titleText,
    ...(customAccent ? { brandColor: customAccent, accentColor: customAccent } : {}),
  };

  const companyBlock: CollectionInvoicePrintData["company"] = {
    name: tenantCompany?.name?.trim() || sample.companyName.trim() || "JadeedX Advisory (Pvt.) Ltd.",
    address: tenantCompany?.address?.trim() || "Suite 402, Emerald Tower, Clifton, Karachi",
    phone: tenantCompany?.phone?.trim() || "021-35880011",
    secondaryPhone: "",
    logoUrl: "",
  };

  let flyer: CollectionInvoicePrintData["flyer"] = null;

  if (tenantId) {
    const [logoRow, customRow, savedBankDetails, grantedFlyer] = await Promise.all([
      runUnscoped(() => db.appSetting.findFirst({ where: { tenantId, key: INVOICE_LOGO_KEY } })),
      runUnscoped(() =>
        db.appSetting.findFirst({ where: { tenantId, key: COLLECTIONS_TEMPLATE_CUSTOM_KEY } }),
      ),
      loadCompanyBankDetails(tenantId).catch(() => ""),
      getCollectionFlyerGrant(tenantId).catch(() => null),
    ]);
    if (logoRow?.value) companyBlock.logoUrl = logoRow.value;
    const bankText = collectionCompanyBankDetails(savedBankDetails);
    if (bankText) {
      layout.bankDetails = bankText;
      layout.showBankDetails = true;
    }
    const customization = readCollectionCustomizationStore(customRow?.value ?? null);
    if (customization.saved) {
      if (customization.branding.address) companyBlock.address = customization.branding.address;
      if (customization.branding.phone) companyBlock.phone = customization.branding.phone;
      if (customization.branding.secondaryPhone) {
        companyBlock.secondaryPhone = customization.branding.secondaryPhone;
      }
      if (customization.branding.logoDataUrl) {
        companyBlock.logoUrl = customization.branding.logoDataUrl;
      }
      if (customization.branding.footerText) {
        layout.footerText = customization.branding.footerText;
      }
      const savedTitle = customization.titles[rawStructureId];
      if (savedTitle) layout.titleText = savedTitle;
    }
    flyer = grantedFlyer;
  }

  const parsedNum = Number(doc.totalFormatted.replace(/[^\d.]/g, "")) || 0;
  const lines = sampleCollectionLinesForStructure(rawStructureId, parsedNum);
  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);
  const isReminder = rawStructureId === "reminder";
  const previousBalance = sysTpl.type === "quotation" ? 0 : 25_000;

  const printData: CollectionInvoicePrintData = {
    invoiceNo: doc.documentNumber.startsWith("SI-")
      ? doc.documentNumber.replace(/^SI-/, "COL-2026-")
      : doc.documentNumber,
    templateId: sysTpl.id,
    type: isReminder ? "reminder" : sysTpl.type,
    issueDate: "2026-10-19",
    dueDate: isReminder ? "2026-10-01" : "2026-11-02",
    partyName: doc.partyOrCompanyName || "Northwind Traders (Pvt.) Ltd.",
    contactName: "Ayesha Khan",
    taxId: "4192837-6",
    subtotal,
    tax: 0,
    previousBalance,
    total: subtotal + previousBalance,
    version: 1,
    status: isReminder ? "overdue" : "issued",
    lines,
    company: companyBlock,
    layout,
    flyer,
  };

  const html = renderCollectionInvoiceHtml(printData);

  return {
    channel: "invoice",
    title: `${tpl?.name ?? layout.titleText ?? "Collection Invoice"} (${printData.invoiceNo})`,
    description: tpl?.description ?? "",
    moduleLabel: "Collections",
    html,
  };
}
