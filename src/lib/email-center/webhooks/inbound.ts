import { NextResponse } from "next/server";
import {
  processResendInboundEvent,
  type ResendFetchedBody,
  type ResendInboundPayload,
} from "@/lib/email-center/inbound/resend-inbound";
import { PLATFORM_TENANT_ID } from "@/lib/email-center/contracts";
import { createEmailCenterStores } from "@/lib/email-center/store";
import { webhookFailureResponse, webhookServerError } from "./http";
import { createInboundDeps } from "./inbound-deps";
import { resolveReceivingWebhookSecret, resolveResendApiKeys } from "./secret-resolver";
import { verifySvixWebhook } from "./verify";

/** Only received mail is handled by the inbound endpoints. */
const RECEIVED_EVENT_TYPE = "email.received";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function optionalRecipients(value: unknown): string | string[] | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.filter((entry): entry is string => typeof entry === "string");
  return null;
}

/**
 * Narrows a verified `email.received` payload. Returns null when the event type is
 * not received mail, or when email_id is missing (the caller answers 400).
 */
export function parseReceivedPayload(payload: unknown): ResendInboundPayload | null {
  const root = asRecord(payload);
  if (root?.type !== RECEIVED_EVENT_TYPE) return null;
  const data = asRecord(root.data);
  const emailId = optionalText(data?.email_id)?.trim() ?? "";
  if (!emailId) return null;
  return {
    email_id: emailId,
    from: optionalText(data?.from) ?? "",
    to: optionalRecipients(data?.to),
    cc: optionalRecipients(data?.cc),
    subject: optionalText(data?.subject),
    message_id: optionalText(data?.message_id),
  };
}

/** Extracts bare addresses from Resend recipient entries such as "Name <a@b.com>". */
export function extractRecipientAddresses(value: string | string[] | null | undefined): string[] {
  const entries = Array.isArray(value) ? value : value ? [value] : [];
  const addresses: string[] = [];
  for (const entry of entries) {
    const angle = entry.match(/<([^>]+)>/);
    const candidate = (angle?.[1] ?? entry).trim().toLowerCase();
    if (candidate.includes("@") && !addresses.includes(candidate)) addresses.push(candidate);
  }
  return addresses;
}

/**
 * Fetches a received email's content from Resend with the tenant's API key.
 * Resolves null when the tenant has no key configured.
 */
export function createReceivedBodyFetcher(tenantId: string) {
  return async (emailId: string): Promise<ResendFetchedBody | null> => {
    const [apiKey] = await resolveResendApiKeys(tenantId);
    if (!apiKey) return null;

    const response = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) {
      throw new Error(`Resend received-email fetch failed (${response.status})`);
    }
    const body = asRecord(await response.json());
    return {
      subject: optionalText(body?.subject),
      html: optionalText(body?.html),
      text: optionalText(body?.text),
    };
  };
}

/** Resolves the tenant for a shared receiving address through an approved shared route. */
async function resolveSharedInboundTenant(addresses: string[]): Promise<string | null> {
  const routes = createEmailCenterStores().inboundRoutes;
  for (const address of addresses) {
    const route = await routes.findApprovedRouteForAddress(address);
    if (route && route.channel === "resend_shared") return route.tenantId;
  }
  return null;
}

export type InboundScope = { kind: "company"; tenantId: string } | { kind: "shared" };

/**
 * True when the receive route is ready but switched off (paused or not yet activated).
 * A verifying route is never paused here, because its diagnostic challenge arrives on this
 * endpoint. A missing state row means the route was never set up, so mail is not held.
 */
async function isReceivePaused(tenantId: string, connectionKey: string): Promise<boolean> {
  const state = await createEmailCenterStores().connections.getConnectionState(tenantId, connectionKey);
  return state !== null && state.health === "ready" && !state.active;
}

/**
 * Handles a Resend receiving delivery.
 * - company: verified with that company's receiving secret.
 * - shared: verified with the platform receiving secret. The tenant comes from the
 *   recipient addresses of an approved shared route.
 */
export async function handleInboundRequest(request: Request, scope: InboundScope): Promise<NextResponse> {
  const secretTenant = scope.kind === "company" ? scope.tenantId : PLATFORM_TENANT_ID;
  try {
    const secret = await resolveReceivingWebhookSecret(secretTenant);
    if (!secret) {
      return NextResponse.json({ ok: false, error: "Receiving webhook secret is not configured" }, { status: 503 });
    }

    const rawBody = await request.text();
    const verified = verifySvixWebhook(rawBody, request.headers, secret);

    const root = asRecord(verified.payload);
    if (root?.type !== RECEIVED_EVENT_TYPE) {
      return NextResponse.json({ ok: true, skipped: true, reason: "event_type" }, { status: 200 });
    }

    const payload = parseReceivedPayload(verified.payload);
    if (!payload) {
      return NextResponse.json({ ok: false, error: "Missing email_id" }, { status: 400 });
    }

    let tenantId: string;
    if (scope.kind === "company") {
      tenantId = scope.tenantId;
    } else {
      const addresses = [
        ...extractRecipientAddresses(payload.to),
        ...extractRecipientAddresses(payload.cc),
      ];
      const routed = await resolveSharedInboundTenant(addresses);
      if (!routed) {
        return NextResponse.json({ ok: true, skipped: true, reason: "recipient_not_routed" }, { status: 200 });
      }
      tenantId = routed;
    }

    // A paused receive route acknowledges the delivery and drops it, so Resend does not retry.
    const paused =
      scope.kind === "company"
        ? await isReceivePaused(tenantId, "resend_receiving")
        : await isReceivePaused(PLATFORM_TENANT_ID, "platform_resend_receiving");
    if (paused) {
      return NextResponse.json({ ok: true, skipped: true, reason: "receive_paused" }, { status: 200 });
    }

    const deps = createInboundDeps();
    if (!deps) {
      return NextResponse.json({ ok: false, error: "Inbound processing is not configured" }, { status: 503 });
    }

    const outcome = await processResendInboundEvent({
      tenantId,
      payload,
      fetchBody: createReceivedBodyFetcher(tenantId),
      deps,
    });
    return NextResponse.json({ ok: true, outcome }, { status: 200 });
  } catch (err) {
    return webhookFailureResponse(err) ?? webhookServerError(err, "resend-inbound");
  }
}
