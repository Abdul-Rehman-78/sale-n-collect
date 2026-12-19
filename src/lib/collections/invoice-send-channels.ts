export const WHATSAPP_REMINDER_CHANNEL_MESSAGE = "WhatsApp reminders are sent from WhatsApp Billing.";

/** Collection invoice dispatch is email only. WhatsApp reminders use WhatsApp Billing. */
export function rejectCollectionWhatsAppChannel(channels: readonly string[]): string | null {
  return channels.includes("whatsapp") ? WHATSAPP_REMINDER_CHANNEL_MESSAGE : null;
}
