"use client";

import { useLayoutEffect, useRef, useState } from "react";

/** A4 width (210 mm) at 96 dpi. The sheet is sized to exact A4 in invoice-print.css. */
const PAGE_WIDTH_PX = 794;
const DESKTOP_MEDIA = "(min-width: 768px)";

/** Scale so the A4-width page fits the scroll area. Desktop keeps its 45% floor; mobile fits any width. */
function fitZoom(scroll: HTMLElement) {
  const available = scroll.clientWidth - 32;
  if (available >= PAGE_WIDTH_PX) return 1;
  const isDesktop = window.matchMedia(DESKTOP_MEDIA).matches;
  const minZoom = isDesktop ? 0.45 : 0;
  return Math.max(minZoom, available / PAGE_WIDTH_PX);
}

/**
 * `embedded`: the parent already scrolls (desktop Print Formats card). The shell then stops being a second scroll
 * region, so the mouse wheel and trackpad scroll the invoice wherever the cursor is.
 */
export function PrintPreviewShell({
  children,
  embedded = false,
  zoom: zoomOverride = null,
}: {
  children: React.ReactNode;
  embedded?: boolean;
  /** Fixed zoom (1 = 100%). Null fits the page to the width. */
  zoom?: number | null;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    function fitToWidth() {
      if (zoomOverride !== null) {
        setZoom(zoomOverride);
        return;
      }
      // Embedded in a scrolling card: keep the true A4 size (100%) and let the card scroll instead of shrinking.
      if (embedded) {
        setZoom(1);
        return;
      }
      const scroll = scrollRef.current;
      if (!scroll) return;
      setZoom(fitZoom(scroll));
    }

    fitToWidth();
    window.addEventListener("resize", fitToWidth);
    return () => window.removeEventListener("resize", fitToWidth);
  }, [embedded, zoomOverride]);

  return (
    <div
      ref={scrollRef}
      className="print-preview-scroll min-h-0 flex-1 print:overflow-visible"
      style={embedded ? { overflow: "visible" } : undefined}
    >
      <div className="print-preview-frame flex w-max min-w-full justify-center p-4 print:block print:p-0">
        <div
          className="print-preview-page print-document"
          dir="ltr"
          lang="en"
          style={{ zoom }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
