import { cleanPhoneInput } from "@/lib/phone";
import { parsePkMobile } from "@/lib/phone-pk";

export type BillingPhone =
  | { ok: true; e164: string }
  | { ok: false; reason: "missing" | "invalid" };

/**
 * Collections reminder numbers. Accepts any international E.164 (`+` or `00` prefix, in any
 * common pasted layout) as well as Pakistan (`03xx`/`3xx`) and Saudi (`05x`/`5x`) local mobiles.
 * Blank and invalid numbers are not selectable for WhatsApp billing.
 */
export function billingPhone(input: string | null | undefined): BillingPhone {
  const parsed = parsePkMobile(input);
  if (!parsed.ok) return { ok: false, reason: "invalid" };
  if (parsed.blank) return { ok: false, reason: "missing" };
  return { ok: true, e164: parsed.e164 };
}

export const RETRY_PHONE_INVALID_MESSAGE =
  "Enter a valid mobile number. Pakistan: 0300 1234567. Other countries: start with + and the country code, for example +971 50 123 4567.";

export { cleanPhoneInput as cleanPastedPhone };

/**
 * A number typed or pasted to correct a failed message. Delegates to `billingPhone`, which now
 * cleans pasted formatting and accepts any `+` or `00` international number as well as PK/SA local formats.
 */
export function billingRetryPhone(input: string | null | undefined): BillingPhone {
  return billingPhone(input);
}
