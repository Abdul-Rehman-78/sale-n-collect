"use client";

import { memo, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

const A4_WIDTH_PX = 794; // 210mm at 96 DPI
const A4_MIN_HEIGHT_PX = 1123; // 297mm at 96 DPI

export const InvoicePreviewFrame = memo(function InvoicePreviewFrame({
  html,
  title,
  actionsContainer,
}: {
  html: string;
  title: string;
  actionsContainer: HTMLElement | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(1);
  const [contentHeight, setContentHeight] = useState(A4_MIN_HEIGHT_PX);
  const [loadedPrintHtml, setLoadedPrintHtml] = useState<string | null>(null);

  useLayoutEffect(() => {
    const host = paperRef.current;
    if (!host) return;

    // Keep the print stylesheet isolated without embedding a browsing context in
    // the scroll surface. The exact same document is used by the print iframe.
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    const parsed = new DOMParser().parseFromString(html, "text/html");
    parsed.querySelectorAll("script").forEach(script => script.remove());
    const documentElement = document.importNode(parsed.documentElement, true);
    shadow.replaceChildren(documentElement);

    const observer = new ResizeObserver(entries => {
      const height = entries[0]?.borderBoxSize?.[0]?.blockSize ?? entries[0]?.contentRect.height ?? 0;
      setContentHeight(Math.max(A4_MIN_HEIGHT_PX, Math.ceil(height)));
    });
    observer.observe(documentElement);
    return () => observer.disconnect();
  }, [html]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let previousWidth = -1;
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      if (width === undefined || width === previousWidth) return;
      previousWidth = width;
      setScale(Math.min(1, Math.max(1, width) / A4_WIDTH_PX));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  function handlePrint() {
    // Keep the frame mounted throughout the browser's print lifecycle. Removing
    // a focused frame in afterprint can leave Chrome's print overlay stuck, and
    // afterprint is not guaranteed to fire on every browser or cancellation.
    iframeRef.current?.contentWindow?.print();
  }

  function handleOpenNewTab() {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  const scaledHeight = Math.round(contentHeight * scale);

  const actions = (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleOpenNewTab}
        aria-label="Open full sheet"
        title="Open full sheet"
        className="min-h-11 min-w-11 gap-1.5 rounded-lg px-2.5 text-xs md:min-h-9 md:min-w-9"
      >
        <ExternalLink className="size-3.5" />
        <span className="studio-print-action-label">Open full sheet</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handlePrint}
        disabled={loadedPrintHtml !== html}
        aria-label="Print / Save PDF"
        title="Print / Save PDF"
        className="min-h-11 min-w-11 gap-1.5 rounded-lg px-2.5 text-xs md:min-h-9 md:min-w-9"
      >
        <Printer className="size-3.5" />
        <span className="studio-print-action-label">Print / Save PDF</span>
      </Button>
    </div>
  );

  return (
    <div className="min-w-0">
      {actionsContainer ? createPortal(actions, actionsContainer) : null}
      {typeof document !== "undefined" ? createPortal(<iframe
        ref={iframeRef}
        title={`${title} — print`}
        srcDoc={html}
        sandbox="allow-same-origin allow-modals"
        onLoad={() => setLoadedPrintHtml(html)}
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none fixed -left-[10000px] top-0 border-0 opacity-0"
        style={{ width: A4_WIDTH_PX, height: A4_MIN_HEIGHT_PX }}
      />, document.body) : null}

      <div
        ref={containerRef}
        className="flex w-full min-w-0 justify-center overflow-hidden rounded-[10px] border border-[var(--color-border-subtle)] bg-[#eeece6] p-1.5 dark:bg-muted/30"
      >
        <div
          style={{
            width: `${Math.round(A4_WIDTH_PX * scale)}px`,
            height: `${scaledHeight}px`,
            position: "relative",
          }}
          className="shrink-0 overflow-hidden rounded-[4px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.08),0_12px_32px_rgba(40,36,20,0.12)]"
        >
          <div
            ref={paperRef}
            role="document"
            aria-label={title}
            className="pointer-events-none select-none"
            style={{
              width: A4_WIDTH_PX,
              direction: "ltr",
              colorScheme: "light",
              transform: `scale(${scale})`,
              transformOrigin: "top left",
              willChange: "transform",
              contain: "layout paint",
              background: "#ffffff",
            }}
          />
        </div>
      </div>
    </div>
  );
});
