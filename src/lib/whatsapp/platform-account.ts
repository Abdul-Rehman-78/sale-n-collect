export const WHATSAPP_GRAPH_API_BASE = "https://graph.facebook.com/v21.0";

export type PlatformWhatsAppCredentials = {
  accessToken: string;
  phoneNumberId: string;
};

export function isPlatformWhatsAppEnabled(): boolean {
  return process.env.WHATSAPP_ENABLED === "true";
}

export function readPlatformWhatsAppCredentials(): PlatformWhatsAppCredentials | null {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!accessToken || !phoneNumberId) return null;
  return { accessToken, phoneNumberId };
}

export function whatsAppSkipMessage(
  reason: "disabled" | "unconfigured" | "company_not_ready",
): string {
  if (reason === "disabled") return "WhatsApp is disabled.";
  if (reason === "company_not_ready") return "This company's WhatsApp account is not ready.";
  return "WhatsApp is not configured.";
}
