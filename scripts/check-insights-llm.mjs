import { createDecipheriv } from "node:crypto";
import { resolveLlmRuntimeConfigFromSettings } from "../src/lib/llm/config/llm-provider-support-matrix.ts";

function decryptLlmSecret(ciphertext) {
  const raw = process.env.LLM_SECRETS_ENCRYPTION_KEY?.trim();
  let key = Buffer.from(raw, "base64");
  if (key.length !== 32) key = Buffer.from(raw, "hex");
  const parts = ciphertext.split(":");
  const iv = Buffer.from(parts[1], "base64url");
  const encrypted = Buffer.from(parts[2], "base64url");
  const tag = Buffer.from(parts[3], "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
const res = await fetch(`${url}/rest/v1/AppLlmProviderSettings?id=eq.default&select=*`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
const [appSettings] = await res.json();
if (!appSettings) {
  console.log("NO_APP_LLM_ROW");
  process.exit(1);
}

for (const cap of ["insights_assistant", "insights_narration"]) {
  try {
    const cfg = resolveLlmRuntimeConfigFromSettings({
      capability: cap,
      tenantId: "demo",
      appSettings,
      companySettings: null,
      decryptSecret: decryptLlmSecret,
    });
    console.log(
      cap,
      "OK",
      cfg.providers.map((p) => `${p.provider}:${p.model}`).join(" | ")
    );
  } catch (e) {
    console.log(cap, "FAIL", e?.message ?? e);
  }
}
