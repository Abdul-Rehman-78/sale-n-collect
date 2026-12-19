"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { PrintPreviewPage, type PrintPreviewData } from "@/components/print/print-preview-page";
import { printInvoiceDocument } from "@/lib/print-invoice";

/** Print route for the standard React invoice layout. Printing still uses the untouched `[data-invoice-print]` sheet. */
export function StandardPrintPage({
  data,
  fileName,
  children,
}: {
  data: PrintPreviewData;
  fileName: string;
  children: ReactNode;
}) {
  const searchParams = useSearchParams();
  const autoPrinted = useRef(false);

  useEffect(() => {
    if (fileName) document.title = fileName;
  }, [fileName]);

  function runPrint() {
    const root = document.documentElement;
    const hadDark = root.classList.contains("dark");
    root.classList.remove("dark");
    root.style.colorScheme = "light";

    const restore = () => {
      if (hadDark) root.classList.add("dark");
      root.style.colorScheme = hadDark ? "dark" : "light";
    };
    requestAnimationFrame(() => printInvoiceDocument(restore));
  }

  useEffect(() => {
    if (autoPrinted.current) return;
    if (searchParams.get("auto") !== "1") return;
    autoPrinted.current = true;
    const timer = window.setTimeout(runPrint, 400);
    return () => window.clearTimeout(timer);
  }, [searchParams]);

  return (
    <PrintPreviewPage data={data} onPrint={runPrint}>
      <div className="print-preview-page print-document" dir="ltr" lang="en">
        {children}
      </div>
    </PrintPreviewPage>
  );
}
