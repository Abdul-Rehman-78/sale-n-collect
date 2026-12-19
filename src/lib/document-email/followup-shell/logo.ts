import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { SendMailAttachment } from "@/lib/email/company-mail";
import {
  DOCUMENT_EMAIL_BRANDS,
  DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID,
  type DocumentEmailBrand,
} from "@/lib/document-email/followup-shell/theme";

const MAX_LOGO_BYTES = 500 * 1024;

export class FollowupLogoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FollowupLogoError";
  }
}

function detectImageContentType(buf: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  const head = buf.subarray(0, Math.min(buf.length, 256)).toString("utf8").trimStart();
  if (/^<\?xml/i.test(head) && /svg/i.test(head)) return null;
  if (/^<svg[\s>]/i.test(head)) return null;
  return null;
}

/** Parse PNG/JPG/WebP from raw bytes or a data URL string. Rejects SVG and oversize files. */
export function parseCompanyLogoBytes(input: Buffer | string): Buffer {
  let buf: Buffer;
  if (typeof input === "string") {
    const trimmed = input.trim();
    const match = /^data:([^;]+);base64,(.+)$/i.exec(trimmed);
    if (!match) {
      throw new FollowupLogoError("Company logo must be a PNG, JPG, or WebP data URL.");
    }
    const mime = match[1].toLowerCase();
    if (mime.includes("svg")) {
      throw new FollowupLogoError("SVG logos are not supported for document follow-up emails.");
    }
    buf = Buffer.from(match[2], "base64");
  } else {
    buf = input;
  }

  if (buf.length === 0) {
    throw new FollowupLogoError("Company logo file is empty.");
  }
  if (buf.length > MAX_LOGO_BYTES) {
    throw new FollowupLogoError("Company logo must be 500 KB or smaller.");
  }

  const contentType = detectImageContentType(buf);
  if (!contentType) {
    throw new FollowupLogoError("Company logo must be PNG, JPG, or WebP (SVG is not allowed).");
  }

  return buf;
}

export function companyLogoAttachment(buf: Buffer): SendMailAttachment {
  const contentType = detectImageContentType(buf);
  if (!contentType) {
    throw new FollowupLogoError("Company logo must be PNG, JPG, or WebP.");
  }
  const ext = contentType === "image/png" ? "png" : contentType === "image/jpeg" ? "jpg" : "webp";
  return {
    filename: `company-logo.${ext}`,
    content: buf,
    contentId: DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID,
    contentType,
  };
}

export async function loadHeaderLogoAttachment(
  brand: DocumentEmailBrand = DOCUMENT_EMAIL_BRANDS.jadeedx,
): Promise<SendMailAttachment> {
  const filePath = path.join(process.cwd(), "public", brand.headerLogoFilename);
  try {
    const buf = await readFile(filePath);
    return {
      filename: brand.headerLogoFilename,
      content: buf,
      contentId: brand.headerLogoCid,
      contentType: "image/png",
    };
  } catch {
    throw new FollowupLogoError(
      `Missing header logo asset public/${brand.headerLogoFilename}. Cannot build branded HTML email.`,
    );
  }
}

export function bufferToDataUrl(buf: Buffer, contentType: string): string {
  return `data:${contentType};base64,${buf.toString("base64")}`;
}
