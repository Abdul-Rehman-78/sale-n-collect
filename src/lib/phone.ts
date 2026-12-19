export const DEFAULT_PHONE_COUNTRY_CODE = "+92";

export type PhoneCountry = "PK" | "SA";

const COUNTRY_CALLING_CODES: Record<PhoneCountry, string> = {
  PK: "92",
  SA: "966",
};

const COUNTRY_E164_PREFIX: Record<PhoneCountry, string> = {
  PK: "+92",
  SA: "+966",
};

const NATIVE_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

function digitsOnly(input: string): string {
  return input.replace(/\D/g, "");
}

/**
 * Turns a phone number copied from WhatsApp, a contact card, a spreadsheet, or a message into plain
 * `+digits` / `digits`. Strips spaces, brackets, dots, dashes, slashes, a `(0)` trunk digit, `tel:`
 * prefixes, and invisible direction marks, and normalizes Arabic-Indic/Persian digits. Keeps letters
 * and unexpected symbols so invalid inputs such as "abc" or emojis are still rejected.
 */
export function cleanPhoneInput(input: string | null | undefined): string {
  return (input ?? "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\uFE0E\uFE0F]/g, "")
    .replace(/[٠-٩۰-۹]/g, (digit) => NATIVE_DIGITS[digit] ?? digit)
    .replace(/^\s*(?:tel|whatsapp|sms):/i, "")
    .replace(/\(\s*0\s*\)/g, "")
    .replace(/[\s()./\u00AD\u2010-\u2015\u2212-]/g, "");
}

/**
 * Cleans pasted formatting and converts an international `00` dialing prefix (`00971…`) to `+` (`+971…`).
 */
export function canonicalPhoneCandidate(input: string | null | undefined): string {
  const cleaned = cleanPhoneInput(input);
  return /^00[1-9]/.test(cleaned) ? `+${cleaned.slice(2)}` : cleaned;
}

/**
 * Infer country from digit-only input using local mobile prefixes.
 * `03…` / `3…` → Pakistan; `05…` / `5…` → Saudi Arabia; `92…` / `966…` when long enough.
 */
export function detectPhoneCountryFromDigits(digits: string): PhoneCountry | null {
  if (!digits) {
    return null;
  }

  if (digits.startsWith("966")) {
    return "SA";
  }

  if (digits.startsWith("92")) {
    return "PK";
  }

  if (digits.startsWith("05")) {
    return "SA";
  }

  if (digits.startsWith("03")) {
    return "PK";
  }

  if (digits.startsWith("0")) {
    return null;
  }

  if (digits.startsWith("5")) {
    return "SA";
  }

  if (digits.startsWith("3")) {
    return "PK";
  }

  return null;
}

/** Strip input to national mobile digits for the detected or supplied country. */
export function stripToNationalDigits(
  input: string,
  country?: PhoneCountry,
): string {
  const digits = digitsOnly(input);
  const resolvedCountry = country ?? detectPhoneCountryFromDigits(digits);

  if (resolvedCountry === "SA") {
    if (digits.startsWith("966")) {
      return digits.slice(3);
    }
    if (digits.startsWith("0")) {
      return digits.slice(1);
    }
    return digits;
  }

  if (resolvedCountry === "PK") {
    if (digits.startsWith("92")) {
      return digits.slice(2);
    }
    if (digits.startsWith("0")) {
      return digits.slice(1);
    }
    return digits;
  }

  if (digits.startsWith("92") && digits.length >= 12) {
    return digits.slice(2);
  }

  if (digits.startsWith("0")) {
    return digits.slice(1);
  }

  return digits;
}

/** Pakistan mobile: `03xx` (11-digit domestic) or `3xx` (10-digit). */
export function isValidPakistanMobile(input: string): boolean {
  const national = stripToNationalDigits(input, "PK");
  return /^3\d{9}$/.test(national);
}

/** Saudi mobile: `05x` (10-digit domestic) or `5x` (9-digit national). */
export function isValidSaudiMobile(input: string): boolean {
  const national = stripToNationalDigits(input, "SA");
  return /^5\d{8}$/.test(national);
}

/** E.164 with leading `+` and 8–15 digits (ITU max). Accepts pasted formatting and `00` dialing prefix. */
export function isValidE164(input: string): boolean {
  const normalized = canonicalPhoneCandidate(input);
  return /^\+[1-9]\d{7,14}$/.test(normalized);
}

/** Accept any international E.164 (`+` or `00`) or Pakistan / Saudi local mobile formats. */
export function isValidPhone(input: string): boolean {
  const candidate = canonicalPhoneCandidate(input);
  if (!candidate) {
    return false;
  }

  if (candidate.startsWith("+")) {
    return /^\+[1-9]\d{7,14}$/.test(candidate);
  }

  if (!/^\d+$/.test(candidate)) {
    return false;
  }

  const country = detectPhoneCountryFromDigits(candidate);
  if (country === "SA") {
    return isValidSaudiMobile(candidate);
  }

  if (country === "PK") {
    return isValidPakistanMobile(candidate);
  }

  return isValidPakistanMobile(candidate) || isValidSaudiMobile(candidate);
}

/** Normalize to E.164. Any country via `+`/`00` uses its country code; local formats infer PK/SA. */
export function normalizePhone(input: string): string {
  const candidate = canonicalPhoneCandidate(input);
  if (!candidate) {
    throw new Error("Invalid phone number");
  }

  if (candidate.startsWith("+")) {
    if (!/^\+[1-9]\d{7,14}$/.test(candidate)) {
      throw new Error("Invalid phone number");
    }
    return candidate;
  }

  if (!/^\d+$/.test(candidate)) {
    throw new Error("Invalid phone number");
  }

  const country = detectPhoneCountryFromDigits(candidate);

  if (country === "SA") {
    if (!isValidSaudiMobile(candidate)) {
      throw new Error("Invalid phone number");
    }
    const national = stripToNationalDigits(candidate, "SA");
    return `${COUNTRY_E164_PREFIX.SA}${national}`;
  }

  if (country === "PK") {
    if (!isValidPakistanMobile(candidate)) {
      throw new Error("Invalid phone number");
    }
    const national = stripToNationalDigits(candidate, "PK");
    return `${COUNTRY_E164_PREFIX.PK}${national}`;
  }

  if (isValidPakistanMobile(candidate)) {
    const national = stripToNationalDigits(candidate, "PK");
    return `${COUNTRY_E164_PREFIX.PK}${national}`;
  }

  if (isValidSaudiMobile(candidate)) {
    const national = stripToNationalDigits(candidate, "SA");
    return `${COUNTRY_E164_PREFIX.SA}${national}`;
  }

  throw new Error("Invalid phone number");
}

/** Meta WhatsApp API `to` field — E.164 without leading `+`. */
export function toWhatsAppApi(e164: string): string {
  if (!e164.startsWith("+")) {
    throw new Error("Expected E.164 phone number");
  }

  return e164.slice(1);
}

function formatNationalForDisplay(country: PhoneCountry, national: string): string {
  if (country === "PK" && national.length === 10 && national.startsWith("3")) {
    return `0${national.slice(0, 3)} ${national.slice(3)}`;
  }

  if (country === "SA" && national.length === 9 && national.startsWith("5")) {
    return `0${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`;
  }

  return national;
}

/** Human-readable domestic format, e.g. `0300 1234567` or `056 123 4567`. */
export function formatDisplayPhone(e164: string): string {
  if (e164.startsWith("+92")) {
    const national = e164.slice(3);
    return formatNationalForDisplay("PK", national);
  }

  if (e164.startsWith("+966")) {
    const national = e164.slice(4);
    return formatNationalForDisplay("SA", national);
  }

  return e164;
}

function formatDetectedPhoneInput(country: PhoneCountry, digits: string): string {
  const callingCode = COUNTRY_CALLING_CODES[country];
  let national = digits;

  if (national.startsWith(callingCode)) {
    national = national.slice(callingCode.length);
  } else if (national.startsWith("0")) {
    national = national.slice(1);
  }

  if (!national) {
    return `+${callingCode}`;
  }

  return `+${callingCode} ${national}`;
}

/**
 * Formats partial phone input to show a detected international prefix as the user types.
 * Leaves email-shaped input unchanged.
 */
export function formatPhoneInputAsYouType(input: string): string {
  if (input.includes("@")) {
    return input;
  }

  const trimmed = input.trimStart();
  if (!trimmed) {
    return input;
  }

  const candidate = canonicalPhoneCandidate(trimmed);
  if (candidate.startsWith("+")) {
    const digits = digitsOnly(candidate);
    const country = detectPhoneCountryFromDigits(digits);

    if (country) {
      const callingCode = COUNTRY_CALLING_CODES[country];
      if (digits.startsWith(callingCode)) {
        const national = digits.slice(callingCode.length);
        return national ? `+${callingCode} ${national}` : `+${callingCode}`;
      }
    }

    const plusBody = candidate.slice(1);
    return plusBody ? `+${plusBody}` : "+";
  }

  const digits = digitsOnly(candidate);
  if (!digits) {
    return trimmed;
  }

  const country = detectPhoneCountryFromDigits(digits);
  if (!country) {
    return trimmed;
  }

  return formatDetectedPhoneInput(country, digits);
}

export const DISPLAY_PHONE_INVALID_MESSAGE = "Enter a valid mobile number, for example +92 300 1234567.";

/**
 * As-you-type display for a WhatsApp number.
 * Pakistan groups as `+92 303 9742521`. Saudi groups as `+966 56 123 4567`.
 */
export function formatDisplayPhoneInput(input: string): string {
  const formatted = formatPhoneInputAsYouType(input);
  if (formatted.startsWith("+92")) {
    const national = digitsOnly(formatted).slice(2);
    if (!national) return "+92";
    if (national.length <= 3) return `+92 ${national}`;
    return `+92 ${national.slice(0, 3)} ${national.slice(3)}`;
  }
  if (formatted.startsWith("+966")) {
    const national = digitsOnly(formatted).slice(3);
    if (!national) return "+966";
    if (national.length <= 2) return `+966 ${national}`;
    if (national.length <= 5) return `+966 ${national.slice(0, 2)} ${national.slice(2)}`;
    return `+966 ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`;
  }
  return formatted;
}

function isPartialDisplayPhone(input: string): boolean {
  const candidate = canonicalPhoneCandidate(input);
  if (!candidate || candidate === "+" || candidate === "0" || candidate === "00") return true;
  if (!/^\+?\d+$/.test(candidate)) return false;

  const digits = digitsOnly(candidate);
  if (!digits) return false;

  if (!candidate.startsWith("+")) {
    if (digits.startsWith("0") && digits[1] !== "3" && digits[1] !== "5") return false;
    if (!digits.startsWith("0") && !digits.startsWith("3") && !digits.startsWith("5")) return false;
  }

  if (digits.startsWith("92") || (!candidate.startsWith("+") && (digits.startsWith("03") || digits.startsWith("3")))) {
    const national = digits.startsWith("92") ? digits.slice(2) : stripToNationalDigits(candidate, "PK");
    return national.length < 10 && (national.length === 0 || /^3\d*$/.test(national));
  }

  if (digits.startsWith("966") || (!candidate.startsWith("+") && (digits.startsWith("05") || digits.startsWith("5")))) {
    const national = digits.startsWith("966") ? digits.slice(3) : stripToNationalDigits(candidate, "SA");
    return national.length < 9 && (national.length === 0 || /^5\d*$/.test(national));
  }

  return candidate.startsWith("+") && digits.length < 8;
}

/** Pakistan and Saudi numbers must match the mobile pattern. Other countries use E.164. */
function isAcceptableDisplayPhone(input: string): boolean {
  const candidate = canonicalPhoneCandidate(input);
  if (!isValidPhone(candidate)) return false;
  const digits = digitsOnly(candidate);
  if (digits.startsWith("92")) return isValidPakistanMobile(candidate);
  if (digits.startsWith("966")) return isValidSaudiMobile(candidate);
  return true;
}

/** Null while the field is blank or still a plausible partial mobile number. */
export function displayPhoneInputError(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || isAcceptableDisplayPhone(trimmed) || isPartialDisplayPhone(trimmed)) return null;
  return DISPLAY_PHONE_INVALID_MESSAGE;
}

/** Blank is allowed. A complete number is stored in display format. */
export function normalizeDisplayPhone(
  input: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = input.trim();
  if (!trimmed) return { ok: true, value: "" };
  if (!isAcceptableDisplayPhone(trimmed)) return { ok: false, message: DISPLAY_PHONE_INVALID_MESSAGE };
  return { ok: true, value: formatDisplayPhoneInput(trimmed) };
}
