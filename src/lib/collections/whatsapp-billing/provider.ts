import { mapWhatsAppErrorCode } from "@/lib/whatsapp/client";
import { toMetaRecipient } from "@/lib/whatsapp/templates";

const GRAPH_API_BASE = "https://graph.facebook.com/v21.0";

export type ProviderSendResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; error: string; retryable: boolean };

export type SendTemplateInput = {
  toE164: string;
  templateName: string;
  language: string;
  parameters: string[];
};

export interface WhatsAppProvider {
  sendTemplateMessage(input: SendTemplateInput): Promise<ProviderSendResult>;
  sendTextMessage(input: { toE164: string; body: string }): Promise<ProviderSendResult>;
  /** Delivery status arrives on the webhook. Graph has no message-status read for this. */
  getStatus(providerMessageId: string): Promise<"sent" | "delivered" | "read" | "failed" | "unknown">;
}

type FetchImpl = typeof fetch;

function credentials(): { accessToken: string; phoneNumberId: string } | null {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!accessToken || !phoneNumberId) return null;
  return { accessToken, phoneNumberId };
}

function retryable(status: number, code?: number): boolean {
  if (status === 429 || status >= 500) return true;
  return code === 1 || code === 2 || code === 131000;
}

/** Dry run is for tests and local development. Production must not report a fake send. */
export function billingDryRunActive(): boolean {
  if (process.env.WHATSAPP_BILLING_DRY_RUN !== "true") return false;
  return process.env.VERCEL_ENV !== "production" && process.env.NODE_ENV !== "production";
}

/**
 * A timeout has no HTTP response, so Meta may already have accepted the message.
 * Those attempts are not retried. Other network failures still retry.
 */
export function providerTransportFailure(err: unknown): ProviderSendResult {
  const name = err instanceof Error ? err.name : "";
  if (name === "AbortError" || name === "TimeoutError") {
    return {
      ok: false,
      error: "WhatsApp did not confirm this send. It may already have been accepted.",
      retryable: false,
    };
  }
  return { ok: false, error: "WhatsApp could not be reached.", retryable: true };
}

async function postMessage(
  payload: Record<string, unknown>,
  fetchImpl: FetchImpl,
): Promise<ProviderSendResult> {
  if (process.env.WHATSAPP_BILLING_DRY_RUN === "true") {
    if (!billingDryRunActive()) {
      return { ok: false, error: "WhatsApp billing dry run is disabled in production.", retryable: false };
    }
    return { ok: true, providerMessageId: `dryrun_${crypto.randomUUID()}` };
  }
  if (process.env.WHATSAPP_ENABLED !== "true") {
    return { ok: false, error: "WhatsApp is turned off. Set WHATSAPP_ENABLED=true.", retryable: false };
  }
  const creds = credentials();
  if (!creds) {
    return { ok: false, error: "WhatsApp access token or phone number ID is missing.", retryable: false };
  }

  let response: Response;
  try {
    response = await fetchImpl(`${GRAPH_API_BASE}/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    return providerTransportFailure(err);
  }

  let body: { messages?: Array<{ id?: string }>; error?: { code?: number; message?: string } } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    body = {};
  }

  if (!response.ok || body.error) {
    const code = body.error?.code;
    return {
      ok: false,
      error: mapWhatsAppErrorCode(code ?? response.status),
      retryable: retryable(response.status, code),
    };
  }

  const providerMessageId = body.messages?.[0]?.id?.trim();
  if (!providerMessageId) {
    return { ok: false, error: "WhatsApp did not return a message id.", retryable: true };
  }
  return { ok: true, providerMessageId };
}

export class MetaCloudWhatsAppProvider implements WhatsAppProvider {
  constructor(private readonly fetchImpl: FetchImpl = fetch) {}

  sendTemplateMessage(input: SendTemplateInput): Promise<ProviderSendResult> {
    return postMessage(
      {
        messaging_product: "whatsapp",
        to: toMetaRecipient(input.toE164),
        type: "template",
        template: {
          name: input.templateName,
          language: { code: input.language || "en" },
          components: input.parameters.length
            ? [
                {
                  type: "body",
                  parameters: input.parameters.map((text) => ({ type: "text", text })),
                },
              ]
            : undefined,
        },
      },
      this.fetchImpl,
    );
  }

  sendTextMessage(input: { toE164: string; body: string }): Promise<ProviderSendResult> {
    return postMessage(
      {
        messaging_product: "whatsapp",
        to: toMetaRecipient(input.toE164),
        type: "text",
        text: { body: input.body, preview_url: false },
      },
      this.fetchImpl,
    );
  }

  async getStatus(): Promise<"unknown"> {
    return "unknown";
  }
}

export function createWhatsAppProvider(fetchImpl?: FetchImpl): WhatsAppProvider {
  return new MetaCloudWhatsAppProvider(fetchImpl);
}

export async function sendWithBackoff(
  send: () => Promise<ProviderSendResult>,
  opts?: { attempts?: number; sleep?: (ms: number) => Promise<void> },
): Promise<ProviderSendResult> {
  const attempts = opts?.attempts ?? 3;
  const sleep =
    opts?.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let last: ProviderSendResult = { ok: false, error: "WhatsApp message was not sent.", retryable: false };
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      last = await send();
    } catch {
      last = { ok: false, error: "WhatsApp request failed.", retryable: true };
    }
    if (last.ok || !last.retryable || attempt === attempts - 1) return last;
    await sleep(400 * 2 ** attempt);
  }
  return last;
}
