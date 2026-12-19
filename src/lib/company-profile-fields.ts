import { validateNtn, validateStrn } from "@/lib/format";

export type CompanyProfileFieldInput = {
  name: string;
  ntn: string;
  strn?: string;
  address: string;
  province: string;
};

export function validateCompanyProfileFields(
  input: CompanyProfileFieldInput,
): { ok: true } | { ok: false; message: string } {
  const name = input.name?.trim();
  const ntn = input.ntn?.trim();
  const strn = input.strn?.trim() || "";
  const address = input.address?.trim();
  const province = input.province?.trim();

  if (!name) return { ok: false, message: "Company name is required." };
  if (!ntn || !validateNtn(ntn)) return { ok: false, message: "Enter a valid NTN (e.g. 1234567-8)." };
  if (strn && !validateStrn(strn)) return { ok: false, message: "STRN must be 13 digits." };
  if (!address) return { ok: false, message: "Business address is required for FBR invoicing." };
  if (!province) return { ok: false, message: "Province is required for FBR invoicing." };

  return { ok: true };
}
