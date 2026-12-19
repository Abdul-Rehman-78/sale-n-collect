import { BANK_ACCOUNT_METHOD_PREFIX } from "@/lib/company-bank-accounts";

export function paymentMethodLabel(method: string) {
  // Saved-account transfers store a readable snapshot: "bank_transfer|<bank> · <account>".
  if (method.startsWith(BANK_ACCOUNT_METHOD_PREFIX)) return method.slice(BANK_ACCOUNT_METHOD_PREFIX.length);
  return method.replaceAll("_", " ");
}
