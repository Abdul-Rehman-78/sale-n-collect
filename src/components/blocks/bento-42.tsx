"use client";

import Image from "next/image";
import { gsap } from "gsap";
import { ArrowLeftRight } from "lucide-react";
import { useEffect, useRef } from "react";
import {
  Bento42HandwrittenInvoice as HandwrittenInvoiceBefore,
  type Bento42HandwrittenInvoice as HandwrittenInvoiceSketch,
} from "@/components/blocks/bento-42-handwritten-invoice";
import { cn } from "@/lib/utils";

export type { HandwrittenInvoiceSketch as Bento42HandwrittenInvoice };

export type Bento42Props = {
  beforeLabel?: string;
  afterLabel?: string;
  beforeInvoice?: HandwrittenInvoiceSketch;
  afterImageSrc: string;
  afterImageAlt?: string;
  className?: string;
  initialPosition?: number;
  autoAnimate?: boolean;
  ariaLabel?: string;
};

const DEFAULT_BEFORE_INVOICE: HandwrittenInvoiceSketch = {
  title: "Tax Invoice", invoiceNo: "SI-___?", date: "12 Oct", buyer: "Customer ???",
  line1: "Steel bars × 12", line2: "Cement × 40 bags", total: "Total ≈ ???", fbrNote: "FBR # ?????",
};
const clampPosition = (value: number) => Math.min(100, Math.max(0, value));
const SWEEP_START = 32;
const SWEEP_END = 68;

function paintPosition(
  root: HTMLElement | null,
  range: HTMLInputElement | null,
  value: number,
  valuetext: string,
) {
  const clamped = clampPosition(value);
  root?.style.setProperty("--bento-42-pos", `${clamped}%`);
  if (!range || document.activeElement === range) return;
  range.value = String(clamped);
  range.setAttribute("aria-valuenow", String(Math.round(clamped)));
  range.setAttribute("aria-valuetext", valuetext);
}

export function Bento42({
  beforeLabel = "Before", afterLabel = "After", beforeInvoice = DEFAULT_BEFORE_INVOICE,
  afterImageSrc, afterImageAlt = "After", className, initialPosition = 50,
  autoAnimate = true, ariaLabel = "Image comparison slider",
}: Bento42Props) {
  const rootRef = useRef<HTMLElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const tweenRef = useRef<gsap.core.Tween | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const range = rangeRef.current;
    const valuetextFor = (value: number) =>
      `${Math.round(value)}% ${beforeLabel}, ${100 - Math.round(value)}% ${afterLabel}`;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!autoAnimate || reduced) {
      paintPosition(root, range, initialPosition, valuetextFor(initialPosition));
      return;
    }
    const target = { value: SWEEP_START };
    paintPosition(root, range, SWEEP_START, valuetextFor(SWEEP_START));
    const tween = gsap.to(target, {
      value: SWEEP_END,
      duration: 2.75,
      ease: "sine.inOut",
      yoyo: true,
      repeat: -1,
      onUpdate: () => paintPosition(root, range, target.value, valuetextFor(target.value)),
    });
    tweenRef.current = tween;
    return () => { tween.kill(); tweenRef.current = null; };
  }, [afterLabel, autoAnimate, beforeLabel, initialPosition]);

  function stopAuto() { tweenRef.current?.kill(); tweenRef.current = null; }

  return (
    <article ref={rootRef} data-animate="rise" className={cn("bento-42 bento-42--compare marketing-card relative flex h-full min-h-0 flex-col overflow-hidden", className)} role="group" aria-label={ariaLabel} style={{ "--bento-42-pos": `${clampPosition(initialPosition)}%` } as React.CSSProperties}>
      <div className="bento-42-labels" dir="ltr">
        <span className="bento-42-tag">{beforeLabel}</span>
        <span className="bento-42-tag">{afterLabel}</span>
      </div>
      <div className="bento-42-stage" dir="ltr">
        <div className="bento-42-layer bento-42-layer--before"><HandwrittenInvoiceBefore invoice={beforeInvoice} /></div>
        <div className="bento-42-layer bento-42-layer--after">
          <div className="bento-42-dashboard-frame">
            <Image src={afterImageSrc} alt={afterImageAlt} fill sizes="(min-width: 768px) 32rem, 100vw" className="object-cover object-top" draggable={false} />
          </div>
        </div>
        <div className="bento-42-divider" aria-hidden />
        <span className="bento-42-handle" aria-hidden>
          <ArrowLeftRight size={18} strokeWidth={2} />
        </span>
        <input ref={rangeRef} type="range" min={0} max={100} step={0.1} defaultValue={initialPosition}
          aria-label={ariaLabel}
          className="bento-42-range" onPointerDown={stopAuto} onKeyDown={stopAuto}
          onChange={event => {
            stopAuto();
            const next = clampPosition(event.currentTarget.valueAsNumber);
            paintPosition(rootRef.current, null, next, "");
            event.currentTarget.setAttribute("aria-valuenow", String(Math.round(next)));
            event.currentTarget.setAttribute("aria-valuetext", `${Math.round(next)}% ${beforeLabel}, ${100 - Math.round(next)}% ${afterLabel}`);
          }} />
      </div>
    </article>
  );
}
