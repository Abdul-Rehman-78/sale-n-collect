/**
 * Resend probes for the auth and from_domain stages. Pure HTTP through the
 * injected fetch; no SDK.
 *
 * Known salesflow bug fixed here: a 401 or 403 from GET /domains used to map to
 * FROM_DOMAIN_UNVERIFIED. It now maps to FROM_DOMAIN_PERMISSION_DENIED, because
 * the key is not allowed to read domains and the domain may well be verified.
 */

import type { EmailFailureCode } from "@/lib/email-center/contracts";
import { isPublicMailDomain } from "@/lib/email-center/engine/from-identity";

export { verificationMessage } from "./messages";

export const RESEND_API_BASE = "https://api.resend.com";

export type ResendProbe =
  | { status: "passed"; detail: string }
  | { status: "failed"; failureCode: EmailFailureCode; detail: string };

type JsonResponse = { status: number; body: unknown };

async function resendRequest(
  fetchImpl: typeof fetch,
  path: string,
  apiKey: string,
  init: { method?: string; body?: string } = {},
): Promise<JsonResponse | null> {
  let response: Response;
  try {
    response = await fetchImpl(`${RESEND_API_BASE}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(init.body !== undefined ? { body: init.body } : {}),
    });
  } catch {
    return null;
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

/** Maps a key-level HTTP status to a probe result. 400 and 422 mean the key was accepted. */
function classifyKeyStatus(status: number): ResendProbe {
  if (status === 400 || status === 422 || (status >= 200 && status < 300)) {
    return { status: "passed", detail: "Resend API key accepted." };
  }
  if (status === 401) {
    return { status: "failed", failureCode: "AUTH_REJECTED", detail: "Resend rejected the API key." };
  }
  if (status === 403) {
    return {
      status: "failed",
      failureCode: "SCOPE_MISSING",
      detail: "The Resend API key does not have permission to send email.",
    };
  }
  return { status: "failed", failureCode: "EMAIL_TRANSPORT_FAILED", detail: `Resend returned status ${status}.` };
}

/** Auth stage: POST /emails with an empty body. Nothing is sent: the request fails validation. */
export async function probeResendApiKey(fetchImpl: typeof fetch, apiKey: string): Promise<ResendProbe> {
  const response = await resendRequest(fetchImpl, "/emails", apiKey, { method: "POST", body: JSON.stringify({}) });
  if (!response) {
    return { status: "failed", failureCode: "EMAIL_TRANSPORT_FAILED", detail: "Could not reach the email provider." };
  }
  return classifyKeyStatus(response.status);
}

type ResendDomainListItem = { id?: string; name?: string; status?: string; capabilities?: { sending?: string } };
type ResendDomainRecord = { record?: string; status?: string };
type ResendDomainDetail = { status?: string; capabilities?: { sending?: string }; records?: ResendDomainRecord[] };

/** A key that cannot read domains is a permission problem, never an unverified domain. */
function domainReadFailure(status: number): ResendProbe {
  if (status === 401 || status === 403) {
    return {
      status: "failed",
      failureCode: "FROM_DOMAIN_PERMISSION_DENIED",
      detail: "The Resend API key cannot read domains, so the From domain could not be checked.",
    };
  }
  return {
    status: "failed",
    failureCode: "EMAIL_TRANSPORT_FAILED",
    detail: status === 0 ? "Could not reach the email provider." : `Resend domain lookup returned status ${status}.`,
  };
}

function unverified(detail: string): ResendProbe {
  return { status: "failed", failureCode: "FROM_DOMAIN_UNVERIFIED", detail };
}

/** True when DKIM is verified and every SPF record is verified (Resend sending records). */
export function resendSendingRecordsVerified(records: ResendDomainRecord[] | undefined): boolean {
  const sending = (records ?? []).filter((row) => row.record === "DKIM" || row.record === "SPF");
  const hasDkim = sending.some((row) => row.record === "DKIM" && row.status === "verified");
  const spf = sending.filter((row) => row.record === "SPF");
  return hasDkim && spf.length > 0 && spf.every((row) => row.status === "verified");
}

/** from_domain stage. The From address's domain must be verified in Resend for sending. */
export async function probeResendFromDomain(
  fetchImpl: typeof fetch,
  apiKey: string,
  fromEmail: string,
): Promise<ResendProbe> {
  const address = fromEmail.trim().toLowerCase();
  const domain = address.split("@")[1] ?? "";
  if (!domain) {
    return unverified("The From address has no domain.");
  }
  if (isPublicMailDomain(address)) {
    return unverified("Public email providers cannot be the From domain. Use an address on your own domain.");
  }

  const list = await resendRequest(fetchImpl, "/domains", apiKey);
  if (!list || list.status < 200 || list.status >= 300) {
    return domainReadFailure(list?.status ?? 0);
  }
  const data = (list.body as { data?: ResendDomainListItem[] } | null)?.data ?? [];
  const match = data.find((row) => row.name?.trim().toLowerCase() === domain);
  if (!match) {
    return unverified(`The domain ${domain} is not added in Resend.`);
  }
  if (match.status === "verified") {
    return { status: "passed", detail: "From domain verified." };
  }
  if (match.status !== "partially_verified" && match.status !== "partially_failed") {
    return unverified(`Sending DNS for ${domain} is not verified (status: ${match.status ?? "unknown"}).`);
  }

  if (match.capabilities?.sending && match.capabilities.sending !== "enabled") {
    return unverified(`Sending is not enabled for ${domain}.`);
  }
  if (!match.id) {
    return unverified(`Sending DNS for ${domain} is not verified.`);
  }

  const detail = await resendRequest(fetchImpl, `/domains/${encodeURIComponent(match.id)}`, apiKey);
  if (!detail || detail.status < 200 || detail.status >= 300) {
    return domainReadFailure(detail?.status ?? 0);
  }
  const record = detail.body as ResendDomainDetail | null;
  if (record?.capabilities?.sending && record.capabilities.sending !== "enabled") {
    return unverified(`Sending is not enabled for ${domain}.`);
  }
  if (resendSendingRecordsVerified(record?.records)) {
    return { status: "passed", detail: "From domain verified." };
  }
  return unverified(`DKIM and SPF are not both verified for ${domain}.`);
}

/** Receiving stage: GET /domains proves the receiving key is accepted. */
export async function probeResendDomainList(fetchImpl: typeof fetch, apiKey: string): Promise<ResendProbe> {
  const list = await resendRequest(fetchImpl, "/domains", apiKey);
  if (!list) {
    return { status: "failed", failureCode: "EMAIL_TRANSPORT_FAILED", detail: "Could not reach the email provider." };
  }
  if (list.status === 401) {
    return { status: "failed", failureCode: "AUTH_REJECTED", detail: "Resend rejected the receiving API key." };
  }
  if (list.status === 403) {
    return { status: "failed", failureCode: "SCOPE_MISSING", detail: "The receiving API key cannot read domains." };
  }
  if (list.status < 200 || list.status >= 300) {
    return { status: "failed", failureCode: "EMAIL_TRANSPORT_FAILED", detail: `Resend returned status ${list.status}.` };
  }
  return { status: "passed", detail: "Receiving API key accepted." };
}
