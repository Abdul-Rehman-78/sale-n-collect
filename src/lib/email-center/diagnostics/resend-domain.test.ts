import { describe, expect, it } from "vitest";
import { probeResendApiKey, probeResendDomainList, probeResendFromDomain } from "./resend-domain";

type Call = { url: string; method: string; body?: string };

function recorder(responder: (url: string, method: string) => Response | Error) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });
    const result = responder(url, method);
    if (result instanceof Error) throw result;
    return result;
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("probeResendApiKey", () => {
  it("posts an empty body to /emails and accepts 400 and 422 as an accepted key", async () => {
    for (const status of [400, 422]) {
      const { fetchImpl, calls } = recorder(() => new Response("{}", { status }));
      const result = await probeResendApiKey(fetchImpl, "re_test_key");
      expect(result.status).toBe("passed");
      expect(calls[0]).toMatchObject({ url: "https://api.resend.com/emails", method: "POST", body: "{}" });
    }
  });

  it("maps 401 to AUTH_REJECTED and 403 to SCOPE_MISSING", async () => {
    const unauthorized = recorder(() => new Response("{}", { status: 401 }));
    expect(await probeResendApiKey(unauthorized.fetchImpl, "re_x")).toMatchObject({
      status: "failed",
      failureCode: "AUTH_REJECTED",
    });
    const forbidden = recorder(() => new Response("{}", { status: 403 }));
    expect(await probeResendApiKey(forbidden.fetchImpl, "re_x")).toMatchObject({
      status: "failed",
      failureCode: "SCOPE_MISSING",
    });
  });

  it("maps a network failure to EMAIL_TRANSPORT_FAILED", async () => {
    const { fetchImpl } = recorder(() => new Error("socket hang up"));
    expect(await probeResendApiKey(fetchImpl, "re_x")).toMatchObject({
      status: "failed",
      failureCode: "EMAIL_TRANSPORT_FAILED",
    });
  });
});

describe("probeResendFromDomain", () => {
  it("passes when the From domain is verified", async () => {
    const { fetchImpl, calls } = recorder(() =>
      json({ data: [{ id: "d1", name: "acme.com", status: "verified" }] }),
    );
    const result = await probeResendFromDomain(fetchImpl, "re_x", "ops@Acme.com");
    expect(result).toEqual({ status: "passed", detail: "From domain verified." });
    expect(calls[0]).toMatchObject({ url: "https://api.resend.com/domains", method: "GET" });
  });

  it("fails as unverified when the domain is pending", async () => {
    const { fetchImpl } = recorder(() => json({ data: [{ id: "d1", name: "acme.com", status: "pending" }] }));
    expect(await probeResendFromDomain(fetchImpl, "re_x", "ops@acme.com")).toMatchObject({
      status: "failed",
      failureCode: "FROM_DOMAIN_UNVERIFIED",
    });
  });

  it("fails as unverified when the domain is not added to Resend", async () => {
    const { fetchImpl } = recorder(() => json({ data: [{ id: "d2", name: "other.com", status: "verified" }] }));
    expect(await probeResendFromDomain(fetchImpl, "re_x", "ops@acme.com")).toMatchObject({
      failureCode: "FROM_DOMAIN_UNVERIFIED",
    });
  });

  it("maps a 401 or 403 from GET /domains to FROM_DOMAIN_PERMISSION_DENIED, never to unverified", async () => {
    for (const status of [401, 403]) {
      const { fetchImpl } = recorder(() => new Response("{}", { status }));
      const result = await probeResendFromDomain(fetchImpl, "re_x", "ops@acme.com");
      expect(result.status).toBe("failed");
      if (result.status === "failed") {
        expect(result.failureCode).toBe("FROM_DOMAIN_PERMISSION_DENIED");
        expect(result.failureCode).not.toBe("FROM_DOMAIN_UNVERIFIED");
      }
    }
  });

  it("requires verified DKIM and SPF for a partially verified domain", async () => {
    const { fetchImpl, calls } = recorder((url) => {
      if (url.endsWith("/domains")) return json({ data: [{ id: "d1", name: "acme.com", status: "partially_verified" }] });
      return json({
        status: "partially_verified",
        capabilities: { sending: "enabled" },
        records: [
          { record: "DKIM", status: "verified" },
          { record: "SPF", status: "verified" },
        ],
      });
    });
    expect(await probeResendFromDomain(fetchImpl, "re_x", "ops@acme.com")).toEqual({
      status: "passed",
      detail: "From domain verified.",
    });
    expect(calls.map((call) => call.url)).toEqual([
      "https://api.resend.com/domains",
      "https://api.resend.com/domains/d1",
    ]);
  });

  it("fails a partially verified domain when SPF is still pending", async () => {
    const { fetchImpl } = recorder((url) => {
      if (url.endsWith("/domains")) return json({ data: [{ id: "d1", name: "acme.com", status: "partially_failed" }] });
      return json({
        records: [
          { record: "DKIM", status: "verified" },
          { record: "SPF", status: "pending" },
        ],
      });
    });
    expect(await probeResendFromDomain(fetchImpl, "re_x", "ops@acme.com")).toMatchObject({
      failureCode: "FROM_DOMAIN_UNVERIFIED",
    });
  });

  it("fails a partially verified domain when DKIM is missing", async () => {
    const { fetchImpl } = recorder((url) => {
      if (url.endsWith("/domains")) return json({ data: [{ id: "d1", name: "acme.com", status: "partially_verified" }] });
      return json({ records: [{ record: "SPF", status: "verified" }] });
    });
    expect(await probeResendFromDomain(fetchImpl, "re_x", "ops@acme.com")).toMatchObject({
      failureCode: "FROM_DOMAIN_UNVERIFIED",
    });
  });

  it("maps a 403 on the domain detail lookup to FROM_DOMAIN_PERMISSION_DENIED", async () => {
    const { fetchImpl } = recorder((url) => {
      if (url.endsWith("/domains")) return json({ data: [{ id: "d1", name: "acme.com", status: "partially_verified" }] });
      return new Response("{}", { status: 403 });
    });
    expect(await probeResendFromDomain(fetchImpl, "re_x", "ops@acme.com")).toMatchObject({
      failureCode: "FROM_DOMAIN_PERMISSION_DENIED",
    });
  });

  it("refuses a public mail domain without calling Resend", async () => {
    const { fetchImpl, calls } = recorder(() => json({ data: [] }));
    expect(await probeResendFromDomain(fetchImpl, "re_x", "someone@gmail.com")).toMatchObject({
      failureCode: "FROM_DOMAIN_UNVERIFIED",
    });
    expect(calls).toHaveLength(0);
  });
});

describe("probeResendDomainList", () => {
  it("accepts a receiving key that can list domains and rejects 401 and 403", async () => {
    expect((await probeResendDomainList(recorder(() => json({ data: [] })).fetchImpl, "re_x")).status).toBe("passed");
    expect(await probeResendDomainList(recorder(() => new Response("{}", { status: 401 })).fetchImpl, "re_x")).toMatchObject({
      failureCode: "AUTH_REJECTED",
    });
    expect(await probeResendDomainList(recorder(() => new Response("{}", { status: 403 })).fetchImpl, "re_x")).toMatchObject({
      failureCode: "SCOPE_MISSING",
    });
  });
});
