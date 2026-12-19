"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { SaleInvoicePrintPreview, UtilityBillPrintPreview } from "@/actions/invoice-print-preview";
import { DocumentPrintView } from "@/components/document-print-view";
import { UtilityBillPrintFrame } from "@/components/invoice-templates/utility-bill-print-frame";
import { PrintPreviewPage } from "@/components/print/print-preview-page";
import { SkeletonPrintPreview } from "@/components/loading/print-preview-skeleton";
import { useI18n } from "@/components/language-provider";
import { printInvoiceDocument } from "@/lib/print-invoice";
import "@/styles/invoice-print.css";

/**
 * Pre-post print preview on the sales editors. It shows the same page as the saved print route (`PrintPreviewPage`:
 * header, A4 stage, total and details cards), so a draft looks like the posted invoice. Only the back arrow differs:
 * it closes the dialog instead of navigating.
 */
export function InvoicePrintPreviewDialog({
  open,
  onOpenChange,
  preview,
  loading,
  autoPrint = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: (SaleInvoicePrintPreview & { fileName: string }) | UtilityBillPrintPreview | null;
  loading?: boolean;
  /** Open the print dialog as soon as the preview is ready (the Print action on sales documents). */
  autoPrint?: boolean;
}) {
  const { t } = useI18n();
  // Electricity bills print their own HTML page, shown in a frame (the frame prints and auto-prints itself).
  const billPreview = preview && "templateHtml" in preview ? preview : null;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (open && preview?.fileName) {
      document.title = preview.fileName;
    }
  }, [open, preview?.fileName]);

  // The preview renders first, then the print dialog opens once. Printing from the page waits for the DOM.
  useEffect(() => {
    if (!open || !autoPrint || !preview || billPreview) return;
    const timer = window.setTimeout(() => {
      const root = document.documentElement;
      const hadDark = root.classList.contains("dark");
      root.classList.remove("dark");
      root.style.colorScheme = "light";
      printInvoiceDocument(() => {
        if (hadDark) root.classList.add("dark");
        root.style.colorScheme = hadDark ? "dark" : "light";
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, autoPrint, preview, billPreview]);

  function handlePrint() {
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

  if (!open) return null;

  const close = () => onOpenChange(false);

  return createPortal(
    <div
      data-print-root
      dir="ltr"
      lang="en"
      className="fixed inset-0 z-[200] overflow-y-auto bg-background"
      role="dialog"
      aria-modal="true"
      aria-label={t("invoice.printPreview")}
    >
      {loading && !preview ? (
        <SkeletonPrintPreview label={t("invoice.printPreview")} />
      ) : billPreview ? (
        <UtilityBillPrintFrame
          srcDoc={billPreview.templateHtml}
          title={billPreview.fileName}
          data={billPreview.printData}
          autoPrint={autoPrint}
          onBack={close}
        />
      ) : preview && !("templateHtml" in preview) ? (
        <PrintPreviewPage data={preview.printData} onPrint={handlePrint} onBack={close}>
          <div className="print-preview-page print-document" dir="ltr" lang="en">
            <DocumentPrintView {...preview} />
          </div>
        </PrintPreviewPage>
      ) : null}
    </div>,
    document.body,
  );
}
