import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadWhatsAppDocument } from "./upload-media";

const FIXTURE_PDF = Buffer.from("%PDF-1.4 test");

describe("uploadWhatsAppDocument", () => {
  beforeEach(() => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "meta-access-token");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("posts multipart form with type application/pdf", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = init?.body;
      expect(body).toBeInstanceOf(FormData);
      const form = body as FormData;
      expect(form.get("type")).toBe("application/pdf");
      expect(form.get("messaging_product")).toBe("whatsapp");
      const file = form.get("file");
      expect(file).toBeTruthy();
      return new Response(JSON.stringify({ id: "media_upload_1" }), { status: 200 });
    });

    const result = await uploadWhatsAppDocument(FIXTURE_PDF, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ ok: true, mediaId: "media_upload_1" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/1234567890/media");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer meta-access-token");
  });

  it("returns ok: false for empty PDF", async () => {
    const fetchImpl = vi.fn();
    const result = await uploadWhatsAppDocument(Buffer.alloc(0), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
