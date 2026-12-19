import { describe, expect, it, vi } from "vitest";
import { sendViaResend, type ResendTelemetry } from "./resend";

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };

/** Routes POST /emails to a queue of replies and GET /emails/:id to a fixed Message-ID. */
function mockFetch(postReplies: Array<Reply | Error>, getBody: unknown = { message_id: "abc@resend.dev" }) {
  const queue = [...postReplies];
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      url: String(url),
      method: String(init?.method),
      headers,
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    if (String(url).includes("/emails/") && init?.method === "GET") {
      return new Response(JSON.stringify(getBody), { status: 200 });
    }
    const next = queue.shift();
    if (!next) throw new Error("no more mocked replies");
    if (next instanceof Error) throw next;
    return new Response(next.body === undefined ? "" : JSON.stringify(next.body), {
      status: next.status,
      headers: next.headers,
    });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls };
}

const KEY_A = "re_key_aaaaaaaaaaaaaaaa";
const KEY_B = "re_key_bbbbbbbbbbbbbbbb";

const BASE = {
  apiKeys: [KEY_A],
  from: "Acme Sales <sales@acme.test>",
  replyTo: "help@acme.test",
  to: ["buyer@example.test"],
  cc: [],
  bcc: [],
  subject: "Invoice",
  html: "<p>Hi</p>",
  attachments: [],
  headers: {},
  idempotencyKey: "idem-1",
};

function authOf(call: { headers: Record<string, string> }): string {
  return call.headers.Authorization ?? "";
}

describe("sendViaResend", () => {
  it("posts the message, sends the idempotency key, and resolves the RFC Message-ID", async () => {
    const { fetchImpl, calls } = mockFetch([{ status: 200, body: { id: "em_1" } }]);
    const result = await sendViaResend(
      {
        ...BASE,
        cc: ["cc@example.test"],
        attachments: [{ filename: "a.pdf", contentBase64: "AAA", contentType: "application/pdf" }],
      },
      { fetchImpl, sleepImpl: async () => {}, randomImpl: () => 0 },
    );

    expect(result).toEqual({ providerMessageId: "em_1", rfcMessageId: "<abc@resend.dev>" });
    const post = calls[0]!;
    expect(post.method).toBe("POST");
    expect(post.url).toBe("https://api.resend.com/emails");
    expect(post.headers["Idempotency-Key"]).toBe("idem-1");
    const body = JSON.parse(post.body!);
    expect(body).toMatchObject({
      from: BASE.from,
      reply_to: "help@acme.test",
      cc: ["cc@example.test"],
      attachments: [{ filename: "a.pdf", content: "AAA", content_type: "application/pdf" }],
    });
    expect(body.bcc).toBeUndefined();
  });

  it("retries 429 rate limits on the same key, honouring retry-after, and reports telemetry", async () => {
    const telemetry: ResendTelemetry[] = [];
    const sleeps: number[] = [];
    const { fetchImpl, calls } = mockFetch([
      { status: 429, body: { name: "rate_limit_exceeded", message: "slow" }, headers: { "retry-after": "1" } },
      {
        status: 429,
        body: { name: "rate_limit_exceeded", message: "slow" },
        headers: { "retry-after": "2", "ratelimit-remaining": "0" },
      },
      {
        status: 200,
        body: { id: "em_2" },
        headers: { "x-resend-daily-quota": "42", "ratelimit-limit": "5" },
      },
    ]);

    const result = await sendViaResend(BASE, {
      fetchImpl,
      sleepImpl: async (ms) => {
        sleeps.push(ms);
      },
      randomImpl: () => 0,
      onTelemetry: (t) => telemetry.push(t),
    });

    expect(result.providerMessageId).toBe("em_2");
    expect(sleeps).toEqual([1000, 2000]);
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(3);
    expect(new Set(posts.map(authOf))).toEqual(new Set([`Bearer ${KEY_A}`]));
    expect(telemetry[0]).toMatchObject({ status: 429, retryAfterSeconds: 1, keyIndex: 0 });
    expect(telemetry[2]).toMatchObject({ status: 200, dailyQuota: 42, rateLimitLimit: 5 });
  });

  it("does not rotate keys on 429 and surfaces the error after three retries", async () => {
    const limited: Reply = { status: 429, body: { name: "rate_limit_exceeded", message: "slow" } };
    const { fetchImpl, calls } = mockFetch([limited, limited, limited, limited]);
    await expect(
      sendViaResend({ ...BASE, apiKeys: [KEY_A, KEY_B] }, {
        fetchImpl,
        sleepImpl: async () => {},
        randomImpl: () => 0,
      }),
    ).rejects.toMatchObject({ httpStatus: 429 });
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(4);
    expect(new Set(posts.map(authOf))).toEqual(new Set([`Bearer ${KEY_A}`]));
  });

  it("does not retry a daily quota 429 and does not rotate", async () => {
    const { fetchImpl, calls } = mockFetch([
      { status: 429, body: { name: "daily_quota_exceeded", message: "quota" } },
    ]);
    await expect(
      sendViaResend({ ...BASE, apiKeys: [KEY_A, KEY_B] }, { fetchImpl, sleepImpl: async () => {} }),
    ).rejects.toMatchObject({ httpStatus: 429, providerType: "daily_quota_exceeded" });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("rotates to the next key on 401", async () => {
    const { fetchImpl, calls } = mockFetch([
      { status: 401, body: { name: "invalid_api_key", message: "bad" } },
      { status: 200, body: { id: "em_3" } },
    ]);
    const result = await sendViaResend({ ...BASE, apiKeys: [KEY_A, KEY_B] }, {
      fetchImpl,
      sleepImpl: async () => {},
    });
    expect(result.providerMessageId).toBe("em_3");
    const posts = calls.filter((c) => c.method === "POST");
    expect(authOf(posts[0]!)).toBe(`Bearer ${KEY_A}`);
    expect(authOf(posts[1]!)).toBe(`Bearer ${KEY_B}`);
  });

  it("rotates on 5xx when another key exists", async () => {
    const { fetchImpl, calls } = mockFetch([
      { status: 500, body: { name: "application_error" } },
      { status: 200, body: { id: "em_4" } },
    ]);
    await sendViaResend({ ...BASE, apiKeys: [KEY_A, KEY_B] }, { fetchImpl, sleepImpl: async () => {} });
    expect(authOf(calls.filter((c) => c.method === "POST")[1]!)).toBe(`Bearer ${KEY_B}`);
  });

  it("does not rotate on 422 validation errors", async () => {
    const { fetchImpl, calls } = mockFetch([{ status: 422, body: { name: "validation_error", message: "bad to" } }]);
    await expect(
      sendViaResend({ ...BASE, apiKeys: [KEY_A, KEY_B] }, { fetchImpl, sleepImpl: async () => {} }),
    ).rejects.toMatchObject({ httpStatus: 422 });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("throws a timeout (408) without rotating when the request aborts", async () => {
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    const { fetchImpl, calls } = mockFetch([abort, { status: 200, body: { id: "x" } }]);
    await expect(
      sendViaResend({ ...BASE, apiKeys: [KEY_A, KEY_B] }, { fetchImpl, sleepImpl: async () => {} }),
    ).rejects.toMatchObject({ httpStatus: 408 });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("redacts the API key from provider error messages", async () => {
    const { fetchImpl } = mockFetch([
      { status: 403, body: { name: "invalid_api_key", message: `key ${KEY_A} is not allowed` } },
    ]);
    await expect(
      sendViaResend({ ...BASE, apiKeys: [KEY_A] }, { fetchImpl, sleepImpl: async () => {} }),
    ).rejects.toMatchObject({ message: "key [REDACTED] is not allowed" });
  });

  it("returns the send without an RFC id when the lookup fails", async () => {
    const failingLookup = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "GET") throw new Error("network");
      return new Response(JSON.stringify({ id: "em_5" }), { status: 200 });
    }) as unknown as typeof fetch;
    const result = await sendViaResend(BASE, { fetchImpl: failingLookup, sleepImpl: async () => {} });
    expect(result).toEqual({ providerMessageId: "em_5" });
  });

  it("fails fast when no API key is configured", async () => {
    await expect(sendViaResend({ ...BASE, apiKeys: ["  "] })).rejects.toMatchObject({ httpStatus: 401 });
  });
});
