import { createHash } from "node:crypto";

/** One database creation identity per company import, including recovery retries. */
export function purchaseImportDraftId(tenantId: string, importId: string) {
  const hex = createHash("sha256").update(`purchase-import:${tenantId}:${importId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
