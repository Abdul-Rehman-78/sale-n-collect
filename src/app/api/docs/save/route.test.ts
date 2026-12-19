import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saveDocument: vi.fn(),
  saveDocumentFastCore: vi.fn(),
  canUseFastSaveCore: vi.fn(),
}));

vi.mock("@/lib/cpu-meter", () => ({
  meterRoute: (_label: string, handler: unknown) => handler,
}));

vi.mock("@/actions/documents", () => ({
  saveDocument: (...args: unknown[]) => mocks.saveDocument(...args),
}));

vi.mock("@/lib/documents/save-document-core", () => ({
  canUseFastSaveCore: (...args: unknown[]) => mocks.canUseFastSaveCore(...args),
  saveDocumentFastCore: (...args: unknown[]) => mocks.saveDocumentFastCore(...args),
}));

import { POST } from "@/app/api/docs/save/route";

describe("POST /api/docs/save", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.canUseFastSaveCore.mockReturnValue(true);
  });

  it("rejects cross-site requests with 403", async () => {
    const req = new Request("http://localhost:3000/api/docs/save", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "cross-site",
        origin: "https://evil.example",
        host: "localhost:3000",
      },
      body: JSON.stringify({ type: "sale_invoice", action: "post", lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.saveDocumentFastCore).not.toHaveBeenCalled();
  });

  it("returns 400 when payload is missing type or action", async () => {
    const req = new Request("http://localhost:3000/api/docs/save", {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("routes eligible saves to saveDocumentFastCore and returns 200 JSON", async () => {
    mocks.saveDocumentFastCore.mockResolvedValue({
      ok: true,
      id: "doc-1",
      type: "purchase_invoice",
      number: "PI-0001",
    });

    const req = new Request("http://localhost:3000/api/docs/save", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: JSON.stringify({ type: "purchase_invoice", action: "post", lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      id: "doc-1",
      type: "purchase_invoice",
      number: "PI-0001",
    });
  });

  it("returns 401 when the core reports Unauthorized", async () => {
    mocks.saveDocumentFastCore.mockResolvedValue({ ok: false, message: "Unauthorized" });
    const req = new Request("http://localhost:3000/api/docs/save", {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ type: "sale_invoice", action: "draft", lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });
});
