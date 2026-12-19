/** Company tenants whose seller NTN is sent to FBR without its trailing check digit. */
const SELLER_NTN_CHECK_DIGIT_TENANTS = new Set(["lake-city-mall-islamic-r-16b5405e"]);

/** Seller NTN for the fiscal payload: drops "-<check digit>" for the tenants listed above (D961978-4 -> D961978). */
export function sellerNtnForFbr(tenantId: string | null | undefined, ntn: string | null | undefined) {
  const value = (ntn || "").trim();
  if (!tenantId || !SELLER_NTN_CHECK_DIGIT_TENANTS.has(tenantId)) return value;
  const match = /^([A-Za-z]+\d+)-\d$/.exec(value);
  return match ? match[1] : value;
}

/** FBR accepts a 7-digit NTN or 13-digit CNIC. Safe to share with form matching. */
export function normalizeFbrRegNo(value: string | null | undefined) {
  // Registration numbers with letters (e.g. D961978-4) are sent exactly as entered.
  if (/[A-Za-z]/.test(value || "")) return (value || "").replace(/\s/g, "");
  const digits = (value || "").replace(/[\s-]/g, "");
  if (!digits) return "";
  if (/^\d{13}$/.test(digits)) return digits;
  if (/^\d{7,8}$/.test(digits)) return digits.slice(0, 7);
  return digits.replace(/\D/g, "").slice(0, 13);
}
