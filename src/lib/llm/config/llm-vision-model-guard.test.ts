import { describe, expect, it } from "vitest";

import { visionModelRejectionReason } from "@/lib/llm/config/llm-vision-model-guard";

describe("visionModelRejectionReason", () => {
  it("rejects the text-only Llama 3.1 8B model for Cloudflare vision slots", () => {
    const reason = visionModelRejectionReason(
      "cloudflare_workers_ai",
      "purchase_import_vision",
      "@cf/meta/llama-3.1-8b-instruct-fp8-fast",
    );
    expect(reason).toMatch(/text-only/);
    expect(reason).toMatch(/purchase_import_vision/);
  });

  it("accepts verified Cloudflare vision models, ignoring case and whitespace", () => {
    expect(
      visionModelRejectionReason("cloudflare_workers_ai", "purchase_import_vision", "@cf/meta/llama-3.2-11b-vision-instruct"),
    ).toBeNull();
    expect(
      visionModelRejectionReason(
        "cloudflare_workers_ai",
        "whatsapp_media_vision",
        "  @CF/mistralai/mistral-small-3.1-24b-instruct ",
      ),
    ).toBeNull();
  });

  it("accepts multimodal Gemma 4, Gemma 3, Llama 4 Scout, and other vision-capable Cloudflare models", () => {
    expect(
      visionModelRejectionReason("cloudflare_workers_ai", "purchase_import_vision", "@cf/google/gemma-4-26b-a4b-it"),
    ).toBeNull();
    expect(
      visionModelRejectionReason(
        "cloudflare_workers_ai",
        "whatsapp_media_vision",
        "  @CF/google/gemma-4-26b-a4b-it ",
      ),
    ).toBeNull();
    expect(
      visionModelRejectionReason("cloudflare_workers_ai", "purchase_import_vision", "@cf/google/gemma-3-12b-it"),
    ).toBeNull();
    expect(
      visionModelRejectionReason(
        "cloudflare_workers_ai",
        "whatsapp_media_vision",
        "@cf/meta/llama-4-scout-17b-16e-instruct",
      ),
    ).toBeNull();
    expect(
      visionModelRejectionReason("cloudflare_workers_ai", "purchase_import_vision", "@cf/qwen/qwen3-vl-32b-instruct"),
    ).toBeNull();
  });

  it("rejects known text-only Cloudflare models on vision capabilities", () => {
    for (const model of [
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/meta/llama-3.2-3b-instruct",
      "@cf/google/gemma-2-9b-it",
      "@cf/openai/gpt-oss-120b",
      "@cf/zai-org/glm-4.7-flash",
    ]) {
      const reason = visionModelRejectionReason("cloudflare_workers_ai", "whatsapp_media_vision", model);
      expect(reason).toMatch(/text-only/);
    }
  });

  it("rejects non-chat modality Cloudflare models on vision capabilities", () => {
    for (const model of ["@cf/baai/bge-m3", "@cf/openai/whisper-large-v3-turbo"]) {
      const reason = visionModelRejectionReason("cloudflare_workers_ai", "purchase_import_vision", model);
      expect(reason).toMatch(/does not support image input/);
    }
  });

  it("does not restrict text capabilities on Cloudflare", () => {
    expect(
      visionModelRejectionReason("cloudflare_workers_ai", "purchase_import_text", "@cf/meta/llama-3.1-8b-instruct-fp8-fast"),
    ).toBeNull();
  });

  it("does not restrict other providers", () => {
    expect(visionModelRejectionReason("gemini", "purchase_import_vision", "gemini-3.6-flash")).toBeNull();
    expect(visionModelRejectionReason("openai", "whatsapp_media_vision", "gpt-4.1-mini")).toBeNull();
  });
});
