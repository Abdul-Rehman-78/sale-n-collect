import { Webhook } from "svix";

/** Header bag accepted from either the Fetch Headers object or a plain record. */
export type WebhookHeaders = Headers | Record<string, string | null | undefined>;

export type VerifiedWebhookEvent = {
  /** Svix message id. Dedupe key for redelivered events. */
  svixId: string;
  /** JSON body after a successful signature check. */
  payload: unknown;
};

export const WEBHOOK_VERIFICATION_ERROR_CODES = [
  "missing_headers",
  "invalid_secret",
  "invalid_signature",
  "invalid_body",
] as const;
export type WebhookVerificationErrorCode = (typeof WEBHOOK_VERIFICATION_ERROR_CODES)[number];

/**
 * Typed failure from verifySvixWebhook. Messages are fixed copy; they never
 * echo the signing secret, the signature or the body.
 */
export class EmailWebhookVerificationError extends Error {
  readonly code: WebhookVerificationErrorCode;

  constructor(code: WebhookVerificationErrorCode, message: string) {
    super(message);
    this.name = "EmailWebhookVerificationError";
    this.code = code;
  }
}

const SECRET_PREFIX = "whsec_";

function readHeader(headers: WebhookHeaders, name: string): string | null {
  let raw: string | null | undefined;
  if (headers instanceof Headers) {
    raw = headers.get(name);
  } else {
    raw = headers[name];
    if (raw == null) {
      const match = Object.keys(headers).find((key) => key.toLowerCase() === name);
      raw = match ? headers[match] : null;
    }
  }
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Verify a Svix-signed (Resend) webhook and return the parsed JSON body.
 *
 * Checks, in order: the three svix headers are present, the secret has the
 * whsec_ prefix, the signature matches the raw body (svix also enforces its
 * timestamp tolerance), and the body is JSON.
 *
 * Note: svix's Webhook.verify returns nothing in v2, so the body is parsed here.
 */
export function verifySvixWebhook(
  rawBody: string,
  headers: WebhookHeaders,
  secret: string,
): VerifiedWebhookEvent {
  const svixId = readHeader(headers, "svix-id");
  const svixTimestamp = readHeader(headers, "svix-timestamp");
  const svixSignature = readHeader(headers, "svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) {
    throw new EmailWebhookVerificationError("missing_headers", "Missing webhook signing headers");
  }

  const trimmedSecret = secret.trim();
  if (!trimmedSecret.startsWith(SECRET_PREFIX)) {
    throw new EmailWebhookVerificationError("invalid_secret", "Webhook signing secret is malformed");
  }

  let webhook: Webhook;
  try {
    webhook = new Webhook(trimmedSecret);
  } catch {
    throw new EmailWebhookVerificationError("invalid_secret", "Webhook signing secret is malformed");
  }

  try {
    webhook.verify(rawBody, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    });
  } catch {
    throw new EmailWebhookVerificationError("invalid_signature", "Invalid webhook signature");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    throw new EmailWebhookVerificationError("invalid_body", "Webhook body is not valid JSON");
  }

  return { svixId, payload };
}
