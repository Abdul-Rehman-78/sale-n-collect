import type { WhatsAppTemplatePayload } from "@/lib/whatsapp/templates";

type BodyParam = { type: string; text: string; parameter_name?: string };

/** Fill `{{key}}` placeholders from the payload's body parameters (named first, then positional). */
export function renderWhatsAppBody(template: string, payload: WhatsAppTemplatePayload): string {
  const body = payload.template.components.find((c) => c.type === "body") as
    | { parameters: BodyParam[] }
    | undefined;
  const params = body?.parameters ?? [];
  return template.replace(/\{\{([^}]+)\}\}/g, (_match, key: string) => {
    const named = params.find((p) => p.parameter_name === key);
    if (named) return named.text;
    const positional = params[Number(key) - 1];
    return positional?.text ?? `{{${key}}}`;
  });
}
