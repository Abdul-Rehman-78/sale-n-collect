import { isValidPhone, normalizePhone } from "@/lib/phone";

/** WhatsApp glyph (single path, shared by the templates preview and the print HTML). */
export const WHATSAPP_ICON_PATH =
  "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.347-.347.52-.52.174-.174.232-.298.347-.497.115-.198.058-.371-.03-.52-.086-.148-.66-1.59-.905-2.17-.238-.57-.48-.494-.66-.503-.171-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z";

/** Phone (call) glyph — stroke-based, Lucide-style. */
export const PHONE_ICON_PATH =
  "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z";

export type BrandingPhone = {
  /** Text as entered, e.g. `+92 335 2003222`. */
  display: string;
  /** `https://wa.me/…` when the number can open a WhatsApp chat, else null. */
  waHref: string | null;
};

/**
 * The Customization phone field may hold several numbers separated by `/`, `,`,
 * `;`, `|`, or `&`. Each part becomes its own click-to-WhatsApp contact.
 */
export function brandingPhones(phone: string): BrandingPhone[] {
  return phone
    .split(/[/,;|&]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((display) => ({ display, waHref: whatsappHref(display) }));
}

function whatsappHref(display: string): string | null {
  if (isValidPhone(display)) {
    try {
      return `https://wa.me/${normalizePhone(display).replace("+", "")}`;
    } catch {
      // Fall through to the digits-only attempt.
    }
  }
  const digits = display.replace(/\D/g, "");
  if (digits.length >= 10 && digits.length <= 15 && !digits.startsWith("0")) {
    return `https://wa.me/${digits}`;
  }
  return null;
}

/** Header contact row — primary numbers first, then the secondary number. */
export function brandingContactNumbers(phone: string, secondaryPhone: string): BrandingPhone[] {
  return [...brandingPhones(phone), ...brandingPhones(secondaryPhone)];
}
