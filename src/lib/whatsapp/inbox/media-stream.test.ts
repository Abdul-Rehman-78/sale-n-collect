import { describe, expect, it, vi } from "vitest";
import { proxyMediaRange } from "./media-stream";

function upstream(status: number, headers: Record<string, string>, body = "bytes") {
  return vi.fn().mockResolvedValue(new Response(body, { status, headers }));
}

describe("proxyMediaRange", () => {
  it("forwards the Range header and returns a 206 with range metadata", async () => {
    const fetchImpl = upstream(206, { "content-length": "10", "content-range": "bytes 0-9/100" });
    const res = await proxyMediaRange(
      new Request("https://erp.test/m", { headers: { range: "bytes=0-9" } }),
      "https://storage.test/signed",
      "audio/ogg",
      fetchImpl,
    );
    expect((fetchImpl.mock.calls[0][1] as RequestInit).headers).toMatchObject({ range: "bytes=0-9" });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-9/100");
    expect(res.headers.get("content-length")).toBe("10");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("audio/ogg");
  });
  it("serves the whole file with Accept-Ranges when no Range is requested", async () => {
    const fetchImpl = upstream(200, { "content-length": "5" });
    const res = await proxyMediaRange(new Request("https://erp.test/m"), "https://storage.test/signed", "audio/mpeg", fetchImpl);
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(await res.text()).toBe("bytes");
  });
  it("passes an unsatisfiable range through as 416", async () => {
    const fetchImpl = upstream(416, { "content-range": "bytes */100" }, "");
    const res = await proxyMediaRange(
      new Request("https://erp.test/m", { headers: { range: "bytes=500-" } }),
      "https://storage.test/signed",
      "audio/ogg",
      fetchImpl,
    );
    expect(res.status).toBe(416);
  });
  it("returns 404 when storage has no file", async () => {
    const res = await proxyMediaRange(new Request("https://erp.test/m"), "https://storage.test/signed", "audio/ogg", upstream(404, {}, "nope"));
    expect(res.status).toBe(404);
  });
  it("never lets the client cache across the signed-URL boundary", async () => {
    const res = await proxyMediaRange(new Request("https://erp.test/m"), "https://storage.test/signed", "audio/ogg", upstream(200, {}));
    expect(res.headers.get("cache-control")).toContain("private");
  });
  it("sets an ASCII-safe content-disposition for a non-Latin1 filename instead of throwing", async () => {
    const res = await proxyMediaRange(
      new Request("https://erp.test/m"),
      "https://storage.test/signed",
      "application/pdf",
      upstream(200, {}),
      "COL-100_محمد.pdf",
    );
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition).toContain('filename="COL-100_____.pdf"');
    expect(disposition).toContain("filename*=UTF-8''COL-100_%D9%85%D8%AD%D9%85%D8%AF.pdf");
  });
  it("keeps a plain ASCII filename unchanged", async () => {
    const res = await proxyMediaRange(
      new Request("https://erp.test/m"),
      "https://storage.test/signed",
      "application/pdf",
      upstream(200, {}),
      "invoice.pdf",
    );
    expect(res.headers.get("content-disposition")).toBe('inline; filename="invoice.pdf"');
  });
});
