import { describe, expect, it } from "vitest";

import { EmailTransportHttpError } from "../engine/errors";
import { sendViaGmail } from "./gmail";
import type { SmtpMessage } from "./smtp";

type Captured = { url: string; init: RequestInit };

function fetchReturning(status: number, body: unknown, headers: Record<string, string> = {}) {
  const calls: Captured[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status, headers });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const CREDENTIALS = { accountEmail: "owner@gmail.com", accessToken: "ya29.secret-token" };

const MESSAGE: SmtpMessage = {
  from: "owner@gmail.com",
  replyTo: "",
  to: ["client@example.com"],
  cc: ["accounts@example.com"],
  bcc: [],
  subject: "Invoice SI-0001",
  html: "<p>Attached</p>",
  text: "Attached",
  attachments: [{ filename: "invoice.pdf", contentBase64: Buffer.from("%PDF-1.4").toString("base64"), contentType: "application/pdf" }],
  headers: {},
};

function rawOf(call: Captured): string {
  const body = JSON.parse(String(call.init.body)) as { raw: string };
  return Buffer.from(body.raw, "base64url").toString("utf8");
}

describe("sendViaGmail", () => {
  it("posts the MIME message to the Gmail send endpoint with the bearer token", async () => {
    const { fetchImpl, calls } = fetchReturning(200, { id: "gmail-msg-1", threadId: "t1" });
    const result = await sendViaGmail(CREDENTIALS, MESSAGE, { fetchImpl });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    expect(calls[0].init.method).toBe("POST");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer ya29.secret-token");
    expect(result.providerMessageId).toBe("gmail-msg-1");
  });

  it("writes recipients, subject, and the attachment into the raw message", async () => {
    const { fetchImpl, calls } = fetchReturning(200, { id: "gmail-msg-2" });
    await sendViaGmail(CREDENTIALS, MESSAGE, { fetchImpl });

    const raw = rawOf(calls[0]);
    expect(raw).toMatch(/^To: client@example\.com\r?$/m);
    expect(raw).toMatch(/^Cc: accounts@example\.com\r?$/m);
    expect(raw).toContain("Subject: Invoice SI-0001");
    expect(raw).toMatch(/Content-Disposition: attachment; filename=invoice\.pdf/);
    expect(raw).toContain(Buffer.from("%PDF-1.4").toString("base64"));
  });

  it("uses the Message-ID the caller set, so the ledger can store it before sending", async () => {
    const { fetchImpl, calls } = fetchReturning(200, { id: "gmail-msg-3" });
    const result = await sendViaGmail(
      CREDENTIALS,
      { ...MESSAGE, headers: { "Message-ID": "<job-42@erp.test>" } },
      { fetchImpl },
    );

    expect(result.rfcMessageId).toBe("<job-42@erp.test>");
    expect(rawOf(calls[0])).toMatch(/^Message-ID: <job-42@erp\.test>\r?$/m);
  });

  it("generates an RFC Message-ID on the account domain when none is given", async () => {
    const { fetchImpl, calls } = fetchReturning(200, { id: "gmail-msg-4" });
    const result = await sendViaGmail(CREDENTIALS, MESSAGE, { fetchImpl });

    expect(result.rfcMessageId).toMatch(/^<[^@>]+@gmail\.com>$/);
    expect(rawOf(calls[0])).toContain(`Message-ID: ${result.rfcMessageId}`);
  });

  it("throws an HTTP error carrying the status, provider reason, and no access token", async () => {
    const { fetchImpl } = fetchReturning(
      401,
      { error: { code: 401, message: "Invalid Credentials ya29.secret-token", status: "UNAUTHENTICATED" } },
    );
    const error = await sendViaGmail(CREDENTIALS, MESSAGE, { fetchImpl }).then(
      () => null,
      (err: unknown) => err,
    );

    expect(error).toBeInstanceOf(EmailTransportHttpError);
    expect(error).toMatchObject({ httpStatus: 401, providerType: "UNAUTHENTICATED" });
    expect((error as Error).message).not.toContain("ya29.secret-token");
  });

  it("carries Retry-After as milliseconds on a rate-limit response", async () => {
    const { fetchImpl } = fetchReturning(
      429,
      { error: { code: 429, message: "Too many requests" } },
      { "retry-after": "30" },
    );
    await expect(sendViaGmail(CREDENTIALS, MESSAGE, { fetchImpl })).rejects.toMatchObject({
      httpStatus: 429,
      retryAfterMs: 30_000,
    });
  });

  it("aborts a stalled request after the budget and surfaces an AbortError for the gateway", async () => {
    // A fetch that never answers, unless its signal aborts.
    const fetchImpl = ((_url: string | URL | Request, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const aborted = new Error("This operation was aborted");
          aborted.name = "AbortError";
          reject(aborted);
        });
      })) as unknown as typeof fetch;

    const error = await sendViaGmail(CREDENTIALS, MESSAGE, { fetchImpl, timeoutMs: 20 }).then(
      () => null,
      (err: unknown) => err as Error,
    );
    expect(error?.name).toBe("AbortError");
  });
});
