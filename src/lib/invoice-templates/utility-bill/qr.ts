import "server-only";

import QRCode from "qrcode";

/**
 * PNG data URL of the FBR QR for an issued invoice number: version 2 (25x25 modules), four-module
 * quiet zone, 20 px per module, so the image is 660x660 px and prints at 25.4 mm (the template's
 * printed size). The payload is the invoice number exactly.
 */
export async function fbrInvoiceQrDataUrl(invoiceNumber: string): Promise<string> {
  const value = invoiceNumber.trim();
  if (!value) return "";
  return QRCode.toDataURL(value, {
    type: "image/png",
    errorCorrectionLevel: "M",
    version: 2,
    margin: 4,
    scale: 20,
  });
}

/** Pixel width and height from a PNG data URL (IHDR chunk). Null when the value is not a PNG. */
export function pngDimensions(dataUrl: string): { width: number; height: number } | null {
  const match = /^data:image\/png;base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length < 24 || bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
