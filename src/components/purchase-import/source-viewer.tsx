"use client";

import { useState } from "react";
import Image from "next/image";
import { ExternalLink, FileImage, FileText, RotateCcw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { isPurchaseImportImageMime } from "@/lib/purchase-import/constants";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function ImportSourceViewer({
  id,
  fileName,
  mimeType = "application/pdf",
}: {
  id: string;
  fileName: string;
  mimeType?: string;
}) {
  // The file route authenticates with the session cookie, so the browser loads
  // the stored file directly. No server action or blob copy is needed.
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sourceUrl = `/api/purchase-imports/${id}/pdf`;
  const src = attempt ? `${sourceUrl}?retry=${attempt}` : sourceUrl;
  const isImage = isPurchaseImportImageMime(mimeType);
  const sourceLabel = isImage ? "Source image" : "Source PDF";

  function retry() {
    setFailed(false);
    setLoaded(false);
    setAttempt((value) => value + 1);
  }

  const panel = (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] bg-card px-4 py-3">
        <span className="text-sm font-medium">{sourceLabel}</span>
        <a
          href={sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-8 items-center gap-1.5 text-xs font-medium hover:underline"
        >
          Open file <ExternalLink className="size-3.5" />
        </a>
      </div>
      <div className="relative min-h-0 flex-1">
        {!loaded && !failed ? (
          <div
            role="status"
            className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground"
          >
            <Spinner className="size-4" />
            Loading…
          </div>
        ) : null}
        {failed ? (
          <div
            role="alert"
            className="flex h-full flex-col items-center justify-center gap-3 p-5 text-center"
          >
            {isImage ? (
              <FileImage className="size-7 text-muted-foreground" strokeWidth={1.5} />
            ) : (
              <FileText className="size-7 text-muted-foreground" strokeWidth={1.5} />
            )}
            <p className="text-sm font-medium">The source file couldn’t be loaded</p>
            <p className="text-xs text-muted-foreground">Your saved review is still available.</p>
            <Button type="button" variant="outline" onClick={retry}>
              <RotateCcw className="size-4" />
              Try again
            </Button>
          </div>
        ) : isImage ? (
          <div className="scrollbar-hide relative h-full overflow-auto">
            <Image
              key={src}
              src={src}
              alt={`Source image: ${fileName}`}
              fill
              unoptimized
              sizes="(min-width: 1000px) 35vw, 100vw"
              className="object-contain p-4"
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
            />
          </div>
        ) : (
          <iframe
            key={src}
            title={`Source PDF: ${fileName}`}
            src={`${src}#pagemode=none&navpanes=0&view=FitH`}
            className="absolute inset-0 h-full w-full border-0"
            onLoad={() => setLoaded(true)}
          />
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="purchase-import-source overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)]">
        {panel}
      </aside>
      <div className="purchase-import-source-trigger">
        <Sheet>
          <SheetTrigger render={<Button variant="outline" className="w-full sm:w-auto" />}>
            {isImage ? <FileImage className="size-4" /> : <FileText className="size-4" />}
            View source
          </SheetTrigger>
          <SheetContent side="bottom" className="h-[90dvh] max-h-[90dvh] p-0">
            <SheetHeader className="shrink-0 border-b px-5 py-3">
              <SheetTitle className="truncate">{fileName}</SheetTitle>
            </SheetHeader>
            <div className="min-h-0 flex-1">{panel}</div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
