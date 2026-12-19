"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/components/language-provider";
import {
  AttachmentFileIcon,
  classifyAttachmentPreviewKind,
  describeInboxAttachment,
  fetchInboxPdfUrl,
  getCachedInboxPdfUrl,
  prefetchInboxPdfBlob,
  type AttachmentPreviewItem,
  type AttachmentPreviewKind,
  type AttachmentVisualKind,
} from "./attachment-preview-utils";

export {
  AttachmentFileIcon,
  classifyAttachmentPreviewKind,
  describeInboxAttachment,
  fetchInboxPdfUrl,
  getCachedInboxPdfUrl,
  prefetchInboxPdfBlob,
  type AttachmentPreviewItem,
  type AttachmentPreviewKind,
  type AttachmentVisualKind,
};

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;
const MAX_TEXT_PREVIEW_BYTES = 250_000;

function formatAttachmentDate(createdAt: string | undefined, locale: string): string {
  if (!createdAt) return "";
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale === "ur-ar" ? "ur-PK" : "en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(parsed);
  } catch {
    return parsed.toLocaleDateString();
  }
}

export function AttachmentPreviewModal({
  open,
  items,
  activeIndex,
  dir = "ltr",
  locale = "en",
  previewMode = false,
  onOpenChange,
  onSelectIndex,
  onRetry,
}: {
  open: boolean;
  items: AttachmentPreviewItem[];
  activeIndex: number;
  dir?: "ltr" | "rtl";
  locale?: string;
  previewMode?: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectIndex: (index: number) => void;
  onRetry?: (attachmentId: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const safeIndex = Math.max(0, Math.min(activeIndex, Math.max(0, items.length - 1)));
  const item = items[safeIndex] ?? null;
  const hasMultiple = items.length > 1;
  const canPrev = safeIndex > 0;
  const canNext = safeIndex < items.length - 1;

  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [useAuthorizedFallback, setUseAuthorizedFallback] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textTruncated, setTextTruncated] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  const descriptor = useMemo(
    () => (item ? describeInboxAttachment(item) : null),
    [item],
  );
  const previewKind = descriptor?.previewKind ?? "unsupported";

  const isPreviewStub = Boolean(previewMode && item?.id.startsWith("preview:"));
  const sameOriginInlineUrl = item
    ? isPreviewStub
      ? "#preview-attachment"
      : item.sourceUrl
        ? `${item.sourceUrl}${attempt ? `${item.sourceUrl.includes("?") ? "&" : "?"}v=${attempt}` : ""}`
        : `/api/whatsapp/inbox/media/${item.id}${attempt ? `?v=${attempt}` : ""}`
    : "";
  const downloadUrl = item
    ? isPreviewStub
      ? "#preview-attachment"
      : (item.downloadUrl ?? item.sourceUrl ?? `/api/whatsapp/inbox/media/${item.id}?download=1`)
    : "";
  const imageSrc =
    item && previewKind === "image" && item.url && item.state === "ready" && !useAuthorizedFallback && attempt === 0
      ? item.url
      : sameOriginInlineUrl;

  // Reset per-item viewer state whenever the active attachment changes.
  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    setRetrying(false);
    setAttempt(0);
    setUseAuthorizedFallback(!item?.url);
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setDragging(false);
    setTextContent(null);
    setTextTruncated(false);
    setPdfBlobUrl(null);
  }, [item?.id, item?.url]);

  // Fetch plain-text / CSV previews cleanly over same-origin.
  useEffect(() => {
    if (!open || !item || previewKind !== "text" || isPreviewStub) return;
    const controller = new AbortController();
    setLoaded(false);
    setFailed(false);
    fetch(sameOriginInlineUrl, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const truncated = buf.byteLength > MAX_TEXT_PREVIEW_BYTES;
        const slice = truncated ? buf.slice(0, MAX_TEXT_PREVIEW_BYTES) : buf;
        const decoded = new TextDecoder("utf-8", { fatal: false }).decode(slice);
        setTextContent(decoded);
        setTextTruncated(truncated);
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === "AbortError") return;
        setFailed(true);
        setLoaded(true);
      });
    return () => controller.abort();
  }, [open, item, previewKind, sameOriginInlineUrl, isPreviewStub]);

  // Fetch the PDF ourselves and render it from a blob: URL instead of pointing the iframe
  // straight at the media route: a bare <iframe src> "loads" successfully (fires onLoad)
  // even for a 404/409 JSON error body, so failures would never surface the failed/retry UI.
  useEffect(() => {
    if (!open || !item || previewKind !== "pdf" || isPreviewStub) return;
    let cancelled = false;
    setFailed(false);
    const cachedUrl = getCachedInboxPdfUrl(sameOriginInlineUrl);
    if (cachedUrl) {
      setPdfBlobUrl(cachedUrl);
      setLoaded(true);
      return;
    }
    setPdfBlobUrl(null);
    setLoaded(false);
    fetchInboxPdfUrl(sameOriginInlineUrl)
      .then((objectUrl) => {
        if (cancelled) return;
        setPdfBlobUrl(objectUrl);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, item, previewKind, sameOriginInlineUrl, isPreviewStub]);

  const goPrev = useCallback(() => {
    if (canPrev) onSelectIndex(safeIndex - 1);
  }, [canPrev, onSelectIndex, safeIndex]);

  const goNext = useCallback(() => {
    if (canNext) onSelectIndex(safeIndex + 1);
  }, [canNext, onSelectIndex, safeIndex]);

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(ZOOM_MAX, Number((z + ZOOM_STEP).toFixed(2))));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => {
      const next = Math.max(ZOOM_MIN, Number((z - ZOOM_STEP).toFixed(2)));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  }, []);

  const rotateCw = useCallback(() => {
    setRotation((r) => (r + 90) % 360);
  }, []);

  // Keyboard navigation & image shortcuts while modal is open.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        if (dir === "rtl") goNext();
        else goPrev();
      } else if (event.key === "ArrowRight") {
        if (dir === "rtl") goPrev();
        else goNext();
      } else if (previewKind === "image") {
        if (event.key === "+" || event.key === "=") {
          event.preventDefault();
          zoomIn();
        } else if (event.key === "-") {
          event.preventDefault();
          zoomOut();
        } else if (event.key === "0") {
          event.preventDefault();
          resetZoom();
        } else if (event.key.toLowerCase() === "r") {
          event.preventDefault();
          rotateCw();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, dir, goNext, goPrev, previewKind, zoomIn, zoomOut, resetZoom, rotateCw]);

  const handleRetry = useCallback(async () => {
    if (!item) return;
    setRetrying(true);
    try {
      if (onRetry) await onRetry(item.id);
      setFailed(false);
      setLoaded(false);
      setUseAuthorizedFallback(true);
      setAttempt((value) => value + 1);
    } catch {
      toast.error(t("inbox.error"));
    } finally {
      setRetrying(false);
    }
  }, [item, onRetry, t]);

  const formattedDate = formatAttachmentDate(item?.createdAt, locale);

  if (!item || !descriptor) return null;

  const displayName = item.filename?.trim() || t("inbox.viewAttachment");
  const subtitleParts = [descriptor.badgeLabel, item.senderLabel, formattedDate].filter(Boolean);
  const showEdgeNav =
    hasMultiple && (previewKind === "image" || previewKind === "video" || previewKind === "unsupported");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={dir}
        showCloseButton={false}
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 shadow-none sm:max-w-none md:h-[min(92dvh,58rem)] md:max-h-[92dvh] md:w-[min(94vw,72rem)] md:rounded-[24px] md:border md:border-border/70 md:bg-card md:shadow-[0_28px_90px_rgba(18,31,27,0.28)]"
      >
        {/* Top Toolbar */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-card/95 px-3 pb-2.5 pt-[calc(env(safe-area-inset-top)+0.625rem)] backdrop-blur-sm md:px-5 md:py-3">
          <div className="flex min-w-0 items-center gap-2.5 md:gap-3">
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl",
                descriptor.tileClassName,
              )}
            >
              <AttachmentFileIcon kind={descriptor.visualKind} className="size-4.5" />
            </span>
            <div className="min-w-0">
              <DialogTitle
                title={displayName}
                className="truncate text-sm font-semibold leading-tight text-foreground"
              >
                {displayName}
              </DialogTitle>
              <DialogDescription className="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">
                {subtitleParts.join(" · ")}
              </DialogDescription>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 md:gap-1.5">
            {hasMultiple && (
              <div className="me-1 flex items-center gap-0.5 rounded-full border border-border/70 bg-muted/50 p-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={!canPrev}
                  onClick={goPrev}
                  aria-label={t("inbox.previousAttachment")}
                  title={t("inbox.previousAttachment")}
                  className="size-8 rounded-full md:size-7"
                >
                  {dir === "rtl" ? (
                    <ChevronRight className="size-4" aria-hidden />
                  ) : (
                    <ChevronLeft className="size-4" aria-hidden />
                  )}
                </Button>
                <span className="px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                  {t("inbox.attachmentCounter", {
                    current: safeIndex + 1,
                    total: items.length,
                  })}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={!canNext}
                  onClick={goNext}
                  aria-label={t("inbox.nextAttachment")}
                  title={t("inbox.nextAttachment")}
                  className="size-8 rounded-full md:size-7"
                >
                  {dir === "rtl" ? (
                    <ChevronLeft className="size-4" aria-hidden />
                  ) : (
                    <ChevronRight className="size-4" aria-hidden />
                  )}
                </Button>
              </div>
            )}

            <a
              href={sameOriginInlineUrl}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => {
                if (isPreviewStub) event.preventDefault();
              }}
              aria-label={t("inbox.openInNewTab")}
              title={t("inbox.openInNewTab")}
              className="inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-forest)] active:scale-[0.96] md:size-9"
            >
              <ExternalLink className="size-4" aria-hidden />
            </a>

            <a
              href={previewKind === "pdf" && pdfBlobUrl ? pdfBlobUrl : downloadUrl}
              target={previewKind === "pdf" && pdfBlobUrl ? undefined : "_blank"}
              rel="noreferrer"
              download={item.filename || undefined}
              onClick={(event) => {
                if (isPreviewStub) event.preventDefault();
              }}
              aria-label={t("inbox.download")}
              title={t("inbox.download")}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-forest)] px-3 text-xs font-medium text-white shadow-xs transition-all hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 active:scale-[0.97] md:h-9 md:px-3.5"
            >
              <Download className="size-4 shrink-0" aria-hidden />
              <span className="hidden sm:inline">{t("inbox.download")}</span>
            </a>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label={t("inbox.close")}
              title={t("inbox.close")}
              className="ms-0.5 size-10 rounded-full bg-muted/60 text-foreground transition-transform hover:bg-muted active:scale-[0.96] md:size-9"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        </header>

        {/* Main Preview Stage */}
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[#F1F0EC]/85 dark:bg-zinc-950/75">
          {/* Loading overlay for PDF / Image / Text */}
          {!loaded && !failed && (previewKind === "pdf" || previewKind === "image" || previewKind === "text") && !isPreviewStub ? (
            <div
              role="status"
              className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#F1F0EC]/70 text-sm text-muted-foreground backdrop-blur-[2px] dark:bg-zinc-950/60"
            >
              <Spinner className="size-5 text-[var(--color-forest)]" />
              <span className="text-xs font-medium">{t("inbox.loadingAttachment")}</span>
            </div>
          ) : null}

          {failed ? (
            <div
              role="alert"
              className="flex h-full flex-col items-center justify-center p-6 text-center"
            >
              <div className="flex max-w-sm flex-col items-center rounded-[20px] border border-border/70 bg-card p-6 shadow-sm">
                <span
                  className={cn(
                    "mb-3 flex size-12 items-center justify-center rounded-2xl",
                    descriptor.tileClassName,
                  )}
                >
                  <AttachmentFileIcon
                    kind={descriptor.visualKind}
                    className="size-6"
                    pdfClassName="h-11 w-auto shrink-0 object-contain"
                  />
                </span>
                <p className="text-sm font-semibold text-foreground">
                  {t("inbox.attachmentFailedTitle")}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {t("inbox.attachmentFailedBody")}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={retrying}
                    onClick={() => void handleRetry()}
                    className="min-h-10 rounded-xl px-4"
                  >
                    <RotateCcw className={cn("size-3.5", retrying && "animate-spin")} />
                    {t("inbox.retry")}
                  </Button>
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--color-forest)] px-4 text-xs font-medium text-white hover:opacity-95"
                  >
                    <Download className="size-3.5" />
                    {t("inbox.download")}
                  </a>
                </div>
              </div>
            </div>
          ) : previewKind === "pdf" && !isPreviewStub && pdfBlobUrl ? (
            <iframe
              key={pdfBlobUrl}
              title={displayName}
              src={`${pdfBlobUrl}#pagemode=none&navpanes=0&view=FitH`}
              onLoad={() => setLoaded(true)}
              className="h-full w-full border-0 bg-white dark:bg-zinc-900"
            />
          ) : previewKind === "pdf" && !isPreviewStub ? (
            // Still fetching/awaiting the blob fetch above; the loading overlay covers this.
            null
          ) : previewKind === "image" && !isPreviewStub ? (
            <div
              className={cn(
                "relative flex h-full w-full select-none items-center justify-center overflow-hidden p-4 md:p-8",
                zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in",
              )}
              onDoubleClick={() => {
                if (zoom > 1) resetZoom();
                else setZoom(2);
              }}
              onPointerDown={(event) => {
                if (zoom <= 1) return;
                (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
                setDragging(true);
                dragStartRef.current = {
                  x: event.clientX,
                  y: event.clientY,
                  panX: pan.x,
                  panY: pan.y,
                };
              }}
              onPointerMove={(event) => {
                if (!dragging || !dragStartRef.current) return;
                setPan({
                  x: dragStartRef.current.panX + (event.clientX - dragStartRef.current.x),
                  y: dragStartRef.current.panY + (event.clientY - dragStartRef.current.y),
                });
              }}
              onPointerUp={() => {
                setDragging(false);
                dragStartRef.current = null;
              }}
              onPointerCancel={() => {
                setDragging(false);
                dragStartRef.current = null;
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={`${item.id}:${attempt}:${useAuthorizedFallback ? "auth" : "signed"}`}
                src={imageSrc}
                alt={displayName}
                draggable={false}
                onLoad={() => setLoaded(true)}
                onError={() => {
                  if (item.url && !useAuthorizedFallback) {
                    setUseAuthorizedFallback(true);
                  } else {
                    setFailed(true);
                    setLoaded(true);
                  }
                }}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom}) rotate(${rotation}deg)`,
                }}
                className={cn(
                  "max-h-full max-w-full rounded-xl object-contain shadow-[0_12px_40px_rgba(18,31,27,0.14)]",
                  !dragging && "transition-transform duration-150 ease-out",
                )}
              />

              {/* Floating Zoom & Rotate Pill */}
              <div
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                className="absolute bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-border/70 bg-card/90 p-1 shadow-[0_8px_30px_rgba(18,31,27,0.16)] backdrop-blur-md"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={zoom <= ZOOM_MIN}
                  onClick={zoomOut}
                  aria-label={t("inbox.zoomOut")}
                  title={t("inbox.zoomOut")}
                  className="size-9 rounded-full md:size-8"
                >
                  <ZoomOut className="size-4" aria-hidden />
                </Button>
                <button
                  type="button"
                  onClick={resetZoom}
                  title={t("inbox.resetZoom")}
                  aria-label={t("inbox.resetZoom")}
                  className="min-w-[3.25rem] rounded-full px-2 py-1 text-center text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-muted"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={zoom >= ZOOM_MAX}
                  onClick={zoomIn}
                  aria-label={t("inbox.zoomIn")}
                  title={t("inbox.zoomIn")}
                  className="size-9 rounded-full md:size-8"
                >
                  <ZoomIn className="size-4" aria-hidden />
                </Button>
                <span className="mx-0.5 h-4 w-px bg-border/80" aria-hidden />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={rotateCw}
                  aria-label={t("inbox.rotate")}
                  title={t("inbox.rotate")}
                  className="size-9 rounded-full md:size-8"
                >
                  <RotateCw className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : previewKind === "video" && !isPreviewStub ? (
            <div className="flex h-full w-full items-center justify-center bg-zinc-950 p-3 md:p-6">
              <video
                key={`${item.id}:${attempt}`}
                controls
                playsInline
                preload="metadata"
                src={sameOriginInlineUrl}
                onError={() => setFailed(true)}
                className="max-h-full max-w-full rounded-xl shadow-lg outline-none"
              />
            </div>
          ) : previewKind === "audio" && !isPreviewStub ? (
            <div className="flex h-full w-full items-center justify-center p-6">
              <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-[20px] border border-border/70 bg-card p-6 text-center shadow-sm">
                <span
                  className={cn(
                    "flex size-14 items-center justify-center rounded-2xl",
                    descriptor.tileClassName,
                  )}
                >
                  <AttachmentFileIcon kind={descriptor.visualKind} className="size-7" />
                </span>
                <p className="max-w-full truncate text-sm font-semibold text-foreground">
                  {displayName}
                </p>
                <audio
                  key={`${item.id}:${attempt}`}
                  controls
                  preload="metadata"
                  src={sameOriginInlineUrl}
                  onError={() => setFailed(true)}
                  className="w-full"
                />
              </div>
            </div>
          ) : previewKind === "text" && !isPreviewStub ? (
            <div className="scrollbar-hide h-full overflow-y-auto p-3 md:p-6">
              <div className="mx-auto max-w-3xl rounded-[20px] border border-border/70 bg-card shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5">
                  <span className="truncate text-xs font-medium text-muted-foreground">
                    {displayName}
                  </span>
                  {textContent ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(textContent)
                          .then(() => toast.success(t("inbox.copied")))
                          .catch(() => toast.error(t("inbox.error")));
                      }}
                      className="h-8 gap-1.5 rounded-lg px-2.5 text-xs"
                    >
                      <Copy className="size-3.5" aria-hidden />
                      {t("inbox.copyText")}
                    </Button>
                  ) : null}
                </div>
                <pre
                  dir="auto"
                  className="overflow-x-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-foreground md:p-5"
                >
                  {textContent ?? ""}
                </pre>
                {textTruncated && (
                  <div className="border-t border-border/60 px-4 py-2 text-center text-[11px] text-muted-foreground">
                    {t("inbox.previewTruncatedBody")}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center p-6">
              <div className="flex max-w-sm flex-col items-center rounded-[22px] border border-border/70 bg-card p-7 text-center shadow-sm">
                <span
                  className={cn(
                    "mb-4 flex size-14 items-center justify-center rounded-2xl",
                    descriptor.tileClassName,
                  )}
                >
                  <AttachmentFileIcon
                    kind={descriptor.visualKind}
                    className="size-7"
                    pdfClassName="h-12 w-auto shrink-0 object-contain"
                  />
                </span>
                <p className="max-w-full truncate text-sm font-semibold text-foreground">
                  {displayName}
                </p>
                <span className="mt-1.5 inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {descriptor.badgeLabel}
                </span>
                <p className="mt-3 text-xs font-medium text-foreground">
                  {t("inbox.previewUnavailableTitle")}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {t("inbox.previewUnavailableBody")}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    download={item.filename || undefined}
                    onClick={(event) => {
                      if (isPreviewStub) event.preventDefault();
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--color-forest)] px-4 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-95"
                  >
                    <Download className="size-3.5" aria-hidden />
                    {t("inbox.download")}
                  </a>
                  <a
                    href={sameOriginInlineUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) => {
                      if (isPreviewStub) event.preventDefault();
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                    {t("inbox.openInNewTab")}
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Subtle stage edge navigation for multi-attachment threads */}
          {showEdgeNav && canPrev ? (
            <button
              type="button"
              onClick={goPrev}
              aria-label={t("inbox.previousAttachment")}
              className="absolute start-3 top-1/2 z-20 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border/70 bg-card/90 text-foreground shadow-md backdrop-blur-md transition-all hover:scale-105 hover:bg-card active:scale-95 md:inline-flex"
            >
              {dir === "rtl" ? (
                <ChevronRight className="size-5" aria-hidden />
              ) : (
                <ChevronLeft className="size-5" aria-hidden />
              )}
            </button>
          ) : null}
          {showEdgeNav && canNext ? (
            <button
              type="button"
              onClick={goNext}
              aria-label={t("inbox.nextAttachment")}
              className="absolute end-3 top-1/2 z-20 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border/70 bg-card/90 text-foreground shadow-md backdrop-blur-md transition-all hover:scale-105 hover:bg-card active:scale-95 md:inline-flex"
            >
              {dir === "rtl" ? (
                <ChevronLeft className="size-5" aria-hidden />
              ) : (
                <ChevronRight className="size-5" aria-hidden />
              )}
            </button>
          ) : null}
        </div>

        {/* Subtle Caption Strip for Image/Video messages */}
        {item.caption && (previewKind === "image" || previewKind === "video") ? (
          <div className="shrink-0 border-t border-border/70 bg-card/95 px-4 py-2.5 pb-[calc(env(safe-area-inset-bottom)+0.625rem)] md:px-5 md:pb-2.5">
            <p
              dir="auto"
              className="line-clamp-2 text-xs leading-relaxed text-muted-foreground"
            >
              {item.caption}
            </p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
