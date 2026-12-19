"use client";

import { Check, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type MarketingHsAutofillDemoProps = {
  itemLabel: string;
  itemName: string;
  hsLabel: string;
  hsCode: string;
  statusLooking: string;
  statusMatched: string;
  ariaLabel: string;
  className?: string;
};

type Phase = "item" | "lookup" | "matched";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function MarketingHsAutofillDemo({
  itemLabel,
  itemName,
  hsLabel,
  hsCode,
  statusLooking,
  statusMatched,
  ariaLabel,
  className,
}: MarketingHsAutofillDemoProps) {
  const [phase, setPhase] = useState<Phase>("item");
  const [typedChars, setTypedChars] = useState(0);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    if (prefersReducedMotion()) {
      setPhase("matched");
      setTypedChars(itemName.length);
      return () => {
        timersRef.current.forEach((id) => window.clearTimeout(id));
      };
    }

    const run = () => {
      setPhase("item");
      setTypedChars(0);

      let i = 0;
      const typeTick = () => {
        i += 1;
        setTypedChars(i);
        if (i < itemName.length) {
          schedule(typeTick, 28 + (i % 3) * 8);
        } else {
          schedule(() => setPhase("lookup"), 400);
          schedule(() => setPhase("matched"), 1400);
          schedule(run, 3800);
        }
      };
      schedule(typeTick, 350);
    };

    run();

    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, [itemName]);

  const displayedItem = itemName.slice(0, typedChars);
  const showHs = phase === "matched";
  const showLoader = phase === "lookup";
  const statusText = phase === "matched" ? statusMatched : statusLooking;

  return (
    <div
      className={cn("marketing-hs-demo", className)}
      aria-label={ariaLabel}
      aria-live="polite"
    >
      <div className="marketing-hs-demo-row">
        <span className="marketing-hs-demo-k">{itemLabel}</span>
        <span className="marketing-hs-demo-field marketing-hs-demo-field--item">
          {displayedItem}
          {phase === "item" && typedChars < itemName.length ? (
            <span className="marketing-hs-demo-caret" aria-hidden />
          ) : null}
        </span>
      </div>

      <div className="marketing-hs-demo-row">
        <span className="marketing-hs-demo-k">{hsLabel}</span>
        <span
          className={cn(
            "marketing-hs-demo-field marketing-hs-demo-field--hs",
            showHs && "marketing-hs-demo-field--filled",
          )}
        >
          {showLoader ? (
            <Loader2 className="size-4 animate-spin text-[var(--m-forest)]" aria-hidden />
          ) : showHs ? (
            hsCode
          ) : (
            <span className="text-[var(--m-muted)]">—</span>
          )}
        </span>
      </div>

      <p
        className={cn(
          "marketing-hs-demo-status",
          phase === "matched" && "marketing-hs-demo-status--done",
        )}
      >
        {phase === "matched" ? (
          <Check className="size-3.5 shrink-0" strokeWidth={2.5} aria-hidden />
        ) : showLoader ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin" strokeWidth={2} aria-hidden />
        ) : null}
        <span>{statusText}</span>
      </p>
    </div>
  );
}
