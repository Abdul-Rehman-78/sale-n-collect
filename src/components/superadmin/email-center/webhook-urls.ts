/**
 * Public webhook URLs shown on the superadmin email screens. PURE.
 *
 * The origin is the app's public origin (NEXT_PUBLIC_APP_URL on the server, passed down
 * as a prop). Never a localhost value copied from another product.
 */

const SEND_EVENTS_PREFIX = "/api/webhooks/resend-send";
const RECEIVING_PREFIX = "/api/webhooks/resend-inbound";

function trimOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

/** Resend Sending webhook URL for one company (delivered, bounced and complained events). */
export function companySendEventsUrl(origin: string, tenantId: string): string {
  return `${trimOrigin(origin)}${SEND_EVENTS_PREFIX}/${encodeURIComponent(tenantId.trim())}`;
}

/** Resend Sending webhook URL for the platform managed route. */
export function platformSendEventsUrl(origin: string): string {
  return `${trimOrigin(origin)}${SEND_EVENTS_PREFIX}/platform`;
}

/** Resend Receiving webhook URL for one company (inbound mail). */
export function companyInboundWebhookUrl(origin: string, tenantId: string): string {
  return `${trimOrigin(origin)}${RECEIVING_PREFIX}/${encodeURIComponent(tenantId.trim())}`;
}
