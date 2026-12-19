import type { LlmCapability, LlmProvider } from "./llm-provider-fields";

/** Capabilities that send an image (`image_url` content part) to the model. */
const VISION_CAPABILITIES: ReadonlySet<LlmCapability> = new Set<LlmCapability>([
  "purchase_import_vision",
  "whatsapp_media_vision",
]);

/**
 * Cloudflare Workers AI non-chat modalities (embeddings, audio, image generation) that
 * do not implement the multimodal chat `messages[].content` array shape.
 */
const NON_CHAT_MODALITY_PATTERN =
  /(?:^|[/-])(?:bge|whisper|melotts|deepgram|flux|stable-diffusion|dreamshaper|lucid-origin)(?:$|[/-])|embedding/i;

/**
 * Checks whether a normalized Cloudflare Workers AI model ID belongs to a known text-only
 * model family that rejects image input (`image_url` content parts).
 */
function isKnownCloudflareTextOnlyModel(normalized: string): boolean {
  if (/llama-guard/i.test(normalized)) {
    return true;
  }
  if (/llama-(?:2\b|3(?:\.[0-3])?\b)/i.test(normalized) && !normalized.includes("vision")) {
    return true;
  }
  if (/gemma-(?:2b|7b|2-)/i.test(normalized)) {
    return true;
  }
  if (/mistral-7b|mistral-small-24b-instruct-2501/i.test(normalized)) {
    return true;
  }
  return /(?:gpt-oss|deepseek|qwq|coder|sqlcoder|tinyllama|phi-2|glm-4\.7-flash|granite-4\.0-h-micro)/i.test(
    normalized,
  );
}

const SUGGESTED_CLOUDFLARE_VISION_MODELS =
  "@cf/google/gemma-4-26b-a4b-it, @cf/meta/llama-3.2-11b-vision-instruct, or @cf/mistralai/mistral-small-3.1-24b-instruct";

/**
 * Returns a user-facing rejection message when a model cannot receive image input for the
 * given provider and capability, or `null` when the model is acceptable.
 * Only Cloudflare Workers AI is checked: other providers' chat models are image-capable by
 * default and are validated by their own probes.
 */
export function visionModelRejectionReason(
  provider: LlmProvider,
  capability: LlmCapability,
  model: string,
): string | null {
  if (!VISION_CAPABILITIES.has(capability) || provider !== "cloudflare_workers_ai") {
    return null;
  }
  const trimmed = model.trim();
  const normalized = trimmed.toLowerCase();
  if (NON_CHAT_MODALITY_PATTERN.test(normalized)) {
    return `Model "${trimmed}" does not support image input and cannot be used for ${capability} on Cloudflare Workers AI. Choose a vision-capable model such as ${SUGGESTED_CLOUDFLARE_VISION_MODELS}.`;
  }
  if (isKnownCloudflareTextOnlyModel(normalized)) {
    return `Model "${trimmed}" is text-only and cannot be used for ${capability} on Cloudflare Workers AI. Choose a vision-capable model such as ${SUGGESTED_CLOUDFLARE_VISION_MODELS}.`;
  }
  return null;
}
