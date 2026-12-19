import { canonicalPhoneCandidate, isValidPhone, isValidSaudiMobile, normalizePhone } from "@/lib/phone";

export type PkMobile =
  | { ok: true; blank: true }
  | { ok: true; blank: false; e164: string }
  | { ok: false; message: string };

export const INVALID_MOBILE_MESSAGE =
  "Enter a valid mobile number with country code, for example +92 300 1234567 or +971 50 123 4567.";

/**
 * Parse a mobile number with the shared international detector (`@/lib/phone`).
 * Blank input is allowed; anything else must be a valid international E.164 (`+` / `00`)
 * or Pakistan/Saudi local mobile and normalizes to E.164.
 */
export function parsePkMobile(input: string | null | undefined): PkMobile {
  if (input == null || input.trim() === "") {
    return { ok: true, blank: true };
  }
  if (!isValidPhone(input)) {
    return { ok: false, message: INVALID_MOBILE_MESSAGE };
  }
  try {
    return { ok: true, blank: false, e164: normalizePhone(input) };
  } catch {
    return { ok: false, message: INVALID_MOBILE_MESSAGE };
  }
}

const PK_NATIONAL_LENGTH = 10;
const SA_NATIONAL_LENGTH = 9;

function pkLengthIssue(national: string): string | null {
  if (!/^\d+$/.test(national)) return "Phone number can only contain digits.";
  if (national.length < PK_NATIONAL_LENGTH) {
    return "Phone number is too short. Pakistan numbers have 10 digits after 0 or +92 (for example +92 300 1234567).";
  }
  if (national.length > PK_NATIONAL_LENGTH) {
    return "Phone number is too long. Pakistan numbers have 10 digits after 0 or +92.";
  }
  return null;
}

function saLengthIssue(national: string): string | null {
  if (!/^\d+$/.test(national)) return "Phone number can only contain digits.";
  if (national.length < SA_NATIONAL_LENGTH) {
    return "Phone number is too short. Saudi numbers have 9 digits after 0 or +966 (for example +966 56 123 4567).";
  }
  if (national.length > SA_NATIONAL_LENGTH) {
    return "Phone number is too long. Saudi numbers have 9 digits after 0 or +966.";
  }
  return null;
}

/**
 * Length check for a party phone (landline or mobile). Blank is allowed.
 * Accepts any country with `+` or `00` (8–15 digits), Saudi numbers (9 digits after 0 or +966),
 * and Pakistan numbers (10 digits after 0 or +92).
 * Returns an error message, or null when the length is valid.
 */
export function partyPhoneLengthIssue(input: string | null | undefined): string | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  const compact = canonicalPhoneCandidate(raw);
  if (compact.startsWith("+")) {
    const digits = compact.slice(1);
    if (!/^\d+$/.test(digits)) return "Phone number can only contain digits after +.";
    if (digits.startsWith("92")) return pkLengthIssue(digits.slice(2));
    if (digits.startsWith("966")) return saLengthIssue(digits.slice(3));
    return /^[1-9]\d{7,14}$/.test(digits) ? null : "Enter a valid phone number with its country code (8–15 digits).";
  }
  if (!/^\d+$/.test(compact)) return "Phone number can only contain digits.";
  if (compact.startsWith("00")) {
    return "Enter a valid phone number with its country code (8–15 digits).";
  }
  if (isValidSaudiMobile(compact)) return null;
  if (compact.startsWith("966")) return saLengthIssue(compact.slice(3));
  if (compact.startsWith("05")) return saLengthIssue(compact.slice(1));
  if (compact.startsWith("5")) return saLengthIssue(compact);
  if (compact.startsWith("0")) return pkLengthIssue(compact.slice(1));
  if (compact.length === 12 && compact.startsWith("92")) return pkLengthIssue(compact.slice(2));
  return pkLengthIssue(compact);
}
