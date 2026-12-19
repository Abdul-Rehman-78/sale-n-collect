import "server-only";

import { invokeProvidersWithCredentialFailover } from "@/lib/llm/config/llm-credential-failover";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";

export async function composeDocumentEmailWithAi(params: {
  tenantId: string;
  documentSummary: string;
  draftSubject: string;
  draftBody: string;
}): Promise<{ subject: string; bodyText: string } | null> {
  const providers = await resolveLlmRuntimeProviders(params.tenantId, "insights_assistant");
  if (!providers.length) return null;

  const prompt = `You write short formal business emails for a Pakistani ERP. Keep the body minimal (at most 4 short paragraphs, under 90 words). Do not list line items (a PDF is attached). Keep facts and numbers exactly as given.

Subject line rules: if a purchase order (PO) number appears in the draft subject or body, the subject MUST lead with "Invoice {number} against PO {po}" (include DC if mentioned). If there is no PO, use "{Company name} – Sales invoice {number} ({amount})".

Output ONLY JSON: {"subject":"...","bodyText":"..."}.

Document context:
${params.documentSummary}

Draft subject: ${params.draftSubject}

Draft body:
${params.draftBody}`;

  const { result: text } = await invokeProvidersWithCredentialFailover({
    providers,
    logPrefix: "document-email-compose",
    invoke: async (entry) => {
      const cred = entry.credentials as { apiKey?: string };
      const apiKey = cred.apiKey?.trim();
      if (!apiKey) throw new Error("Missing API key");
      const url =
        entry.provider === "groq"
          ? "https://api.groq.com/openai/v1/chat/completions"
          : "https://api.openai.com/v1/chat/completions";
      if (entry.provider !== "openai" && entry.provider !== "groq") {
        throw new Error(`Unsupported provider ${entry.provider}`);
      }
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: entry.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.3,
        }),
      });
      if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return json.choices?.[0]?.message?.content?.trim() ?? "";
    },
  });

  if (!text) return null;
  try {
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim()) as {
      subject?: string;
      bodyText?: string;
    };
    if (!parsed.subject || !parsed.bodyText) return null;
    return { subject: parsed.subject.trim(), bodyText: parsed.bodyText.trim() };
  } catch {
    return null;
  }
}
