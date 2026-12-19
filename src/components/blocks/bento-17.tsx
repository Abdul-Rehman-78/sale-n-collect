"use client";

/**
 * Handwritten purchase bill → inventory extract preview (marketing tile).
 * Official search-lens block: `npm run add:bento-17` when licensed.
 */

import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type Bento17Line = {
  item: string;
  qty: string;
  rate: string;
  amount: string;
};

export type Bento17Props = {
  title: string;
  fileName: string;
  fileMeta: string;
  uploadingLabel: string;
  extractingLabel: string;
  docTitle: string;
  docNoLabel: string;
  docNo: string;
  docDateLabel: string;
  docDate: string;
  supplierLabel: string;
  supplierName: string;
  colItem: string;
  colQty: string;
  colRate: string;
  lines: Bento17Line[];
  totalLabel: string;
  totalValue: string;
  ariaLabel: string;
  className?: string;
};

type Phase = "upload" | "extract" | "done";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function HandwrittenInvoicePreview({
  scanning,
  entering,
}: {
  scanning: boolean;
  entering: boolean;
}) {
  return (
    <div
      className={cn(
        "bento-17-handwritten",
        entering && "bento-17-handwritten--enter",
        scanning && "bento-17-handwritten--scan",
      )}
      aria-hidden
    >
      <div className="bento-17-handwritten-paper">
        <span className="bento-17-handwritten-line bento-17-handwritten-line--title">Bill / Invoice</span>
        <span className="bento-17-handwritten-line">Al-Noor Traders</span>
        <span className="bento-17-handwritten-line bento-17-handwritten-line--faint">12-Mar-2026</span>
        <span className="bento-17-handwritten-rule" />
        <span className="bento-17-handwritten-line">Basmati 25kg · 40</span>
        <span className="bento-17-handwritten-line">Cooking oil 5L · 24</span>
        <span className="bento-17-handwritten-line bento-17-handwritten-line--faint">Tea pkt · 60</span>
        <span className="bento-17-handwritten-rule" />
        <span className="bento-17-handwritten-line bento-17-handwritten-line--total">Total 186,400</span>
      </div>
      {scanning ? <div className="bento-17-handwritten-scan" /> : null}
    </div>
  );
}

export function Bento17({
  title,
  fileName,
  fileMeta,
  uploadingLabel,
  extractingLabel,
  docTitle,
  docNoLabel,
  docNo,
  docDateLabel,
  docDate,
  supplierLabel,
  supplierName,
  colItem,
  colQty,
  colRate,
  lines,
  totalLabel,
  totalValue,
  ariaLabel,
  className,
}: Bento17Props) {
  const [phase, setPhase] = useState<Phase>("upload");
  const [progress, setProgress] = useState(0);
  const [visibleLines, setVisibleLines] = useState(0);
  const [showTotal, setShowTotal] = useState(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    let mounted = true;

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        if (mounted) fn();
      }, ms);
      timersRef.current.push(id);
    };

    if (prefersReducedMotion()) {
      setPhase("done");
      setProgress(100);
      setVisibleLines(lines.length);
      setShowTotal(true);
      return () => {
        mounted = false;
      };
    }

    const runCycle = () => {
      setPhase("upload");
      setProgress(12);
      setVisibleLines(0);
      setShowTotal(false);

      schedule(() => {
        setPhase("extract");
        setProgress(38);
      }, 800);
      schedule(() => setProgress(64), 1200);
      schedule(() => setProgress(88), 1600);
      schedule(() => {
        setPhase("done");
        setProgress(100);
      }, 2000);

      lines.forEach((_, index) => {
        schedule(() => setVisibleLines(index + 1), 2100 + index * 120);
      });

      schedule(() => setShowTotal(true), 2100 + lines.length * 120 + 100);

      const pause = 2100 + lines.length * 120 + 2800;
      schedule(runCycle, pause);
    };

    runCycle();

    return () => {
      mounted = false;
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, [lines]);

  const statusLabel = phase === "upload" ? uploadingLabel : extractingLabel;
  const showExtracted = phase === "done";

  return (
    <article
      data-animate="rise"
      className={cn(
        "bento-17 marketing-card flex h-full min-h-0 flex-col overflow-hidden bg-[var(--m-white)]",
        className,
      )}
      aria-label={ariaLabel}
    >
      <header className="bento-17-header">
        <span className="bento-17-header-icon" aria-hidden>
          <Upload className="size-3.5" strokeWidth={1.75} />
        </span>
        <span className="bento-17-header-title">{title}</span>
      </header>

      <div className="bento-17-body">
        <div className="bento-17-stage">
          <div
            className={cn(
              "bento-17-scene bento-17-scene--process",
              showExtracted && "bento-17-scene--hidden",
            )}
            aria-hidden={showExtracted}
          >
            <div className="bento-17-capture">
              <HandwrittenInvoicePreview
                scanning={phase === "extract"}
                entering={phase === "upload"}
              />
              <p className="bento-17-capture-meta">
                <span className="bento-17-capture-name">{fileName}</span>
                <span className="bento-17-capture-dot" aria-hidden>·</span>
                <span>{fileMeta}</span>
              </p>
            </div>
            <div className="bento-17-process-foot">
              <div className="bento-17-progress-track" aria-hidden>
                <div className="bento-17-progress-bar" style={{ width: `${progress}%` }} />
              </div>
              <p className="bento-17-status">{statusLabel}</p>
            </div>
          </div>

          <div
            className={cn(
              "bento-17-scene bento-17-scene--extracted",
              !showExtracted && "bento-17-scene--hidden",
            )}
            aria-live="polite"
            aria-hidden={!showExtracted}
          >
            <div className="bento-17-slip-shell">
              <article className="bento-17-slip">
                <p className="bento-17-slip-title">{docTitle}</p>
                <div className="bento-17-slip-meta">
                  <span>
                    <span className="bento-17-slip-label">{docNoLabel}</span> {docNo}
                  </span>
                  <span>
                    <span className="bento-17-slip-label">{docDateLabel}</span> {docDate}
                  </span>
                </div>
                <p className="bento-17-slip-supplier">
                  <span className="bento-17-slip-label">{supplierLabel}</span> {supplierName}
                </p>
                <div className="bento-17-slip-cols" aria-hidden>
                  <span>{colItem}</span>
                  <span>{colQty}</span>
                  <span>{colRate}</span>
                </div>
                <ul className="bento-17-slip-lines">
                  {lines.map((line, index) => (
                    <li
                      key={`${line.item}-${index}`}
                      className={cn(
                        "bento-17-slip-line",
                        index < visibleLines ? "bento-17-invoice-row--visible" : "bento-17-invoice-row--hidden",
                      )}
                    >
                      <span className="bento-17-slip-item">{line.item}</span>
                      <span className="bento-17-slip-nums">
                        <span>{line.qty}</span>
                        <span className="bento-17-slip-sep">×</span>
                        <span>{line.rate}</span>
                        <span className="bento-17-slip-eq">=</span>
                        <span className="bento-17-slip-amt">{line.amount}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p
                  className={cn(
                    "bento-17-slip-total",
                    showTotal ? "bento-17-invoice-total--visible" : "bento-17-invoice-total--hidden",
                  )}
                >
                  <span>{totalLabel}</span>
                  <span className="bento-17-slip-total-value">{totalValue}</span>
                </p>
              </article>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
