/** One entry of `statuses[].errors` in a Meta WhatsApp webhook. */
export type WhatsAppStatusError = {
  code?: number;
  title?: string;
  message?: string;
  error_data?: { details?: string };
};

const KNOWN_REASONS: Record<number, string> = {
  130472: "WhatsApp held this message back as part of a Meta experiment on this number.",
  131026: "This number cannot receive the message: it is not on WhatsApp, uses an old app version, or has not accepted WhatsApp's latest terms.",
  131031: "This WhatsApp Business account is locked or restricted by Meta.",
  131042: "Meta could not bill this WhatsApp Business account. Check the payment method in Meta Business settings.",
  131045: "The sending phone number is not registered with WhatsApp.",
  131047: "More than 24 hours have passed since this customer last replied, so only an approved template can be sent.",
  131048: "Meta limited sending from this number because of spam reports.",
  131049: "Meta chose not to deliver this message to protect the recipient from too many business messages. Try again after 24 hours.",
  131050: "This customer has stopped marketing messages from your business.",
  131053: "WhatsApp could not use the attachment.",
  131056: "Too many messages were sent to this number in a short time. Try again later.",
};

/** Text stored on a failed message so the user sees why Meta did not deliver it. */
export function describeDeliveryFailure(errors: WhatsAppStatusError[] | undefined): string {
  const reason = errors?.[0];
  if (!reason) return "Delivery failed.";
  const code = typeof reason.code === "number" ? reason.code : undefined;
  const known = code === undefined ? undefined : KNOWN_REASONS[code];
  const text = known || reason.error_data?.details || reason.title || reason.message || "Delivery failed.";
  const trimmed = text.trim().replace(/\s+/g, " ");
  return code === undefined ? trimmed : `${trimmed} (Meta code ${code})`;
}

/** Meta error for a recipient that cannot receive WhatsApp messages at all (not on WhatsApp, old app, terms not accepted). */
export const NOT_ON_WHATSAPP_ERROR_CODE = 131026;

export function isNotOnWhatsAppFailure(errors: WhatsAppStatusError[] | undefined): boolean {
  return errors?.some((error) => error.code === NOT_ON_WHATSAPP_ERROR_CODE) ?? false;
}

/** True for the stored failure text of a send Meta rejected with 131026 (`Meta rejected the request (131026)…`). */
export function isNotOnWhatsAppMessage(text: string | null | undefined): boolean {
  return new RegExp(`\\b${NOT_ON_WHATSAPP_ERROR_CODE}\\b`).test(text ?? "");
}
