import { NextResponse } from "next/server";
import { PLATFORM_TENANT_ID } from "@/lib/email-center/contracts";
import { resolveSendWebhookSecrets } from "./secret-resolver";
import { applySendEvent, parseResendSendEvent, SendEventPayloadError } from "./send-events";
import { createSendWebhookDeps, resolveTenantForProviderMessage } from "./store";
import { EmailWebhookVerificationError, verifySvixWebhook } from "./verify";

/** Company tenant ids as used in the ERP (same shape as the middleware check). */
const TENANT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,120}$/;

export function isCompanyTenantId(value: string): boolean {
  return TENANT_ID_PATTERN.test(value) && value !== PLATFORM_TENANT_ID;
}

/** Maps verification and payload errors to responses. Returns null for unexpected errors. */
export function webhookFailureResponse(err: unknown): NextResponse | null {
  if (err instanceof EmailWebhookVerificationError) {
    if (err.code === "invalid_secret") {
      return NextResponse.json({ ok: false, error: "Webhook secret is not configured" }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
  }
  if (err instanceof SendEventPayloadError) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
  }
  return null;
}

/** Unexpected failures answer 500 so the provider retries. Details stay in the server log. */
export function webhookServerError(err: unknown, route: string): NextResponse {
  const reason = err instanceof Error ? err.message : "unknown error";
  console.error(`[email-center] ${route} failed`, { reason });
  return NextResponse.json({ ok: false, error: "Webhook processing failed" }, { status: 500 });
}

/** Verifies with each secret in turn. A bad signature on one secret moves to the next; the last error is thrown. */
function verifyWithAnySecret(rawBody: string, headers: Headers, secrets: readonly string[]) {
  let lastError: unknown;
  for (const secret of secrets) {
    try {
      return verifySvixWebhook(rawBody, headers, secret);
    } catch (err) {
      lastError = err;
      const retryable =
        err instanceof EmailWebhookVerificationError && (err.code === "invalid_signature" || err.code === "invalid_secret");
      if (!retryable) throw err;
    }
  }
  throw lastError;
}

export type SendEventScope =
  | { kind: "company"; tenantId: string }
  | { kind: "platform" };

/**
 * Handles a Resend send-event delivery.
 * - company: verified with that company's send secret, applied to its ledger.
 * - platform: verified with the platform secret, tenant resolved from the ledger row.
 */
export async function handleSendEventRequest(request: Request, scope: SendEventScope): Promise<NextResponse> {
  const secretTenant = scope.kind === "platform" ? PLATFORM_TENANT_ID : scope.tenantId;
  try {
    const secrets = await resolveSendWebhookSecrets(secretTenant);
    if (secrets.length === 0) {
      return NextResponse.json({ ok: false, error: "Send-event webhook secret is not configured" }, { status: 503 });
    }

    const rawBody = await request.text();
    const event = verifyWithAnySecret(rawBody, request.headers, secrets);

    let tenantId: string = secretTenant;
    if (scope.kind === "platform") {
      const { providerMessageId } = parseResendSendEvent(event.payload);
      tenantId = (await resolveTenantForProviderMessage(providerMessageId)) ?? PLATFORM_TENANT_ID;
    }

    const outcome = await applySendEvent({ tenantId, event, deps: createSendWebhookDeps() });
    return NextResponse.json({ ok: true, outcome }, { status: 200 });
  } catch (err) {
    return webhookFailureResponse(err) ?? webhookServerError(err, "resend-send");
  }
}
