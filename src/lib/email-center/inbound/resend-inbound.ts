/**
 * Resend Receiving inbound: processes one signature-verified webhook event.
 *
 * The webhook carries metadata only. The body and headers are fetched by email_id
 * through the injected fetchBody (Resend API). Then the shared processor runs.
 */

import type {
  InboundRouteStore,
  SettingsStore,
} from "@/lib/email-center/contracts";
import {
  extractBareEmail,
  processInboundMessage,
  type InboundOutcome,
  type InboundProcessDeps,
  type ParsedInboundFields,
} from "./process-message";

/** Payload of a Resend `email.received` webhook (already signature-verified). */
export type ResendInboundPayload = {
  email_id: string;
  from: string;
  to?: string | string[] | null;
  cc?: string | string[] | null;
  subject?: string | null;
  message_id?: string | null;
};

/** Email content as returned by the Resend received-email API. */
export type ResendFetchedBody = {
  subject?: string | null;
  text?: string | null;
  html?: string | null;
  headers?: Record<string, string | undefined> | null;
};

export type ResendInboundDeps = InboundProcessDeps & {
  routes: InboundRouteStore;
  settings: SettingsStore;
};

export type ProcessResendInboundEventArgs = {
  /** Company tenant. null resolves the tenant from the recipient address. */
  tenantId: string | null;
  payload: ResendInboundPayload;
  /** Resolves the received email by id. null means the API returned no body (treated as retryable). */
  fetchBody: (emailId: string) => Promise<ResendFetchedBody | null>;
  deps: ResendInboundDeps;
};

export const RESEND_RECEIVING_CONNECTION_KEY = "resend_receiving";

function asList(value: string | string[] | null | undefined): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((entry) => extractBareEmail(entry)).filter(Boolean);
}

function lowerHeaders(
  headers: Record<string, string | undefined> | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (typeof value === "string" && value.trim()) {
      out[key.toLowerCase()] = value.trim();
    }
  }
  return out;
}

async function resolveTenantFromRecipients(
  recipients: string[],
  routes: InboundRouteStore,
): Promise<string | null> {
  for (const address of recipients) {
    const route = await routes.findApprovedRouteForAddress(address);
    if (route) return route.tenantId;
  }
  return null;
}

/**
 * Process one Resend inbound webhook event.
 *
 * - tenantId null: the tenant comes from the first recipient with an approved route.
 *   No route returns { outcome: 'skipped', reason: 'no_tenant_route' }.
 * - Keywords come from the company's syncKeywords (empty means import everything).
 * - Body fetch or store failures return { outcome: 'error', retryable: true } so
 *   the webhook can be retried.
 */
export async function processResendInboundEvent(
  args: ProcessResendInboundEventArgs,
): Promise<InboundOutcome> {
  const { payload, deps } = args;
  const recipients = asList(payload.to);

  let tenantId = args.tenantId;
  if (!tenantId) {
    try {
      tenantId = await resolveTenantFromRecipients(recipients, deps.routes);
    } catch (err) {
      return { outcome: "error", retryable: true, message: errorMessage(err) };
    }
    if (!tenantId) {
      return { outcome: "skipped", reason: "no_tenant_route" };
    }
  }

  let keywords: string[];
  try {
    const settings = await deps.settings.getCompanySettings(tenantId);
    keywords = settings?.syncKeywords ?? [];
  } catch (err) {
    return { outcome: "error", retryable: true, message: errorMessage(err) };
  }

  let body: ResendFetchedBody | null;
  try {
    body = await args.fetchBody(payload.email_id);
  } catch (err) {
    return { outcome: "error", retryable: true, message: errorMessage(err) };
  }
  if (!body) {
    return { outcome: "error", retryable: true, message: "received email body unavailable" };
  }

  const headers = lowerHeaders(body.headers);
  const messageId = payload.message_id?.trim() || headers["message-id"];
  const fields: ParsedInboundFields = {
    messageId: messageId || undefined,
    from: payload.from,
    to: recipients,
    cc: asList(payload.cc),
    subject: payload.subject ?? body.subject ?? "",
    text: body.text ?? "",
    html: body.html ?? "",
    headers,
    inReplyTo: headers["in-reply-to"],
    references: headers.references,
  };

  return processInboundMessage({
    tenantId,
    connectionKey: RESEND_RECEIVING_CONNECTION_KEY,
    provider: "resend",
    source: { fields },
    keywords,
    fallbackExternalId: payload.email_id,
    deps,
  });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
