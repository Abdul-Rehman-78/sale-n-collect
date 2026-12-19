"use client";

import { useEffect, useRef } from "react";
import { PrintPreviewPage, type PrintPreviewData } from "@/components/print/print-preview-page";

/**
 * Print view for invoices built from a template bundle. The bill's HTML page is shown in an
 * A4-sized frame; Print prints that frame alone, so the app chrome and the page's dark mode
 * stay out of the output. The frame itself is never restyled.
 *
 * `src` loads a saved bill's page; `srcDoc` shows an unsaved draft's HTML (the pre-post preview).
 */
export function UtilityBillPrintFrame({
  src,
  srcDoc,
  title,
  data,
  autoPrint = false,
  onBack,
}: {
  src?: string;
  srcDoc?: string;
  title: string;
  data: PrintPreviewData;
  /** Open the print dialog once the frame is shown (the Print action on sales documents). */
  autoPrint?: boolean;
  /** Replaces navigation for the back arrow. */
  onBack?: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  /**
   * Fit the frame to the bill so no empty grey area is left below it (same-origin page). The bill's own page
   * never scrolls: the preview panel is the only scroll, so the frame hides its overflow and takes whole pixels
   * (297mm is 1122.5px, a half pixel short of the 1123px sheet, which would otherwise show a scrollbar).
   */
  function fitFrame() {
    const element = frame.current;
    const doc = element?.contentDocument;
    if (!doc || !element) return;
    doc.documentElement.style.overflow = "hidden";
    doc.body.style.overflow = "hidden";
    const height = Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0));
    if (height > 0) element.style.height = `${height}px`;
  }

  function printFrame() {
    frame.current?.contentWindow?.focus();
    frame.current?.contentWindow?.print();
  }

  // The frame prints once when it is mounted for a print intent. The dialog mounts it only while open.
  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(printFrame, 150);
    return () => window.clearTimeout(timer);
  }, [autoPrint]);

  return (
    <PrintPreviewPage data={data} onPrint={printFrame} onBack={onBack}>
      <iframe
        ref={frame}
        src={src}
        srcDoc={srcDoc}
        title={title}
        scrolling="no"
        onLoad={fitFrame}
        className="block h-[297mm] w-[210mm] max-w-none border-0 bg-white"
      />
    </PrintPreviewPage>
  );
}
