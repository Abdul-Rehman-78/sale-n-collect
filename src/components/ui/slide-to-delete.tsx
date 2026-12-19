"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

const THUMB = 40;
const INSET = 4;
/** Share of the track the thumb must reach before the action runs. */
const CONFIRM_AT = 0.9;

/**
 * Slide-to-confirm control for destructive actions. The user drags the trash thumb to the end of the track;
 * releasing early snaps it back. Arrow keys move it too, so the control works without a pointer.
 */
export function SlideToDelete({
  label,
  pendingLabel = "Deleting…",
  pending = false,
  disabled = false,
  onConfirm,
  className,
}: {
  label: string;
  pendingLabel?: string;
  pending?: boolean;
  disabled?: boolean;
  onConfirm: () => void | Promise<void>;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const offsetRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const startX = useRef(0);
  const startOffset = useRef(0);
  const [done, setDone] = useState(false);
  const [max, setMax] = useState(0);

  useLayoutEffect(() => {
    const measure = () => setMax(maxOffset());
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  function maxOffset() {
    const track = trackRef.current;
    return track ? Math.max(0, track.clientWidth - THUMB - INSET * 2) : 0;
  }

  function move(next: number) {
    offsetRef.current = next;
    setOffset(next);
  }

  function finish() {
    const max = maxOffset();
    if (max > 0 && offsetRef.current >= max * CONFIRM_AT) {
      move(max);
      setDone(true);
      void onConfirm();
    } else {
      move(0);
    }
  }

  const locked = disabled || pending || done;
  const progress = max > 0 ? Math.min(1, offset / max) : 0;

  return (
    <div
      ref={trackRef}
      className={cn(
        "bg-destructive/10 ring-destructive/15 relative h-12 w-full touch-none overflow-hidden rounded-full ring-1 select-none",
        locked && "opacity-70",
        className,
      )}
    >
      <span
        aria-hidden
        className="text-destructive pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-semibold"
        style={{ opacity: 1 - progress, paddingLeft: THUMB }}
      >
        {pending || done ? pendingLabel : label}
      </span>
      <button
        type="button"
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        disabled={locked}
        onPointerDown={(event) => {
          if (locked) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          startX.current = event.clientX;
          startOffset.current = offsetRef.current;
          setDragging(true);
        }}
        onPointerMove={(event) => {
          if (!dragging) return;
          const next = Math.min(maxOffset(), Math.max(0, startOffset.current + event.clientX - startX.current));
          move(next);
        }}
        onPointerUp={() => {
          if (!dragging) return;
          setDragging(false);
          finish();
        }}
        onPointerCancel={() => {
          if (!dragging) return;
          setDragging(false);
          move(0);
        }}
        onKeyDown={(event) => {
          if (locked) return;
          const step = maxOffset() * 0.2;
          if (event.key === "ArrowRight") {
            event.preventDefault();
            move(Math.min(maxOffset(), offsetRef.current + step));
            if (offsetRef.current >= maxOffset() * CONFIRM_AT) finish();
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            move(Math.max(0, offsetRef.current - step));
          }
        }}
        style={{ transform: `translateX(${offset}px)`, left: INSET, top: INSET, width: THUMB, height: THUMB }}
        className={cn(
          "absolute flex items-center justify-center rounded-full bg-destructive text-white shadow-sm focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:outline-none",
          locked ? "cursor-default" : "cursor-grab active:cursor-grabbing",
          !dragging && "transition-transform duration-200 ease-out",
        )}
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </div>
  );
}
