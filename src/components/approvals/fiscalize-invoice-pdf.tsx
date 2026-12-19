"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchInboxPdfUrl } from "@/components/whatsapp/inbox/attachment-preview-utils";

type PdfState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error"; message: string };

/**
 * PDF viewer open parameters, the same ones the WhatsApp inbox attachment viewer uses: hide the
 * thumbnail sidebar and fit the page to the frame width. Other browsers ignore the fragment.
 */
const VIEWER_OPEN_PARAMS = "#pagemode=none&navpanes=0&view=FitH";

/**
 * Inline PDF frames only work on desktop browsers. iPhone and iPad Safari (including iPadOS, which
 * reports itself as a Mac) do not render PDFs inside an iframe, so those devices get a link that
 * opens the PDF in its own tab.
 */
function canInlinePdfFrame(): boolean {
  if (!window.matchMedia("(min-width: 768px)").matches) return false;
  const iPadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return !/iPhone|iPad|iPod/.test(navigator.userAgent) && !iPadOs;
}

/**
 * Invoice PDF for an approval review. Desktop browsers preview the PDF in a frame, loaded the same way
 * as WhatsApp inbox attachments (fetched once as a blob, cached, and retried on failure). Touch devices
 * open the PDF in a new tab.
 */
export function FiscalizeInvoicePdf({
  previewHref,
  downloadHref,
  title,
}: {
  previewHref: string;
  downloadHref: string;
  title: string;
}) {
  // null until the browser has been checked, so the first paint does not flash the wrong layout.
  const [inline, setInline] = useState<boolean | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const update = () => setInline(canInlinePdfFrame());
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  if (inline === null) {
    return <div className="h-11" aria-hidden />;
  }

  if (!inline) {
    return (
      <div className="flex flex-wrap items-center gap-2.5">
        <a
          href={previewHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[var(--color-ink-solid)] px-4 text-sm font-medium text-[var(--color-on-ink)]"
        >
          <FileText className="size-4" aria-hidden />
          Open PDF
        </a>
        <a
          href={downloadHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--color-border-subtle)] px-4 text-sm font-medium"
        >
          <Download className="size-4" aria-hidden />
          Download
        </a>
      </div>
    );
  }

  return <InlinePdfFrame previewHref={previewHref} downloadHref={downloadHref} title={title} />;
}

function InlinePdfFrame({
  previewHref,
  downloadHref,
  title,
}: {
  previewHref: string;
  downloadHref: string;
  title: string;
}) {
  const [state, setState] = useState<PdfState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });

    // Shared with the WhatsApp inbox: one blob per URL, reused across opens. The URL carries the
    // document's last edit, so a changed invoice is fetched again.
    fetchInboxPdfUrl(previewHref)
      .then((objectUrl) => {
        if (alive) setState({ status: "ready", url: objectUrl });
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setState({
          status: "error",
          message: error instanceof Error && error.message ? error.message : "The invoice PDF could not be loaded.",
        });
      });

    return () => {
      alive = false;
    };
  }, [previewHref, attempt]);

  if (state.status === "loading") {
    return (
      <div className="flex h-[78vh] min-h-[560px] items-center justify-center gap-2 rounded-2xl bg-[var(--color-field)] text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Preparing the invoice PDF…
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-2xl bg-[var(--color-field)] px-6 py-10 text-center">
        <FileText className="size-6 text-muted-foreground" aria-hidden />
        <p className="max-w-sm text-sm text-muted-foreground">{state.message}</p>
        <Button type="button" variant="outline" onClick={() => setAttempt((count) => count + 1)}>
          <RotateCcw />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <iframe
        title={title}
        src={`${state.url}${VIEWER_OPEN_PARAMS}`}
        className="h-[78vh] min-h-[560px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-white"
      />
      <div className="flex justify-end">
        <a
          href={downloadHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-ink)] hover:underline"
        >
          <Download className="size-3.5" aria-hidden />
          Download PDF
        </a>
      </div>
    </div>
  );
}
