import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/llm/config/resolve-purchase-import-chain", () => ({
  resolvePurchaseImportChain: vi.fn(),
}));
vi.mock("@/lib/purchase-import/invoke", () => ({
  createPurchaseImportSourceToken: () => "token",
  redactForLogs: (value: string) => value,
}));

import { firecrawlFailureMessage, isPubliclyReachableUrl } from "@/lib/bank-statement/firecrawl";

describe("isPubliclyReachableUrl", () => {
  it("accepts public https and http hosts", () => {
    expect(isPubliclyReachableUrl("https://erp.salesandcollect.com/api/bank-statements/x/source?token=t")).toBe(true);
    expect(isPubliclyReachableUrl("https://fbr-erp.vercel.app/a")).toBe(true);
    expect(isPubliclyReachableUrl("https://fcbank.example/a")).toBe(true);
    expect(isPubliclyReachableUrl("https://8.8.8.8/a")).toBe(true);
  });

  it("rejects localhost and private addresses Firecrawl cannot fetch", () => {
    expect(isPubliclyReachableUrl("http://localhost:3000/api/x")).toBe(false);
    expect(isPubliclyReachableUrl("http://app.localhost:3000/x")).toBe(false);
    expect(isPubliclyReachableUrl("http://127.0.0.1:3000/x")).toBe(false);
    expect(isPubliclyReachableUrl("http://192.168.1.20:3000/x")).toBe(false);
    expect(isPubliclyReachableUrl("http://10.0.0.5/x")).toBe(false);
    expect(isPubliclyReachableUrl("http://172.20.1.1/x")).toBe(false);
    expect(isPubliclyReachableUrl("http://[::1]:3000/x")).toBe(false);
  });

  it("rejects unparseable URLs", () => {
    expect(isPubliclyReachableUrl("not a url")).toBe(false);
  });
});

describe("firecrawlFailureMessage", () => {
  it("blames the key only for auth failures", () => {
    expect(firecrawlFailureMessage(401)).toMatch(/rejected the API key/);
    expect(firecrawlFailureMessage(403)).toMatch(/rejected the API key/);
  });

  it("explains a 400 as an unreachable statement link, not a key problem", () => {
    const message = firecrawlFailureMessage(400);
    expect(message).toMatch(/could not open the statement link/);
    expect(message).not.toMatch(/key/);
  });

  it("reports credits and rate limits separately", () => {
    expect(firecrawlFailureMessage(402)).toMatch(/no credits/);
    expect(firecrawlFailureMessage(429)).toMatch(/rate limiting/);
  });
});
