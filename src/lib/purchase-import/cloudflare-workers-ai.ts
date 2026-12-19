import "server-only";

/** Meta Llama vision models on Workers AI may require a one-time agreement call per account. */
export function cloudflareModelRequiresMetaLicense(modelId: string): boolean {
  const normalized = modelId.trim().toLowerCase();
  return (
    normalized.includes("llama-3.2-11b-vision-instruct") ||
    normalized.includes("llama-3.2-90b-vision-instruct")
  );
}

function isCloudflareModelAgreementAccepted(body: string): boolean {
  const lower = body.toLowerCase();
  return (
    lower.includes("thank you for agreeing") || lower.includes("you may now use the model")
  );
}

const agreedModelKeys = new Set<string>();

function agreementCacheKey(accountId: string, modelId: string): string {
  return `${accountId}:${modelId.trim()}`;
}

/** Model id stays as path segments (do not encode `@` or `/`). */
export function buildCloudflareWorkersAiRunUrl(accountId: string, modelId: string): string {
  const normalizedModel = modelId.trim().replace(/^\/+/, "");
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId.trim(),
  )}/ai/run/${normalizedModel}`;
}

export async function ensureCloudflareMetaModelAgreement(
  modelId: string,
  credentials: { accountId: string; apiToken: string },
): Promise<void> {
  if (!cloudflareModelRequiresMetaLicense(modelId)) {
    return;
  }

  const cacheKey = agreementCacheKey(credentials.accountId, modelId);
  if (agreedModelKeys.has(cacheKey)) {
    return;
  }

  const url = buildCloudflareWorkersAiRunUrl(credentials.accountId, modelId);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${credentials.apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt: "agree" }),
  });

  if (!response.ok) {
    const body = await response.text();
    if (isCloudflareModelAgreementAccepted(body)) {
      agreedModelKeys.add(cacheKey);
    }
    return;
  }

  agreedModelKeys.add(cacheKey);
}

export function extractCloudflareWorkersAiText(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "";
  }
  const root = payload as Record<string, unknown>;
  const result = root.result;
  if (typeof result === "string") {
    return result.trim();
  }
  if (!result || typeof result !== "object") {
    return "";
  }
  const r = result as Record<string, unknown>;
  if (typeof r.response === "string" && r.response.trim()) {
    return r.response.trim();
  }
  const choices = r.choices;
  if (Array.isArray(choices)) {
    const first = choices[0] as { message?: { content?: string } } | undefined;
    const content = first?.message?.content;
    if (typeof content === "string" && content.trim()) {
      return content.trim();
    }
  }
  const message = r.message as { content?: string } | undefined;
  if (typeof message?.content === "string" && message.content.trim()) {
    return message.content.trim();
  }
  return "";
}
