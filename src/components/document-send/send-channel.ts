/**
 * Shared channel vocabulary for every "send an invoice / document" dialog (Sales, Pending Cash, Board,
 * Email Billing, Recurring), so each one decides channels the same way.
 */
export type SendChannel = "email" | "whatsapp";
export type SendChannelMode = SendChannel | "both";

/** WhatsApp is removed from the ERP for now. Set to true to bring the channel back in every send dialog. */
export const WHATSAPP_CHANNEL_ENABLED = false;

export type ChannelAvailability = {
  email: { available: boolean; reason?: string };
  whatsapp: { available: boolean; reason?: string };
};

/** Availability with the WhatsApp channel forced off while it is removed. */
function effectiveAvailability(availability: ChannelAvailability): ChannelAvailability {
  if (WHATSAPP_CHANNEL_ENABLED) return availability;
  return { ...availability, whatsapp: { available: false, reason: "WhatsApp is turned off." } };
}

export function channelsOf(mode: SendChannelMode): SendChannel[] {
  return mode === "both" ? ["email", "whatsapp"] : [mode];
}

/** The mode to start in: the caller's preset when it can be used, else the first channel that is available. */
export function initialChannelMode(preset: SendChannelMode | undefined, availability: ChannelAvailability): SendChannelMode {
  const available = effectiveAvailability(availability);
  const want = channelsOf(preset ?? "email");
  const usable = want.filter((channel) => available[channel].available);
  if (usable.length === 2) return "both";
  if (usable[0]) return usable[0];
  return "email";
}

/** Button label for the primary action. */
export function sendActionLabel(mode: SendChannelMode, count: number, opts?: { merging?: boolean; reminder?: boolean }): string {
  const noun = opts?.reminder ? "reminder" : "invoice";
  if (opts?.merging) return "Merge and send";
  const plural = count === 1 ? noun : `${noun}s`;
  const where = mode === "both" ? "by email + WhatsApp" : mode === "whatsapp" ? "on WhatsApp" : "by email";
  return count > 1 ? `Send ${count.toLocaleString("en-PK")} ${plural} ${where}` : `Send ${noun} ${where}`;
}
