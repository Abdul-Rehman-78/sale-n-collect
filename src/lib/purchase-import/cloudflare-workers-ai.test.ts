import { describe, expect, it } from "vitest";
import {
  cloudflareModelRequiresMetaLicense,
  extractCloudflareWorkersAiText,
} from "@/lib/purchase-import/cloudflare-workers-ai";

describe("cloudflareModelRequiresMetaLicense", () => {
  it("flags meta vision models", () => {
    expect(cloudflareModelRequiresMetaLicense("@cf/meta/llama-3.2-11b-vision-instruct")).toBe(
      true,
    );
    expect(cloudflareModelRequiresMetaLicense("@cf/meta/llama-3.3-70b-instruct-fp8-fast")).toBe(
      false,
    );
  });
});

describe("extractCloudflareWorkersAiText", () => {
  it("reads result.response", () => {
    expect(
      extractCloudflareWorkersAiText({ result: { response: '{"vendorName":"Acme"}' } }),
    ).toBe('{"vendorName":"Acme"}');
  });

  it("reads openai-style choices", () => {
    expect(
      extractCloudflareWorkersAiText({
        result: { choices: [{ message: { content: "hello" } }] },
      }),
    ).toBe("hello");
  });
});
