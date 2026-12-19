import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

export const KNOWLEDGE_MAX_BYTES = 25 * 1024 * 1024;
export const KNOWLEDGE_MAX_TEXT_CHARS = 250_000;
export const KNOWLEDGE_MIME_BY_EXT = {
  ".txt": ["text/plain"],
  ".md": ["text/markdown", "text/x-markdown", "text/plain"],
  ".pdf": ["application/pdf"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream"],
} as const;

export function validateKnowledgeUpload(filename: string, mimeType: string, size: number) {
  const safeFilename = filename.trim().split(/[\\/]/).pop() ?? "";
  const extension = safeFilename.toLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
  if (extension === ".doc") throw new Error("Legacy .doc files are not supported. Save this document as .docx and upload it again.");
  if (!(extension in KNOWLEDGE_MIME_BY_EXT)) throw new Error("Supported knowledge files are PDF, DOCX, Markdown, and TXT.");
  const allowed = KNOWLEDGE_MIME_BY_EXT[extension as keyof typeof KNOWLEDGE_MIME_BY_EXT] as readonly string[];
  if (!allowed.includes(mimeType.split(";")[0]!.trim().toLowerCase())) throw new Error("The file type does not match its extension.");
  if (!Number.isFinite(size) || size <= 0 || size > KNOWLEDGE_MAX_BYTES) throw new Error("The file must be between 1 byte and 25 MB.");
  return { filename: safeFilename, extension };
}

export async function extractKnowledgeText(filename: string, mimeType: string, bytes: Uint8Array) {
  const extension = filename.toLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
  let text: string;
  if (extension === ".txt" || extension === ".md") {
    text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } else if (extension === ".pdf") {
    const pdf = await getDocumentProxy(bytes);
    const result = await extractText(pdf, { mergePages: true });
    text = Array.isArray(result.text) ? result.text.join("\n\n") : String(result.text ?? "");
  } else if (extension === ".docx") {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    text = result.value;
  } else {
    throw new Error("Unsupported knowledge file type.");
  }
  const normalized = text.normalize("NFKC").replace(/\r\n?/g, "\n").replace(/[\t ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!normalized) throw new Error("No readable text was found. Image-only PDFs need OCR before upload.");
  if (normalized.length > KNOWLEDGE_MAX_TEXT_CHARS) throw new Error("This document contains more than 250,000 extracted characters. Split it into smaller files and upload again.");
  return normalized;
}
