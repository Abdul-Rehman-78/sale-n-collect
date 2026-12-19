"use client";

import { useEffect, useState } from "react";
import { ExternalLink, FileText } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { getPurchaseImportPdfUrl } from "@/actions/purchase-imports";
import { documentHref } from "@/lib/document-routes";
import { DOCUMENT_META } from "@/lib/nav";
import { importBasePath, importModuleOf } from "@/lib/purchase-import/constants";
import { pkr } from "@/lib/format";
import type { PurchaseDocumentImportSummary } from "@/types/database";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

function pdfViewerSrc(src: string) {
  const params = "pagemode=none&navpanes=0&view=FitH";
  return src.includes("#") ? `${src}&${params}` : `${src}#${params}`;
}

export function PurchaseImportViewDialog({
  row,
  open,
  onOpenChange,
}: {
  row: PurchaseDocumentImportSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pdfSrc, setPdfSrc] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);

  useEffect(() => {
    if (!open || !row) {
      setPdfSrc(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setLoadingPdf(true);
    getPurchaseImportPdfUrl(row.id)
      .then(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error("Could not load PDF");
        const blob = await response.blob();
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) setPdfSrc(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "Could not load PDF");
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, row]);

  const extracted = row?.extractedData;
  const meta = row ? DOCUMENT_META[row.documentType] : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton
        className="flex h-[min(92vh,900px)] w-[min(1280px,calc(100vw-1.5rem))] max-w-[min(1280px,calc(100vw-1.5rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1280px,calc(100vw-1.5rem))]"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4 pe-12">
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="size-5 shrink-0" />
            <span className="truncate" title={row?.fileName}>{row?.fileName || "Imported document"}</span>
          </DialogTitle>
          <DialogDescription>
            {meta?.title || row?.documentType} · verify extracted data against the source PDF
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <div className="flex min-h-[360px] min-w-0 flex-col border-b bg-[#f3f4f6] lg:min-h-0 lg:border-b-0 lg:border-r">
            <div className="flex shrink-0 items-center justify-between border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
              <span>Source PDF</span>
              {pdfSrc ? (
                <a
                  href={pdfViewerSrc(pdfSrc)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  Open in new tab
                </a>
              ) : null}
            </div>
            <div className="relative min-h-0 flex-1">
              {loadingPdf ? (
                <div className="flex h-full min-h-[360px] items-center justify-center text-sm text-muted-foreground">
                  Loading PDF…
                </div>
              ) : pdfSrc ? (
                <iframe
                  title="Source PDF"
                  src={pdfViewerSrc(pdfSrc)}
                  className="absolute inset-0 h-full w-full border-0 bg-background"
                />
              ) : (
                <div className="flex h-full min-h-[360px] items-center justify-center p-6 text-sm text-muted-foreground">
                  PDF preview unavailable
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 min-w-0 flex-col bg-[var(--color-canvas)]">
            <div className="scrollbar-hide flex-1 overflow-y-auto p-5">
              {extracted ? (
                <div className="space-y-5 text-sm">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={row && importModuleOf(row.documentType) === "sale" ? "Sold to" : "Purchased from"} value={extracted.vendorName} />
                    <Field label={row && importModuleOf(row.documentType) === "sale" ? "Document date" : "Date of purchase"} value={extracted.documentDate} />
                    <Field label="Document no." value={extracted.documentNumber} />
                    <Field label="PO no." value={extracted.poNumber} />
                    <Field label="NTN" value={extracted.vendorNtn} />
                    <Field label="STRN" value={extracted.vendorStrn} />
                    <Field label="Subtotal" value={extracted.subtotal ? pkr(extracted.subtotal) : ""} />
                    <Field label="Tax" value={extracted.taxAmount ? pkr(extracted.taxAmount) : ""} />
                    <Field label="Grand total" value={extracted.grandTotal ? pkr(extracted.grandTotal) : ""} />
                  </div>

                  {extracted.vendorAddress ? (
                    <div>
                      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Address</p>
                      <p className="whitespace-pre-wrap text-[var(--color-ink)]">{extracted.vendorAddress}</p>
                    </div>
                  ) : null}

                  {extracted.notes ? (
                    <div>
                      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</p>
                      <p className="whitespace-pre-wrap text-[var(--color-ink)]">{extracted.notes}</p>
                    </div>
                  ) : null}

                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Line items</p>
                    <div className="space-y-2">
                      {extracted.lines.map((line, idx) => {
                        const qty = Number(line.qty) || 0;
                        const rate = Number(line.rate) || 0;
                        const amount = Number(line.amount) || qty * rate;
                        const uom = line.uomCode?.trim() || "pcs";
                        return (
                          <div key={idx} className="rounded-lg border border-border bg-card p-3">
                            <p className="font-medium [overflow-wrap:anywhere] text-[var(--color-ink)]">
                              {line.description}
                            </p>
                            {(line.itemCode || line.hsCode) ? (
                              <p className="mt-1 text-xs text-muted-foreground">
                                {[line.itemCode, line.hsCode].filter(Boolean).join(" · ")}
                              </p>
                            ) : null}
                            <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                              <div>
                                <p className="text-muted-foreground">Qty / UOM</p>
                                <p className="font-medium">{qty > 0 ? `${qty.toLocaleString()} ${uom}` : uom}</p>
                              </div>
                              <div>
                                <p className="text-muted-foreground">Unit price</p>
                                <p className="font-medium">{rate > 0 ? pkr(rate) : "—"}</p>
                              </div>
                              <div>
                                <p className="text-muted-foreground">Tax %</p>
                                <p className="font-medium">{line.taxRate ?? 0}%</p>
                              </div>
                              <div>
                                <p className="text-muted-foreground">Total</p>
                                <p className="font-medium">{amount > 0 ? pkr(amount) : "—"}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {extracted.lines.length === 0 ? (
                        <p className="rounded-lg border p-4 text-muted-foreground">No line items extracted</p>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">
                  {row?.extractionStatus === "failed"
                    ? row.extractionError || "Extraction failed"
                    : "No extracted data available yet."}
                </div>
              )}
            </div>

            <div className="shrink-0 border-t bg-muted/30 px-5 py-3">
              {row?.documentId ? (
                <Link
                  href={documentHref(row.documentType, {
                    id: row.documentId,
                    number: row.documentNumber,
                  })}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm font-medium hover:bg-muted"
                >
                  <ExternalLink className="size-4" />
                  Open {row.documentNumber || "draft"}
                </Link>
              ) : (
                <Link
                  href={`${importBasePath(row ? importModuleOf(row.documentType) : "purchase")}/${row?.id}`}
                  className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  Review & confirm
                </Link>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, value }: { label: string; value?: string }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="[overflow-wrap:anywhere] text-[var(--color-ink)]">{value || "—"}</p>
    </div>
  );
}
