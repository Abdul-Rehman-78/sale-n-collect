"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  applyPercent,
  applySteps,
  describeApply,
  type ApplyProgress,
  type ApplyStepState,
} from "@/lib/bank-statement/apply-progress";
import { cn } from "@/lib/utils";

const RING = 2 * Math.PI * 54;
const pkr = (value: number) => `PKR ${Math.round(value).toLocaleString("en-PK")}`;

function StepIcon({ state }: { state: ApplyStepState }) {
  if (state === "done") {
    return (
      <span className="grid size-[22px] place-items-center rounded-full bg-[var(--color-forest)] text-white" aria-hidden>
        <Check className="size-3.5" strokeWidth={3} />
      </span>
    );
  }
  if (state === "active") {
    return (
      <span
        aria-hidden
        className="size-[18px] animate-spin rounded-full border-[2.5px] border-[var(--color-border-subtle)] border-t-[var(--color-forest)] motion-reduce:animate-none"
      />
    );
  }
  return <span aria-hidden className="size-3.5 rounded-full border-2 border-[var(--color-border-subtle)]" />;
}

/**
 * Full-screen progress for applying a bank statement: the stages, live counts, and the credits
 * as they are recorded. Driven by real results, never a timer.
 */
export function BankStatementApplyProgress({
  progress,
  startedAt,
  fileName,
  onMinimize,
  onClose,
}: {
  progress: ApplyProgress;
  startedAt: number;
  fileName?: string;
  /** Shown while applying; shrinks the card to a draggable circle so the work carries on behind other pages. */
  onMinimize?: () => void;
  onClose: () => void;
}) {
  const [now, setNow] = useState(startedAt);
  const running = progress.phase === "working" || progress.phase === "finishing";

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [running]);

  // Keep the page behind from scrolling while the overlay is open.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const steps = applySteps(progress);
  const { title, subtitle } = describeApply(progress);
  const percent = applyPercent(progress);
  const finished = progress.phase === "done";
  const failed = progress.phase === "error";
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const feed = progress.feed.slice(-4).reverse();

  const overlay = (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--color-canvas,#F1F0EC)]/70 p-4 backdrop-blur-sm" dir="ltr" lang="en">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-progress-title"
        className="relative max-h-full w-full max-w-[560px] overflow-y-auto rounded-[24px] border border-[#E6E4DD] bg-card p-5 shadow-[0_24px_48px_-16px_rgba(20,20,19,0.22),0_2px_6px_rgba(20,20,19,0.06)] sm:p-7"
      >
        {onMinimize ? (
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize and keep working"
            title="Minimize"
            className="absolute end-3 top-3 grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-[var(--color-field)] hover:text-foreground"
          >
            <Minus className="size-5" aria-hidden />
          </button>
        ) : null}
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="relative size-[96px] shrink-0 sm:size-[120px]">
            <svg viewBox="0 0 120 120" className="size-full" aria-hidden>
              <circle cx="60" cy="60" r="54" fill="none" stroke="var(--color-field)" strokeWidth="8" />
              <circle
                cx="60"
                cy="60"
                r="54"
                fill="none"
                stroke={failed ? "var(--destructive, #b91c1c)" : "var(--color-forest)"}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={RING}
                strokeDashoffset={RING * (1 - percent / 100)}
                transform="rotate(-90 60 60)"
                className="transition-[stroke-dashoffset] duration-200 ease-linear motion-reduce:transition-none"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              {finished ? (
                <Check className="size-9 text-[var(--color-forest)]" strokeWidth={2.6} aria-label="Finished" />
              ) : (
                <>
                  <span className="text-[26px] font-bold leading-none tracking-tight tabular-nums sm:text-3xl">{percent}%</span>
                  <span className="mt-1 text-[11px] text-muted-foreground tabular-nums">{elapsed}</span>
                </>
              )}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline gap-1.5">
              <span className="text-[15px] font-bold">Amekit Sales and Collect</span>
              <span className="text-[10px] tracking-[0.14em] text-muted-foreground">ERP</span>
            </p>
            {fileName ? <p className="mt-1 truncate text-xs text-muted-foreground" title={fileName}>{fileName}</p> : null}
            <h2 id="apply-progress-title" className="mt-2 text-xl font-semibold leading-tight tracking-[-0.01em] sm:text-[22px]">{title}</h2>
            <p role="status" aria-live="polite" className="mt-1.5 text-sm leading-snug text-muted-foreground">{subtitle}</p>
          </div>
        </div>

        <ol className="mt-5 space-y-1">
          {steps.map((step) => (
            <li
              key={step.key}
              className={cn("flex min-h-10 items-center gap-3 rounded-2xl px-3 py-1", step.state === "active" && "bg-[var(--color-field)]")}
            >
              <span className="grid size-[22px] shrink-0 place-items-center"><StepIcon state={step.state} /></span>
              <span className={cn("min-w-0 flex-1 text-sm", step.state === "waiting" ? "text-muted-foreground" : "text-foreground", step.state === "active" && "font-semibold")}>
                {step.label}
              </span>
              <span className="whitespace-nowrap text-[13px] tabular-nums text-muted-foreground">{step.detail}</span>
            </li>
          ))}
        </ol>

        <div className="mt-4 min-h-[112px] border-t border-[var(--color-border-subtle)] pt-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{finished ? "Last recorded" : "Happening now"}</p>
          {feed.length ? (
            <ul className="mt-2 space-y-1.5">
              {feed.map((item) => (
                <li key={item.id} className="flex items-center gap-2.5 text-[13px]">
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                      !item.ok
                        ? "bg-destructive/10 text-destructive"
                        : item.kind === "payment"
                          ? "bg-[#E6F0EB] text-[#1F3C32]"
                          : "bg-[var(--color-lavender-soft)] text-[#3F2FA0]",
                    )}
                  >
                    {!item.ok ? "Needs attention" : item.kind === "payment" ? "Payment" : "Bank statement lane"}
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={item.name}>{item.name}</span>
                  <span className="font-semibold tabular-nums">{pkr(item.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[13px] text-muted-foreground">Each credit shows here as soon as it is recorded.</p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="flex-1 text-xs leading-snug text-muted-foreground">
            {running ? "You can minimize this and keep working. Keep this browser tab open until it finishes." : finished ? "Overview totals and the Board are up to date." : "Credits already recorded are kept."}
          </p>
          {!running ? (
            <div className="flex shrink-0 gap-2">
              {finished ? (
                <Link href="/collections/board" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] px-4 text-sm font-medium hover:bg-[var(--color-field)]">
                  Open Board
                </Link>
              ) : null}
              <Button type="button" onClick={onClose} className="min-h-11 rounded-xl px-5">Close</Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(overlay, document.body);
}


const BUBBLE = 76;
const BUBBLE_KEY = "jadeedx-apply-bubble";
const RING_SMALL = 2 * Math.PI * 31;

/**
 * The minimized card: a small circle with the percentage ring. Drag it anywhere; click or press Enter to
 * open the full card again.
 */
export function BankStatementApplyBubble({
  progress,
  fileName,
  onExpand,
}: {
  progress: ApplyProgress;
  fileName: string;
  onExpand: () => void;
}) {
  const percent = applyPercent(progress);
  const finished = progress.phase === "done";
  const failed = progress.phase === "error" || (finished && progress.failedPayment + progress.failedLane > 0);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  const clamp = useCallback((x: number, y: number) => ({
    x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - BUBBLE - 8)),
    y: Math.min(Math.max(8, y), Math.max(8, window.innerHeight - BUBBLE - 8)),
  }), []);

  // Remember where the person left it, and keep it on screen when the window changes size.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(BUBBLE_KEY) ?? "null") as { x: number; y: number } | null;
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) setPosition(clamp(saved.x, saved.y));
    } catch { /* No saved position: use the default corner. */ }
    const onResize = () => setPosition((current) => (current ? clamp(current.x, current.y) : current));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clamp]);

  const label = finished
    ? `${fileName}: finished. Open details`
    : progress.phase === "error"
      ? `${fileName}: stopped. Open details`
      : `Applying ${fileName}, ${percent} percent. Open details`;

  return createPortal(
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        if (justDragged.current) {
          justDragged.current = false;
          return;
        }
        onExpand();
      }}
      onPointerDown={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        drag.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top, startX: event.clientX, startY: event.clientY, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (!active) return;
        if (!active.moved && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < 5) return;
        active.moved = true;
        setPosition(clamp(event.clientX - active.dx, event.clientY - active.dy));
      }}
      onPointerUp={(event) => {
        const active = drag.current;
        drag.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        if (active?.moved) {
          justDragged.current = true;
          setPosition((current) => {
            if (current) {
              try { window.localStorage.setItem(BUBBLE_KEY, JSON.stringify(current)); } catch { /* Storage unavailable: the position is simply not kept. */ }
            }
            return current;
          });
        }
      }}
      onPointerCancel={() => { drag.current = null; }}
      className={cn(
        "fixed z-[90] grid cursor-grab touch-none select-none place-items-center rounded-full border border-[#E6E4DD] bg-card shadow-[0_12px_28px_-8px_rgba(20,20,19,0.35)] transition-shadow hover:shadow-[0_16px_32px_-8px_rgba(20,20,19,0.45)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)]",
        position === null && "bottom-24 end-4 md:bottom-6",
      )}
      style={{ width: BUBBLE, height: BUBBLE, ...(position ? { left: position.x, top: position.y } : {}) }}
    >
      <svg viewBox="0 0 70 70" className="absolute inset-0 size-full" aria-hidden>
        <circle cx="35" cy="35" r="31" fill="none" stroke="var(--color-field)" strokeWidth="6" />
        <circle
          cx="35"
          cy="35"
          r="31"
          fill="none"
          stroke={failed ? "var(--destructive, #b91c1c)" : "var(--color-forest)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={RING_SMALL}
          strokeDashoffset={RING_SMALL * (1 - percent / 100)}
          transform="rotate(-90 35 35)"
          className="transition-[stroke-dashoffset] duration-200 ease-linear motion-reduce:transition-none"
        />
      </svg>
      {finished && !failed ? (
        <Check className="relative size-7 text-[var(--color-forest)]" strokeWidth={3} aria-hidden />
      ) : (
        <span className="relative text-[17px] font-bold leading-none tracking-tight tabular-nums">{percent}%</span>
      )}
    </button>,
    document.body,
  );
}
