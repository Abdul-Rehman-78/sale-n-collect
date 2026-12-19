import { FBR_ENDPOINTS, FBR_SANDBOX_ENVIRONMENT } from "@/lib/fbr-constants";
import { fbrOutboundFetch } from "@/lib/fbr-http";
import { parseSandboxCredentialInput } from "@/lib/fbr-sandbox-credential";

export type SandboxCredentialProbe = { ok: boolean; message: string; details: string };

async function probeFbrSandboxToken(token: string, url: string, label: string) {
  const res = await fbrOutboundFetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
    },
    body: "{}",
  });
  if (res.status === 401) return `${label}: HTTP 401 — token rejected`;
  return `${label}: HTTP ${res.status} — gateway reachable, token accepted`;
}

export async function describeSandboxTokenProbe(token: string): Promise<SandboxCredentialProbe> {
  try {
    const [validateLine, postLine] = await Promise.all([
      probeFbrSandboxToken(token, FBR_ENDPOINTS.validateSandbox, FBR_SANDBOX_ENVIRONMENT.validateLabel),
      probeFbrSandboxToken(token, FBR_ENDPOINTS.postSandbox, FBR_SANDBOX_ENVIRONMENT.postLabel),
    ]);
    const ok = !validateLine.includes("401") && !postLine.includes("401");
    return {
      ok,
      message: ok
        ? "Both PRAL sandbox endpoints accepted your security token."
        : "PRAL returned 401 on one or both endpoints — re-copy the token from the PRAL portal.",
      details: `${validateLine}\n${postLine}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not reach PRAL sandbox APIs.",
      details: "",
    };
  }
}

export function sandboxCredentialProbeError(
  postCredential: string,
  validateCredential: string,
): SandboxCredentialProbe {
  const post = parseSandboxCredentialInput(postCredential);
  const validate = parseSandboxCredentialInput(validateCredential);
  if (post.kind === "url" || validate.kind === "url") {
    return {
      ok: false,
      message: "API links match PRAL sandbox URLs, but a security token is required to test authentication.",
      details: "Paste your Sandbox Security Token from PRAL in either field, then run the test again.",
    };
  }
  return {
    ok: false,
    message: "Paste your PRAL sandbox security token (token or link fields above) before testing.",
    details: "",
  };
}
