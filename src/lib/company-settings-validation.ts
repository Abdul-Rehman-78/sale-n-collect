import { validateNtn, validateStrn } from "@/lib/format";
import { PK_PROVINCES } from "@/lib/pk-provinces";

export type CompanyValues = {
  name: string; ntn: string; strn: string; address: string; province: string;
  phone: string; landline: string; email: string; bankDetails: string; posId: string;
};
export type CompanyFieldErrors = Partial<Record<keyof CompanyValues, string>>;

export function validateCompanySettings(input: {
  name: string; ntn: string; strn?: string; address: string; province: string; email?: string; bankDetails?: string;
}): { ok: true } | { ok: false; message: string; fieldErrors: CompanyFieldErrors } {
  const fieldErrors: CompanyFieldErrors = {};
  if (!input.name.trim()) fieldErrors.name = "Enter the company’s legal name.";
  if (!input.ntn.trim() || !validateNtn(input.ntn.trim())) fieldErrors.ntn = "Enter a valid NTN or CNIC.";
  if (input.strn?.trim() && !validateStrn(input.strn.trim())) fieldErrors.strn = "STRN must contain 13 digits.";
  if (!input.address.trim()) fieldErrors.address = "Enter the business address.";
  if (!PK_PROVINCES.some((province) => province === input.province.trim())) fieldErrors.province = "Select a province.";
  if (input.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) fieldErrors.email = "Enter a valid email address.";
  if ((input.bankDetails?.length ?? 0) > 1024) fieldErrors.bankDetails = "Bank details must be 1,024 characters or fewer.";
  const message = Object.values(fieldErrors)[0];
  return message ? { ok: false, message, fieldErrors } : { ok: true };
}
