"use client";

import Image from "next/image";
import {
  File,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
} from "lucide-react";

export type AttachmentPreviewItem = {
  id: string;
  messageId: string;
  type: string;
  mime?: string;
  filename?: string;
  state?: string;
  url?: string;
  /** Overrides the inbox media route used to load and download the file (non-inbox callers). */
  sourceUrl?: string;
  /** Overrides the download link when it differs from `sourceUrl` (for example an attachment vs inline PDF). */
  downloadUrl?: string;
  caption?: string;
  senderLabel?: string;
  createdAt?: string;
};

export type AttachmentVisualKind =
  | "pdf"
  | "image"
  | "video"
  | "audio"
  | "text"
  | "spreadsheet"
  | "document"
  | "presentation"
  | "other";

export type AttachmentPreviewKind =
  | "pdf"
  | "image"
  | "video"
  | "audio"
  | "text"
  | "unsupported";

function getExtension(filename?: string): string {
  if (!filename) return "";
  const clean = filename.trim().split("?")[0] ?? "";
  const dot = clean.lastIndexOf(".");
  if (dot <= 0 || dot === clean.length - 1) return "";
  return clean.slice(dot + 1).toLowerCase();
}

export function classifyAttachmentPreviewKind(
  item: Pick<AttachmentPreviewItem, "type" | "mime" | "filename">,
): AttachmentPreviewKind {
  const mime = (item.mime ?? "").toLowerCase();
  const ext = getExtension(item.filename);

  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (
    mime.startsWith("image/") ||
    item.type === "image" ||
    ["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif"].includes(ext)
  ) {
    return "image";
  }
  if (
    mime.startsWith("video/") ||
    item.type === "video" ||
    ["mp4", "webm", "3gp", "mov"].includes(ext)
  ) {
    return "video";
  }
  if (
    mime.startsWith("audio/") ||
    item.type === "audio" ||
    item.type === "voice" ||
    ["mp3", "ogg", "m4a", "aac", "wav", "opus"].includes(ext)
  ) {
    return "audio";
  }
  if (mime === "text/plain" || mime === "text/csv" || ["txt", "csv", "log"].includes(ext)) {
    return "text";
  }
  return "unsupported";
}

export function describeInboxAttachment(
  item: Pick<AttachmentPreviewItem, "type" | "mime" | "filename">,
): {
  visualKind: AttachmentVisualKind;
  previewKind: AttachmentPreviewKind;
  badgeLabel: string;
  tileClassName: string;
} {
  const mime = (item.mime ?? "").toLowerCase();
  const ext = getExtension(item.filename);
  const previewKind = classifyAttachmentPreviewKind(item);

  if (previewKind === "pdf") {
    return {
      visualKind: "pdf",
      previewKind,
      badgeLabel: "PDF",
      tileClassName: "",
    };
  }
  if (previewKind === "image") {
    const label = ext ? ext.toUpperCase() : "IMG";
    return {
      visualKind: "image",
      previewKind,
      badgeLabel: label === "JPEG" ? "JPG" : label,
      tileClassName:
        "bg-violet-500/12 text-violet-600 dark:bg-violet-400/15 dark:text-violet-300",
    };
  }
  if (previewKind === "video") {
    return {
      visualKind: "video",
      previewKind,
      badgeLabel: ext ? ext.toUpperCase() : "VIDEO",
      tileClassName:
        "bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300",
    };
  }
  if (previewKind === "audio") {
    return {
      visualKind: "audio",
      previewKind,
      badgeLabel: ext ? ext.toUpperCase() : "AUDIO",
      tileClassName:
        "bg-teal-500/12 text-teal-600 dark:bg-teal-400/15 dark:text-teal-300",
    };
  }
  if (
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    ["xls", "xlsx", "csv"].includes(ext)
  ) {
    return {
      visualKind: "spreadsheet",
      previewKind,
      badgeLabel: ext ? ext.toUpperCase() : "XLS",
      tileClassName:
        "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    };
  }
  if (
    mime.includes("presentation") ||
    mime.includes("powerpoint") ||
    ["ppt", "pptx"].includes(ext)
  ) {
    return {
      visualKind: "presentation",
      previewKind,
      badgeLabel: ext ? ext.toUpperCase() : "PPT",
      tileClassName:
        "bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
    };
  }
  if (
    mime.includes("word") ||
    mime === "application/msword" ||
    ["doc", "docx"].includes(ext)
  ) {
    return {
      visualKind: "document",
      previewKind,
      badgeLabel: ext ? ext.toUpperCase() : "DOC",
      tileClassName:
        "bg-blue-500/12 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300",
    };
  }
  if (previewKind === "text") {
    return {
      visualKind: "text",
      previewKind,
      badgeLabel: ext ? ext.toUpperCase() : "TXT",
      tileClassName: "bg-muted text-muted-foreground",
    };
  }
  return {
    visualKind: "other",
    previewKind,
    badgeLabel: ext ? ext.toUpperCase().slice(0, 5) : "FILE",
    tileClassName: "bg-muted text-muted-foreground",
  };
}

export function AttachmentFileIcon({
  kind,
  className = "size-4",
  pdfClassName = "h-8 w-auto shrink-0 object-contain",
}: {
  kind: AttachmentVisualKind;
  className?: string;
  pdfClassName?: string;
}) {
  switch (kind) {
    case "pdf":
      return (
        <Image
          src="/branding/pdf-icon.png"
          alt=""
          width={30}
          height={36}
          aria-hidden
          className={pdfClassName}
        />
      );
    case "document":
    case "text":
      return <FileText className={className} aria-hidden />;
    case "spreadsheet":
      return <FileSpreadsheet className={className} aria-hidden />;
    case "presentation":
      return <Presentation className={className} aria-hidden />;
    case "image":
      return <FileImage className={className} aria-hidden />;
    case "video":
      return <FileVideo className={className} aria-hidden />;
    case "audio":
      return <FileAudio className={className} aria-hidden />;
    default:
      return <File className={className} aria-hidden />;
  }
}

const PDF_BLOB_CACHE_MAX = 15;
const pdfObjectUrlCache = new Map<string, string>();
const inFlightPdfUrls = new Map<string, Promise<string>>();

function rememberPdfObjectUrl(url: string, objectUrl: string) {
  const prev = pdfObjectUrlCache.get(url);
  if (prev && prev !== objectUrl) {
    URL.revokeObjectURL(prev);
  }
  pdfObjectUrlCache.delete(url);
  pdfObjectUrlCache.set(url, objectUrl);
  while (pdfObjectUrlCache.size > PDF_BLOB_CACHE_MAX) {
    const oldestKey = pdfObjectUrlCache.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = pdfObjectUrlCache.get(oldestKey);
    pdfObjectUrlCache.delete(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
  }
}

export function getCachedInboxPdfUrl(url: string): string | null {
  const cached = pdfObjectUrlCache.get(url);
  if (!cached) return null;
  pdfObjectUrlCache.delete(url);
  pdfObjectUrlCache.set(url, cached);
  return cached;
}

export function fetchInboxPdfUrl(url: string): Promise<string> {
  const cached = getCachedInboxPdfUrl(url);
  if (cached) return Promise.resolve(cached);
  const existing = inFlightPdfUrls.get(url);
  if (existing) return existing;
  const promise = fetch(url)
    .then(async (res) => {
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      rememberPdfObjectUrl(url, objectUrl);
      return objectUrl;
    })
    .finally(() => {
      if (inFlightPdfUrls.get(url) === promise) {
        inFlightPdfUrls.delete(url);
      }
    });
  inFlightPdfUrls.set(url, promise);
  return promise;
}

export function prefetchInboxPdfBlob(url: string): void {
  if (!url || url.startsWith("#") || pdfObjectUrlCache.has(url) || inFlightPdfUrls.has(url)) return;
  void fetchInboxPdfUrl(url).catch(() => undefined);
}
