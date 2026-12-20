import { parsePkMobile } from "../phone-pk";
import { isPlatformWhatsAppEnabled, readPlatformWhatsAppCredentials, WHATSAPP_GRAPH_API_BASE } from "./platform-account";
import {
  buildAiHandoffPayload,
  buildFiscalizeReviewDecidedPayload,
  buildFiscalizeReviewRequestedPayload,
  buildInvitePayload,
  buildPasswordChangedPayload,
  buildSignupOtpPayload,
  buildWelcomePayload,
  getWhatsAppTemplateName,
  type WhatsAppTemplateKind,
  type WhatsAppTemplatePayload,
} from "./templates";

/**
 * WhatsApp Cloud API client. Every send function resolves to a notice and never throws.
 * Logs only event, kind, and wamid (plus the Meta error code on failure). Never logs
 * OTP codes, tokens, phone numbers, or emails.
 */

const GRAPH_API_BASE = WHATSAPP_GRAPH_API_BASE;

export type WhatsAppSkipReason =
  | "blank"
  | "disabled"
  | "unconfigured"
  | "company_not_ready"
  | "no_link_base"
  | "invalid_phone";

export type WhatsAppNotice =
  | { status: "skipped"; reason: WhatsAppSkipReason }
  | { status: "sent"; wamid?: string }
  | { status: "failed"; warning: string };

export type WhatsAppOutboundAccount = {
  source: "platform" | "own";
  accessToken: string;
  phoneNumberId: string;
  tenantId?: string;
};

type FetchImpl = typeof fetch;

type GraphErrorBody = {
  code?: number;
  message?: string;
  error_subcode?: number;
  error_data?: { details?: string };
};

const GENERIC_FAILURE = "WhatsApp message could not be sent.";

/** Map a Meta Graph error code to a short, non-echoing warning. */
export function mapWhatsAppErrorCode(code: number | undefined): string {
  switch (code) {
    case 131026:
      return "This number is not reachable on WhatsApp.";
    case 131056:
    case 130429:
      return "WhatsApp rate limit reached. Try again later.";
    case 131053:
      return "WhatsApp could not use the PDF attachment.";
    case 132000:
    case 132012:
    case 132018:
      return "WhatsApp template parameters do not match the approved template.";
    case 132001:
      return "WhatsApp template is missing or not approved.";
    default:
      return GENERIC_FAILURE;
  }
}

function readCredentials(): { accessToken: string; phoneNumberId: string } | null {
  return readPlatformWhatsAppCredentials();
}

/** Must be an https origin with no path and no trailing slash, e.g. https://app.salesandcollect.com */
function hasValidLinkUrlBase(): boolean {
  const raw = process.env.WHATSAPP_LINK_URL_BASE?.trim();
  if (!raw) {
    return false;
  }
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.origin === raw;
  } catch {
    return false;
  }
}

function skipped(reason: WhatsAppSkipReason): WhatsAppNotice {
  return { status: "skipped", reason };
}

function failed(warning: string): WhatsAppNotice {
  return { status: "failed", warning };
}

type SendArgs = {
  kind: WhatsAppTemplateKind;
  phone: string | null | undefined;
  requiresLinkBase: boolean;
  build: (to: string, templateName: string) => WhatsAppTemplatePayload;
  fetchImpl?: FetchImpl;
  account?: WhatsAppOutboundAccount;
};

async function accountForTenant(tenantId: string | undefined): Promise<WhatsAppOutboundAccount | WhatsAppNotice | null> {
  if (!tenantId) return null;
  const { resolveCompanyWhatsAppSendingAccount } = await import("@/lib/whatsapp/company-connection");
  const resolved = await resolveCompanyWhatsAppSendingAccount(tenantId);
  if (resolved.status === "skipped") return skipped(resolved.reason);
  return {
    source: resolved.source,
    accessToken: resolved.accessToken,
    phoneNumberId: resolved.phoneNumberId,
    tenantId: resolved.tenantId,
  };
}

async function sendTemplate(args: SendArgs): Promise<WhatsAppNotice> {
  try {
    const usingOwnAccount = args.account?.source === "own";
    if (!usingOwnAccount && !isPlatformWhatsAppEnabled()) {
      return skipped("disabled");
    }

    const credentials = args.account ?? readCredentials();
    if (!credentials) {
      return skipped("unconfigured");
    }

    const parsed = parsePkMobile(args.phone);
    if (!parsed.ok) {
      return skipped("invalid_phone");
    }
    if (parsed.blank) {
      return skipped("blank");
    }

    if (args.requiresLinkBase && !hasValidLinkUrlBase()) {
      return skipped("no_link_base");
    }

    const payload = args.build(parsed.e164, getWhatsAppTemplateName(args.kind));
    const fetchImpl = args.fetchImpl ?? fetch;

    const response = await fetchImpl(
      `${GRAPH_API_BASE}/${credentials.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${credentials.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      },
    );

    let body: { messages?: Array<{ id?: string }>; error?: GraphErrorBody } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      body = {};
    }

    if (!response.ok || body.error) {
      const code = body.error?.code ?? response.status;
      const details = body.error?.error_data?.details?.replace(/\d{4,}/g, "…").slice(0, 180);
      console.warn(
        JSON.stringify({
          event: "whatsapp_send_failed",
          kind: args.kind,
          code,
          details,
          source: args.account?.source ?? "platform",
          tenantId: args.account?.tenantId,
        }),
      );
      return failed(mapWhatsAppErrorCode(body.error?.code));
    }

    const wamid = body.messages?.[0]?.id;
    console.log(
      JSON.stringify({
        event: "whatsapp_send",
        kind: args.kind,
        wamid,
        source: args.account?.source ?? "platform",
        tenantId: args.account?.tenantId,
      }),
    );
    if (args.account?.tenantId && wamid) {
      const { recordWhatsAppUsageEvent } = await import("@/lib/whatsapp/pricing/usage-events");
      const category =
        args.kind === "signup_otp" || args.kind === "password_reset_otp"
          ? "authentication"
          : "utility";
      await recordWhatsAppUsageEvent({
        tenantId: args.account.tenantId,
        providerMessageId: wamid,
        accountSource: args.account.source,
        phoneNumberId: args.account.phoneNumberId,
        recipient: parsed.e164,
        templateName: payload.template.name,
        category,
      });
    }
    return wamid ? { status: "sent", wamid } : { status: "sent" };
  } catch {
    console.warn(
      JSON.stringify({
        event: "whatsapp_send_failed",
        kind: args.kind,
        code: "exception",
        source: args.account?.source ?? "platform",
        tenantId: args.account?.tenantId,
      }),
    );
    return failed(GENERIC_FAILURE);
  }
}

export function sendSignupOtpWhatsApp(
  phone: string | null | undefined,
  code: string,
  fetchImpl?: FetchImpl,
): Promise<WhatsAppNotice> {
  return sendTemplate({
    kind: "signup_otp",
    phone,
    requiresLinkBase: false,
    fetchImpl,
    build: (to, templateName) => buildSignupOtpPayload({ to, code, templateName }),
  });
}

/** Sign-in OTP uses the same approved `salesflow_auth` authentication template as signup. */
export function sendLoginOtpWhatsApp(
  phone: string | null | undefined,
  code: string,
  fetchImpl?: FetchImpl,
): Promise<WhatsAppNotice> {
  return sendSignupOtpWhatsApp(phone, code, fetchImpl);
}

/** Password reset OTP uses the same approved `salesflow_auth` authentication template as signup. */
export function sendPasswordResetOtpWhatsApp(
  phone: string | null | undefined,
  code: string,
  fetchImpl?: FetchImpl,
): Promise<WhatsAppNotice> {
  return sendTemplate({
    kind: "password_reset_otp",
    phone,
    requiresLinkBase: false,
    fetchImpl,
    build: (to, templateName) => buildSignupOtpPayload({ to, code, templateName }),
  });
}

export async function sendInviteWhatsApp(
  input: {
    phone?: string | null;
    companyName: string;
    role?: "admin" | "staff";
    token: string;
    /** Set for a real company invite. Omit for the platform template test. */
    tenantId?: string;
  },
  fetchImpl?: FetchImpl,
): Promise<WhatsAppNotice> {
  const account = await accountForTenant(input.tenantId);
  if (account && "status" in account) return account;
  // Platform invites stay email-only until the shared template flag is on.
  // A ready company Meta account sends with its own approved template.
  if (account?.source !== "own" && process.env.WHATSAPP_INVITES_ENABLED !== "true") {
    return skipped("disabled");
  }
  return sendTemplate({
    kind: "invite",
    phone: input.phone,
    requiresLinkBase: true,
    fetchImpl,
    account: account ?? undefined,
    build: (to, templateName) =>
      buildInvitePayload({
        to,
        companyName: input.companyName,
        role: input.role,
        token: input.token,
        templateName,
      }),
  });
}

export function sendPasswordChangedWhatsApp(
  input: { phone?: string | null; name: string; companyName: string },
  fetchImpl?: FetchImpl,
): Promise<WhatsAppNotice> {
  return sendTemplate({
    kind: "password_changed",
    phone: input.phone,
    requiresLinkBase: false,
    fetchImpl,
    build: (to, templateName) =>
      buildPasswordChangedPayload({
        to,
        name: input.name,
        companyName: input.companyName,
        templateName,
      }),
  });
}

export async function sendWelcomeWhatsApp(
  input: {
    phone?: string | null;
    name: string;
    companyName: string;
    pendingApproval?: boolean;
    /** Set after the company exists. Omit for the platform template test. */
    tenantId?: string;
  },
  fetchImpl?: FetchImpl,
): Promise<WhatsAppNotice> {
  const account = await accountForTenant(input.tenantId);
  if (account && "status" in account) return account;
  return sendTemplate({
    kind: "welcome",
    phone: input.phone,
    requiresLinkBase: false,
    fetchImpl,
    account: account ?? undefined,
    build: (to, templateName) =>
      buildWelcomePayload({
        to,
        name: input.name,
        companyName: input.companyName,
        pendingApproval: input.pendingApproval,
        templateName,
      }),
  });
}

export async function sendAiHandoffWhatsApp(input: {
  phone: string | null | undefined;
  contactName: string;
  customerName: string;
  reason: string;
  conversationId?: string;
  tenantId?: string;
}, fetchImpl?: FetchImpl): Promise<WhatsAppNotice> {
  const account = await accountForTenant(input.tenantId);
  if (account && "status" in account) return account;
  return sendTemplate({
    kind: "ai_handoff",
    phone: input.phone,
    requiresLinkBase: false,
    fetchImpl,
    account: account ?? undefined,
    build: (to, templateName) => buildAiHandoffPayload({ to, templateName, contactName: input.contactName, customerName: input.customerName, reason: input.reason, conversationId: input.conversationId }),
  });
}

export async function sendFiscalizeReviewRequestedWhatsApp(input: {
  phone: string | null | undefined;
  requesterName: string;
  invoiceNumber: string;
  companyName: string;
  approvalId: string;
  tenantId?: string;
}, fetchImpl?: FetchImpl): Promise<WhatsAppNotice> {
  const account = await accountForTenant(input.tenantId);
  if (account && "status" in account) return account;
  return sendTemplate({
    kind: "fiscalize_review_requested",
    phone: input.phone,
    requiresLinkBase: false,
    fetchImpl,
    account: account ?? undefined,
    build: (to, templateName) =>
      buildFiscalizeReviewRequestedPayload({
        to,
        templateName,
        requesterName: input.requesterName,
        invoiceNumber: input.invoiceNumber,
        companyName: input.companyName,
        approvalId: input.approvalId,
      }),
  });
}

export async function sendFiscalizeReviewDecidedWhatsApp(input: {
  phone: string | null | undefined;
  deciderName: string;
  decision: "approve" | "reject";
  invoiceNumber: string;
  decisionNote: string;
  approvalId: string;
  tenantId?: string;
}, fetchImpl?: FetchImpl): Promise<WhatsAppNotice> {
  const account = await accountForTenant(input.tenantId);
  if (account && "status" in account) return account;
  return sendTemplate({
    kind: "fiscalize_review_decided",
    phone: input.phone,
    requiresLinkBase: false,
    fetchImpl,
    account: account ?? undefined,
    build: (to, templateName) =>
      buildFiscalizeReviewDecidedPayload({
        to,
        templateName,
        deciderName: input.deciderName,
        decision: input.decision,
        invoiceNumber: input.invoiceNumber,
        decisionNote: input.decisionNote,
        approvalId: input.approvalId,
      }),
  });
}
