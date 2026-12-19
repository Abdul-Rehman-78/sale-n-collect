export function fmtDecimal(n: number) {
  return new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n || 0);
}

export function formatPrintDate(iso: string) {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function formatPrintTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-PK", { hour12: false });
}

export function addDaysIso(iso: string, days: number) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function pkr(n: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(n || 0);
}

export function formatNumber(n: number) {
  if (!n) return "";
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(n);
}

export function formatDigitsWithCommas(digits: string) {
  if (!digits) return "";
  const [whole, fraction] = digits.split(".");
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction !== undefined ? `${withCommas}.${fraction}` : withCommas;
}

export function parseFormattedNumber(value: string) {
  const cleaned = value.replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function nowIso() {
  return new Date().toISOString();
}

export function validateNtn(ntn: string) {
  const v = ntn.replace(/\s/g, "");
  const digits = v.replace(/-/g, "");
  if (/^\d{13}$/.test(digits)) return true;
  // FBR DI accepts 7-digit NTN (sandbox samples) or 7+check digit (8 digits).
  if (/^\d{7}$/.test(digits)) return true;
  // Company NTNs with letters are accepted as entered.
  if (/[A-Za-z]/.test(v) && /^[A-Za-z0-9-]{3,20}$/.test(v)) return true;
  return /^\d{7}-?\d$/.test(v) || /^\d{8}$/.test(digits);
}

export function validateCnic(cnic: string) {
  const v = cnic.replace(/[\s-]/g, "");
  return /^\d{13}$/.test(v);
}

export function validateStrn(strn: string) {
  const v = strn.replace(/[\s-]/g, "");
  return !v || /^\d{13}$/.test(v);
}

/** STRN is 13 digits printed as XX-XX-XXXX-XXX-XX. Hyphens are added as the digits are typed. */
export function formatStrnInputAsYouType(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 13);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8), d.slice(8, 11), d.slice(11, 13)]
    .filter((group) => group.length > 0)
    .join("-");
}

/**
 * NTN entry mask. Digits get a hyphen after the 7th (1234567-8) and stop at 8 digits; saving keeps the first 7.
 * Some companies have letters in their NTN (for example D123456789). Those keep their letters, and the hyphen
 * goes before the last character once there are 8 characters (D12345678-9), up to 20 characters.
 */
export function formatNtnInputAsYouType(raw: string) {
  const text = raw.replace(/\s/g, "");
  if (/[A-Za-z]/.test(text)) {
    const chars = text.replace(/-/g, "").slice(0, 20);
    if (chars.length <= 7) return chars;
    return `${chars.slice(0, -1)}-${chars.slice(-1)}`;
  }
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 7) return digits;
  return `${digits.slice(0, 7)}-${digits.slice(7)}`;
}

/** CNIC #####-#######-# (13 digits). */
export function formatCnicInputAsYouType(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

/** Company seller field accepts NTN or 13-digit CNIC. */
export function formatNtnOrCnicInputAsYouType(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length > 8) return formatCnicInputAsYouType(raw);
  return formatNtnInputAsYouType(raw);
}

/**
 * Stored and printed NTN: the first 7 digits. A check digit after the hyphen (1234567-8) is dropped.
 * A 13-digit value is an individual's CNIC and is returned in CNIC format.
 */
/** How a stored NTN, CNIC, or STRN is shown in lists and forms. */
export function partyTaxDisplay(field: "ntn" | "cnic" | "strn", value: string) {
  if (!value) return "";
  if (field === "ntn") return normalizeNtn(value);
  if (field === "cnic") return formatCnicInputAsYouType(value.replace(/\D/g, ""));
  return formatStrnInputAsYouType(value);
}

export function normalizeNtn(ntn: string) {
  const trimmed = ntn.replace(/\s/g, "");
  if (/[A-Za-z]/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/-/g, "");
  if (/^\d{13}$/.test(digits)) return formatCnicInputAsYouType(digits);
  if (/^\d{7}$/.test(digits) || /^\d{8}$/.test(digits)) return digits.slice(0, 7);
  if (/^\d{7}-\d$/.test(trimmed)) return trimmed.slice(0, 7);
  return trimmed;
}
