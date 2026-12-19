import { FBR_ENDPOINTS } from "@/lib/fbr-constants";

/** Parse PRAL sandbox field: user may paste security token or the API URL from the portal. */
export function parseSandboxCredentialInput(
  raw: string
): { kind: "empty" } | { kind: "url"; value: string } | { kind: "token"; value: string } {
  const value = raw.trim();
  if (!value || value.startsWith("••")) return { kind: "empty" };
  if (/^https?:\/\//i.test(value)) return { kind: "url", value: value.replace(/\/+$/, "") };
  return { kind: "token", value };
}

function normalizeUrl(url: string) {
  return url.trim().replace(/\/+$/, "");
}

/** Combine post + validate inputs; returns token to persist (empty = leave existing). */
export function mergeSandboxTokenInputs(postRaw: string, validateRaw: string): string {
  const post = parseSandboxCredentialInput(postRaw);
  const validate = parseSandboxCredentialInput(validateRaw);

  if (post.kind === "url" && normalizeUrl(post.value) !== normalizeUrl(FBR_ENDPOINTS.postSandbox)) {
    throw new Error("Post field link does not match the PRAL sandbox post API URL.");
  }
  if (validate.kind === "url" && normalizeUrl(validate.value) !== normalizeUrl(FBR_ENDPOINTS.validateSandbox)) {
    throw new Error("Validate field link does not match the PRAL sandbox validate API URL.");
  }

  const tokens: string[] = [];
  for (const parsed of [post, validate]) {
    if (parsed.kind === "token") tokens.push(parsed.value);
  }
  const unique = [...new Set(tokens)];
  if (unique.length > 1) {
    throw new Error("Use the same sandbox security token for both APIs (or paste the token in one field only).");
  }
  return unique[0] ?? "";
}
