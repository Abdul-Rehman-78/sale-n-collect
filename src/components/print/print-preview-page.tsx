"use client";

import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Download, Info, Loader2, Minus, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { SkeletonInvoiceRecord } from "@/components/loading/erp-skeletons";
import { markReturnFromPrint } from "@/components/loading/erp-shell-fallback";
import { SkeletonErpShell } from "@/components/loading/print-preview-skeleton";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { useI18n } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";

/** A4 width (210 mm) at 96 dpi. */
const PAGE_WIDTH_PX = 794;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 1.5;

export type PrintDetail = { labelKey: MessageKey; value: string };

export type PrintPreviewData = {
  /** Where the back arrow goes. Not needed when the page passes `onBack` (a dialog). */
  backHref?: string;
  /** Breadcrumb: translated section, then document title and number, e.g. Sales / Sale Invoice / SI-0089. */
  sectionKey: MessageKey;
  breadcrumbTail: string[];
  /** Raw document status (posted, draft, ...). */
  status?: string;
  /** Formatted total, e.g. "700,000". Omitted when the document has no total. */
  total?: string;
  currency?: string;
  /** Short line under the total (invoice number and date). */
  totalCaption?: string;
  billedTo?: { name: string; phone?: string | null; details: PrintDetail[] } | null;
  details: PrintDetail[];
  pdfHref?: string;
};

function fileNameFromDisposition(value: string | null): string | null {
  const match = value ? /filename="?([^";]+)"?/i.exec(value) : null;
  return match ? match[1].trim() : null;
}

/**
 * Downloads the document PDF with feedback. The PDF is rendered on the server, so the button fetches it first,
 * shows a "preparing" toast meanwhile, then saves it and confirms. A failed render shows the reason instead of
 * saving an error page as a file.
 */
function PdfDownloadButton({
  href,
  className,
  iconClassName,
  iconOnly = false,
}: {
  href: string;
  className: string;
  iconClassName: string;
  iconOnly?: boolean;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const label = t("print.downloadPdf");

  async function download() {
    if (busy) return;
    setBusy(true);
    const toastId = toast.loading(t("print.pdfPreparing"));
    try {
      const response = await fetch(href, { credentials: "same-origin" });
      const contentType = response.headers.get("Content-Type") ?? "";
      if (!response.ok || !contentType.includes("application/pdf")) {
        const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
        throw new Error(typeof body?.error === "string" ? body.error : t("print.pdfFailed"));
      }
      const blob = await response.blob();
      const fileName = fileNameFromDisposition(response.headers.get("Content-Disposition")) ?? "invoice.pdf";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success(t("print.pdfDownloaded"), { id: toastId, description: fileName });
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t("print.pdfFailed"), { id: toastId });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void download()}
      disabled={busy}
      aria-busy={busy}
      aria-label={iconOnly ? label : undefined}
      className={className}
    >
      {busy ? <Loader2 className={cn(iconClassName, "animate-spin")} aria-hidden="true" /> : <Download className={iconClassName} aria-hidden="true" />}
      {iconOnly ? null : label}
    </button>
  );
}

function DetailList({ rows }: { rows: PrintDetail[] }) {
  const { t } = useI18n();
  if (!rows.length) return null;
  return (
    <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2.5 text-sm">
      {rows.map((row) => (
        <div key={row.labelKey} className="contents">
          <dt className="text-muted-foreground">{t(row.labelKey)}</dt>
          <dd className="min-w-0 break-words font-medium">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TotalCard({ data, className }: { data: PrintPreviewData; className?: string }) {
  const { t } = useI18n();
  if (!data.total) return null;
  return (
    <div className={cn("rounded-3xl bg-[var(--color-lime)] p-5 text-[#1b1b1a]", className)}>
      <p className="text-sm font-semibold">{t("invoice.templateSummary.totalPayable")}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-4xl font-bold leading-none tracking-tight tabular-nums md:text-[2.75rem]">{data.total}</span>
        <span className="text-sm font-semibold">{data.currency ?? "PKR"}</span>
      </p>
      {data.totalCaption ? (
        <p className="mt-3 border-t border-black/15 pt-3 text-sm">{data.totalCaption}</p>
      ) : null}
    </div>
  );
}

/**
 * Print preview chrome shared by every invoice print route. It wraps the invoice sheet, which stays exactly as the
 * template renders it: nothing here changes the printed layout, only how the page around it looks.
 */
export function PrintPreviewPage({
  data,
  onPrint,
  onBack,
  children,
}: {
  data: PrintPreviewData;
  onPrint: () => void;
  /** Replaces navigation for the back arrow (the pre-post dialog closes itself instead). */
  onBack?: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const stageRef = useRef<HTMLDivElement>(null);
  const [fitZoom, setFitZoom] = useState(1);
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const zoom = manualZoom ?? fitZoom;
  const [shortcut, setShortcut] = useState("Ctrl P");
  const onPrintRef = useRef(onPrint);
  useEffect(() => {
    onPrintRef.current = onPrint;
  }, [onPrint]);

  // Show the platform's print shortcut and route it to the invoice sheet, not the whole app page.
  useEffect(() => {
    const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
    setShortcut(isMac ? "⌘ P" : "Ctrl P");
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "p") {
        event.preventDefault();
        onPrintRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const available = stage.clientWidth - 24;
    setFitZoom(available >= PAGE_WIDTH_PX ? 1 : Math.max(MIN_ZOOM, available / PAGE_WIDTH_PX));
  }, []);

  useLayoutEffect(() => {
    measure();
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [measure]);

  function step(delta: number) {
    setManualZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((zoom + delta) * 100) / 100)));
  }

  // Client-side back: the print routes have their own layout, so the ERP shell mounts fresh. The skeleton overlay
  // (portalled to <body>, outside this page's zoom) covers the print page until the invoice page is ready.
  function goBack() {
    if (onBack) {
      onBack();
      return;
    }
    if (!data.backHref) return;
    setLeaving(true);
    markReturnFromPrint();
    router.push(data.backHref);
  }

  const statusLabel =
    data.status === "posted"
      ? t("common.posted")
      : data.status
        ? data.status.charAt(0).toUpperCase() + data.status.slice(1)
        : "";

  const iconBtn =
    "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  const actions = (
    <>
      {data.pdfHref ? (
        <PdfDownloadButton
          href={data.pdfHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-progress disabled:opacity-70"
          iconClassName="size-[18px]"
        />
      ) : null}
      <button
        type="button"
        onClick={onPrint}
        aria-keyshortcuts={shortcut === "Ctrl P" ? "Control+P" : "Meta+P"}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--color-forest)] pl-5 pr-2.5 text-sm font-semibold text-[var(--color-on-forest)] transition-opacity hover:opacity-90"
      >
        <Printer className="size-[18px]" aria-hidden="true" />
        {t("common.print")}
        <kbd className="hidden rounded-lg bg-white/20 px-2 py-1 font-sans text-xs font-semibold md:inline">{shortcut}</kbd>
      </button>
    </>
  );

  return (
    <div
      data-print-root
      dir="ltr"
      className="flex min-h-dvh flex-col gap-3 bg-background p-3 text-foreground md:gap-4 md:p-5 md:h-[calc(100dvh/0.85)] md:overflow-hidden md:[zoom:0.85] print:block print:min-h-0 print:bg-white print:p-0"
    >
      {leaving
        ? createPortal(
            <SkeletonErpShell>
              <SkeletonInvoiceRecord />
            </SkeletonErpShell>,
            document.body,
          )
        : null}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-card px-3 py-3 md:px-4 print:hidden">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={goBack}
            aria-label={t("shell.goBack")}
            className={cn(iconBtn, "border border-border bg-card")}
          >
            <ArrowLeft className="size-[18px]" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="truncate text-[13px] text-muted-foreground">
              {[t(data.sectionKey), ...data.breadcrumbTail].join(" / ")}
            </nav>
            <h1 className="truncate text-xl font-semibold leading-tight tracking-tight md:text-[22px]">
              {t("invoice.printPreview")}
            </h1>
          </div>
          {statusLabel ? (
            <span className="hidden rounded-full bg-[#e4e0fa] px-3 py-1 text-[13px] font-semibold text-[#1b1b1a] sm:inline-block">
              {statusLabel}
            </span>
          ) : null}
        </div>
        <div className="hidden items-center gap-2.5 md:flex">{actions}</div>
      </header>

      <TotalCard data={data} className="md:hidden print:hidden" />

      <div className="flex flex-col gap-4 md:min-h-0 md:flex-1 md:flex-row md:items-stretch print:block">
        <section
          aria-label={t("invoice.printPreview")}
          className="flex min-w-0 flex-1 flex-col gap-3 md:min-h-0 rounded-3xl bg-[#e6e4dd] p-3 md:p-4 dark:bg-[#242424] print:bg-transparent print:p-0"
        >
          <div className="flex items-center justify-between gap-3 print:hidden">
            <span className="text-[13px] text-muted-foreground">A4 · 210 × 297 mm</span>
            <div className="inline-flex items-center gap-1 rounded-full border border-border bg-card p-0.5">
              <button type="button" aria-label={t("print.zoomOut")} onClick={() => step(-0.1)} className={iconBtn}>
                <Minus className="size-[18px]" aria-hidden="true" />
              </button>
              <span aria-live="polite" className="min-w-12 text-center text-sm font-semibold tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button type="button" aria-label={t("print.zoomIn")} onClick={() => step(0.1)} className={iconBtn}>
                <Plus className="size-[18px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setManualZoom(null)}
                className="inline-flex min-h-11 items-center rounded-full bg-muted px-4 text-sm font-semibold hover:bg-border"
              >
                {t("print.zoomFit")}
              </button>
            </div>
          </div>

          <div ref={stageRef} className="overflow-x-auto pb-2 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain print:overflow-visible print:pb-0">
            <div className="mx-auto w-fit shadow-[0_1px_2px_rgb(20_20_19/0.1),0_14px_36px_rgb(20_20_19/0.16)] print:shadow-none" style={{ zoom }}>
              {children}
            </div>
          </div>
        </section>

        <aside aria-label={t("print.invoiceDetails")} className="hidden w-full max-w-sm shrink-0 flex-col gap-4 md:flex md:min-h-0 md:overflow-y-auto md:overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden print:hidden">
          <TotalCard data={data} className="p-[22px]" />
          {data.billedTo ? (
            <div className="flex flex-col gap-3.5 rounded-3xl bg-card p-[22px]">
              <div className="flex items-center gap-3">
                <PartyAvatar name={data.billedTo.name} phone={data.billedTo.phone} className="size-11" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-[0.08em] text-muted-foreground">{t("print.billedTo")}</p>
                  <p className="truncate text-lg font-semibold">{data.billedTo.name}</p>
                </div>
              </div>
              <DetailList rows={data.billedTo.details} />
            </div>
          ) : null}
          <div className="flex flex-col gap-3.5 rounded-3xl bg-card p-[22px]">
            <h2 className="text-[17px] font-semibold">{t("print.invoiceDetails")}</h2>
            <DetailList rows={data.details} />
          </div>
          <div className="flex items-start gap-3 rounded-3xl bg-[#e4e0fa] p-5 text-sm leading-relaxed text-[#1b1b1a]">
            <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <p>{t("print.browserTip")}</p>
          </div>
        </aside>
      </div>

      <details className="rounded-[20px] bg-card px-4 md:hidden print:hidden">
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
          {t("print.invoiceDetails")}
        </summary>
        <div className="flex flex-col gap-4 pb-4">
          {data.billedTo ? (
            <DetailList rows={[{ labelKey: "print.billedTo", value: data.billedTo.name }, ...data.billedTo.details]} />
          ) : null}
          <DetailList rows={data.details} />
        </div>
      </details>

      <div className="sticky bottom-0 z-10 flex items-center gap-2.5 rounded-3xl bg-card p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:hidden print:hidden">
        {data.pdfHref ? (
          <PdfDownloadButton
            href={data.pdfHref}
            iconOnly
            className="inline-flex size-[52px] shrink-0 items-center justify-center rounded-2xl border border-border bg-card disabled:opacity-70"
            iconClassName="size-5"
          />
        ) : null}
        <button
          type="button"
          onClick={onPrint}
          className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2.5 rounded-2xl bg-[var(--color-forest)] text-base font-semibold text-[var(--color-on-forest)]"
        >
          <Printer className="size-5" aria-hidden="true" />
          {t("common.print")}
        </button>
      </div>
    </div>
  );
}
