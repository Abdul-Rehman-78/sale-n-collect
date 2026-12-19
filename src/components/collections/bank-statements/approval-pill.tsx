"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Pixels of screen kept clear around the pill while dragging. */
const EDGE_GAP = 8;
/** Movement under this many pixels still counts as a click, not a drag. */
const DRAG_THRESHOLD = 4;

export type ApprovalPhase = "idle" | "applying" | "done";

type Offset = { x: number; y: number };

/**
 * Small black pill at the bottom centre of the review page. Collapsed, it shows the total and can be
 * dragged anywhere on screen; a click opens it. Open, the panel grows to fit its own text and the approve
 * button, with no empty gap. When the run finishes the button becomes "View board".
 */
export function ApprovalPill({
  count,
  creditCount,
  debitCount,
  needsClient,
  phase,
  disabled,
  onApprove,
  boardHref,
}: {
  count: number;
  creditCount: number;
  debitCount: number;
  /** Credits still waiting for a client. Shown beside the total while the pill is collapsed. */
  needsClient?: number;
  phase: ApprovalPhase;
  disabled: boolean;
  onApprove: () => void;
  boardHref: string;
}) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [contentWidth, setContentWidth] = useState(0);
  const [scrolling, setScrolling] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startY: number; origin: Offset; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  // Measure the expanded content (always rendered, width = its own text and button), so the pill fits it exactly.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const update = () => setContentWidth(el.offsetWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Scroll events do not bubble, so listen in the capture phase to catch the page's own scroll container too.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      setScrolling(true);
      clearTimeout(timer);
      timer = setTimeout(() => setScrolling(false), 220);
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      clearTimeout(timer);
    };
  }, []);
  const hidden = scrolling && !open && !dragging;

  const credit = creditCount.toLocaleString("en-PK");
  const debit = debitCount.toLocaleString("en-PK");
  const message =
    phase === "applying" ? (
      "Moving to Collection Board…"
    ) : (
      <>
        {phase === "done" ? "Moved " : null}
        <span className="text-emerald-300">{credit} credit</span>
        {" + "}
        <span className="text-rose-300">{debit} debit</span>
        {" → Collection Board"}
      </>
    );

  const toggle = () => setOpen((value) => !value);
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle();
    }
  };
  // Buttons inside the pill must not also toggle it.
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

  // Dragging only starts while collapsed, so the approve button and panel are never grabbed by accident.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (open || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button, a")) return;
    drag.current = { startX: event.clientX, startY: event.clientY, origin: offset, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    const pill = pillRef.current;
    if (!state || !pill) return;
    let dx = event.clientX - state.startX;
    let dy = event.clientY - state.startY;
    if (!state.moved) {
      if (Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return;
      state.moved = true;
      setDragging(true);
    }
    // Keep the whole pill on screen.
    const rect = pill.getBoundingClientRect();
    dx = Math.min(Math.max(dx, EDGE_GAP - rect.left), window.innerWidth - EDGE_GAP - rect.right);
    dy = Math.min(Math.max(dy, EDGE_GAP - rect.top), window.innerHeight - EDGE_GAP - rect.bottom);
    setOffset({ x: state.origin.x + dx, y: state.origin.y + dy });
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (state?.moved) {
      suppressClick.current = true;
      setDragging(false);
    }
  };

  const onClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    toggle();
  };

  const panelWidth = open ? contentWidth : 0;

  // Sticky and centred under the page content. The pill sizes to its content, and the panel animates its width.
  return (
    <div
      className="pointer-events-none sticky bottom-3 z-40 flex justify-center pt-2"
      style={{
        opacity: hidden ? 0 : 1,
        transform: hidden ? "translateY(14px)" : "translateY(0)",
        transition: `opacity 260ms ease, transform 320ms ${EASE}`,
      }}
    >
      <div
        ref={pillRef}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={open ? "Close approval" : "Open approval. Drag to move"}
        onClick={onClick}
        onKeyDown={onKey}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`${hidden ? "pointer-events-none" : "pointer-events-auto"} flex h-11 max-w-[calc(100vw-2rem)] select-none items-center overflow-hidden whitespace-nowrap rounded-[28px] bg-[#141413] text-white shadow-[0_12px_32px_rgba(20,20,19,0.22)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
          open ? "cursor-pointer pl-4 pr-1.5" : dragging ? "cursor-grabbing px-4" : "cursor-grab px-4"
        }`}
        style={{
          transform: `translate(${offset.x}px, ${offset.y}px)`,
          touchAction: open ? undefined : "none",
          transition: dragging ? "none" : `transform 300ms ${EASE}`,
        }}
      >
        <div className="flex shrink-0 items-center gap-2">
          <span className="whitespace-nowrap text-xs opacity-80">Total transactions</span>
          <span className="whitespace-nowrap text-[15px] font-bold tabular-nums">{count.toLocaleString("en-PK")}</span>
          {needsClient !== undefined && needsClient > 0 ? (
            <>
              <span aria-hidden className="h-4 w-px bg-white/25" />
              <span className="whitespace-nowrap text-xs tabular-nums opacity-70">{needsClient.toLocaleString("en-PK")} still need a client</span>
            </>
          ) : null}
        </div>
        <div
          className="min-w-0 shrink overflow-hidden"
          aria-hidden={!open}
          style={{
            width: panelWidth,
            opacity: open ? 1 : 0,
            transition: `width 420ms ${EASE}, opacity 300ms ease`,
          }}
        >
          <div ref={contentRef} className="flex w-max items-center">
            <span key={phase} className="animate-in fade-in pl-2 text-xs opacity-80 duration-300">
              {message}
            </span>
            <div className="shrink-0 pl-2" onClick={stop} onKeyDown={stop} onPointerDown={stop}>
              {phase === "done" ? (
                <Link
                  key="view-board"
                  href={boardHref}
                  tabIndex={open ? 0 : -1}
                  className="animate-in fade-in inline-flex h-9 items-center whitespace-nowrap rounded-[18px] bg-white px-4 text-sm font-semibold text-[#141413] duration-300 hover:bg-white/90"
                >
                  View board
                </Link>
              ) : (
                <button
                  key={phase}
                  type="button"
                  tabIndex={open ? 0 : -1}
                  disabled={disabled || phase === "applying"}
                  onClick={onApprove}
                  className="animate-in fade-in h-9 whitespace-nowrap rounded-[18px] bg-white px-4 text-sm font-semibold text-[#141413] duration-300 hover:bg-white/90 disabled:opacity-40"
                >
                  {phase === "applying" ? "Applying…" : "Approve & apply"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
