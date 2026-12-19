export const PURCHASE_IMPORT_PDF_MIME = "application/pdf";

export const PURCHASE_IMPORT_IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export type PurchaseImportImageMime = (typeof PURCHASE_IMPORT_IMAGE_MIMES)[number];

export const PURCHASE_IMPORT_ACCEPTED_MIMES = [
  PURCHASE_IMPORT_PDF_MIME,
  ...PURCHASE_IMPORT_IMAGE_MIMES,
] as const;

export type PurchaseImportAcceptedMime = (typeof PURCHASE_IMPORT_ACCEPTED_MIMES)[number];

const EXTENSION_TO_MIME: Record<string, PurchaseImportAcceptedMime> = {
  pdf: PURCHASE_IMPORT_PDF_MIME,
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

/** @deprecated Use `isAcceptedPurchaseImportMime`. */
export const ACCEPTED_PURCHASE_MIME = PURCHASE_IMPORT_PDF_MIME;

export function isAcceptedPurchaseImportMime(mime: string): boolean {
  return (PURCHASE_IMPORT_ACCEPTED_MIMES as readonly string[]).includes(mime);
}

export function isPurchaseImportImageMime(mime: string): boolean {
  return mime.startsWith("image/");
}

export function mimeFromFileName(fileName: string): PurchaseImportAcceptedMime | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TO_MIME[ext] ?? null;
}

export function resolvePurchaseImportMimeType(file: File): PurchaseImportAcceptedMime | null {
  const declared = file.type?.trim();
  if (declared && isAcceptedPurchaseImportMime(declared)) {
    return declared as PurchaseImportAcceptedMime;
  }
  return mimeFromFileName(file.name);
}

export function purchaseImportStorageExtension(
  mimeType: string,
  fileName: string,
): string {
  if (mimeType === PURCHASE_IMPORT_PDF_MIME) {
    return "pdf";
  }
  if (mimeType === "image/jpeg") {
    return "jpg";
  }
  if (mimeType === "image/png") {
    return "png";
  }
  if (mimeType === "image/webp") {
    return "webp";
  }
  if (mimeType === "image/gif") {
    return "gif";
  }
  const fromName = fileName.split(".").pop()?.toLowerCase();
  if (fromName && fromName.length <= 5) {
    return fromName;
  }
  return "bin";
}

export function purchaseImportSourceKindLabel(mimeType: string): "PDF" | "Image" {
  return isPurchaseImportImageMime(mimeType) ? "Image" : "PDF";
}

export const PURCHASE_IMPORT_FILE_ACCEPT =
  ".pdf,application/pdf,image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif";
