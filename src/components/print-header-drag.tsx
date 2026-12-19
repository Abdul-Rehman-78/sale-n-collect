"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { clampHeaderOffset, type BlockStyleKey, type HeaderOffset } from "@/lib/print-format-editor";
import { useBlockSelection } from "@/components/print-block-selection";

type DragStart = {
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  scale: number;
  /** Block box on screen when the drag started. Snapping works from this box plus the pointer movement. */
  rect: ScreenRect;
};
type ResizeStart = { startX: number; startY: number; originSize: number; scale: number };
type ScreenRect = { left: number; right: number; top: number; bottom: number };
type Guide = { axis: "x" | "y"; position: number; from: number; to: number };

/** How close (screen px) a block edge or centre must be to a neighbour's before it snaps and a guide shows. */
const SNAP_PX = 6;

/** Every editable header block on screen. Blocks snap to each other and to their shared parent. */
const snapRegistry = new Set<HTMLElement>();

function screenRectOf(el: HTMLElement): ScreenRect {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
}

function linesX(rect: ScreenRect) {
  return [rect.left, (rect.left + rect.right) / 2, rect.right];
}

function linesY(rect: ScreenRect) {
  return [rect.top, (rect.top + rect.bottom) / 2, rect.bottom];
}

type Snap = { delta: number; position: number; other: ScreenRect } | null;

/** Finds the closest neighbour line within SNAP_PX for one axis. `delta` is the proposed pointer move. */
function findSnap(
  axis: "x" | "y",
  start: ScreenRect,
  delta: number,
  others: ScreenRect[],
): Snap {
  const own = axis === "x" ? linesX(start) : linesY(start);
  let best: Snap = null;
  for (const other of others) {
    const targets = axis === "x" ? linesX(other) : linesY(other);
    for (const line of own) {
      for (const target of targets) {
        const diff = target - (line + delta);
        if (Math.abs(diff) > SNAP_PX) continue;
        if (!best || Math.abs(diff) < Math.abs(best.delta)) {
          best = { delta: diff, position: target, other };
        }
      }
    }
  }
  return best ? { delta: best.delta, position: best.position, other: best.other } : null;
}

/**
 * Wraps a header block (logo or company details) and moves it by the saved offset.
 * With onOffsetChange set, the block can be dragged freely and snaps to neighbouring blocks with guide lines.
 * With onResize set, a corner handle changes its size (used for the logo). Without either, the block only renders
 * at its position, so the printed invoice and the PDF match the settings preview.
 */
export function DraggableHeaderBlock({
  label,
  offset,
  onOffsetChange,
  onResize,
  resizeValue,
  resizeMin = 1,
  resizeMax = 1,
  resizeUnitsPerPx = 1,
  resizeUnitLabel = "size",
  scale,
  className,
  styleKey,
  children,
}: {
  label: string;
  /** Text block whose style this block edits. Clicking the block selects it in the Print Formats preview. */
  styleKey?: BlockStyleKey;
  offset: HeaderOffset;
  onOffsetChange?: (offset: HeaderOffset) => void;
  onResize?: (size: number) => void;
  /** Current size the resize handle starts from. */
  resizeValue?: number;
  resizeMin?: number;
  resizeMax?: number;
  /** How much one screen pixel of handle movement changes the size (1 for the logo height in px). */
  resizeUnitsPerPx?: number;
  resizeUnitLabel?: string;
  /** Visual scale applied to the block (percent of normal size, 100 = none). */
  scale?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragStart | null>(null);
  const resize = useRef<ResizeStart | null>(null);
  const [dragging, setDragging] = useState(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const style = {
    transform: `translate(${offset.x}px, ${offset.y}px) scale(${(scale ?? 100) / 100})`,
    transformOrigin: "top left",
  };
  const editable = Boolean(onOffsetChange || onResize);
  const selection = useBlockSelection();
  const isSelected = styleKey !== undefined && selection.selected === styleKey;

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || !onOffsetChange) return;
    snapRegistry.add(el);
    return () => {
      snapRegistry.delete(el);
    };
  }, [onOffsetChange]);

  if (!editable) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  /** Pointer movement is in screen pixels; the preview can be scaled, so divide by that scale. */
  function screenScale(el: HTMLElement) {
    return el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    // A styled line inside the block selects itself (SelectableText); otherwise the block selects its own key.
    const pointerTarget = event.target as HTMLElement | null;
    if (styleKey !== undefined && !pointerTarget?.closest("[data-style-key]")) selection.select(styleKey);
    if (!onOffsetChange) return;
    // Let clicks on controls inside the block (suggestion list, inputs, buttons) reach them instead of starting a drag.
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, button, [role="listbox"], [role="option"]')) return;
    const el = event.currentTarget;
    el.setPointerCapture(event.pointerId);
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
      scale: screenScale(el) || 1,
      rect: screenRectOf(el),
    };
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || !onOffsetChange) return;
    let dx = event.clientX - current.startX;
    let dy = event.clientY - current.startY;

    // Snap to the other header blocks and to the parent box (centre and edges), like a design tool.
    const self = event.currentTarget;
    const others = [...snapRegistry].filter((el) => el !== self).map(screenRectOf);
    const parent = self.parentElement;
    if (parent) others.push(screenRectOf(parent));

    const snapX = findSnap("x", current.rect, dx, others);
    const snapY = findSnap("y", current.rect, dy, others);
    if (snapX) dx += snapX.delta;
    if (snapY) dy += snapY.delta;

    const nextGuides: Guide[] = [];
    if (snapX) {
      const moved = { ...current.rect, left: current.rect.left + dx, right: current.rect.right + dx, top: current.rect.top + dy, bottom: current.rect.bottom + dy };
      nextGuides.push({
        axis: "x",
        position: snapX.position,
        from: Math.min(moved.top, snapX.other.top),
        to: Math.max(moved.bottom, snapX.other.bottom),
      });
    }
    if (snapY) {
      const moved = { ...current.rect, left: current.rect.left + dx, right: current.rect.right + dx, top: current.rect.top + dy, bottom: current.rect.bottom + dy };
      nextGuides.push({
        axis: "y",
        position: snapY.position,
        from: Math.min(moved.left, snapY.other.left),
        to: Math.max(moved.right, snapY.other.right),
      });
    }
    setGuides(nextGuides);

    onOffsetChange(
      clampHeaderOffset({
        x: current.originX + dx / current.scale,
        y: current.originY + dy / current.scale,
      }),
    );
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    setDragging(false);
    setGuides([]);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function startResize(event: PointerEvent<HTMLSpanElement>) {
    if (!onResize) return;
    // Stop the block's own drag from starting when the handle is used.
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    // Measure against the parent (not the block itself) so the block's own visual scale does not skew it.
    const parent = wrapperRef.current?.parentElement ?? event.currentTarget;
    resize.current = {
      startX: event.clientX,
      startY: event.clientY,
      originSize: resizeValue ?? resizeMin,
      scale: screenScale(parent) || 1,
    };
    setDragging(true);
  }

  function moveResize(event: PointerEvent<HTMLSpanElement>) {
    const current = resize.current;
    if (!current || !onResize) return;
    event.stopPropagation();
    // Diagonal drag: the average of horizontal and vertical movement sets the new size.
    const dx = (event.clientX - current.startX) / current.scale;
    const dy = (event.clientY - current.startY) / current.scale;
    const size = Math.round(current.originSize + ((dx + dy) / 2) * resizeUnitsPerPx);
    onResize(Math.min(resizeMax, Math.max(resizeMin, size)));
  }

  function endResize(event: PointerEvent<HTMLSpanElement>) {
    resize.current = null;
    setDragging(false);
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div
      ref={wrapperRef}
      role="group"
      aria-label={onOffsetChange ? `${label}. Drag to move` : label}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={cn(
        className,
        "relative",
        onOffsetChange && "cursor-move touch-none select-none",
        "rounded-md outline-1 outline-offset-4 transition-[outline-color] outline-dashed",
        dragging || isSelected ? "outline-primary outline-solid" : "outline-transparent hover:outline-primary/60"
      )}
      style={style}
    >
      {children}
      {onResize ? (
        <span
          role="slider"
          tabIndex={0}
          aria-label={`${label} ${resizeUnitLabel}`}
          aria-valuemin={resizeMin}
          aria-valuemax={resizeMax}
          aria-valuenow={resizeValue}
          onPointerDown={startResize}
          onPointerMove={moveResize}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          className="absolute -right-2.5 -bottom-2.5 flex size-4 cursor-nwse-resize touch-none items-center justify-center rounded-[3px] border border-primary bg-background shadow-sm"
        >
          <span aria-hidden="true" className="size-1.5 rounded-[1px] bg-primary" />
        </span>
      ) : null}
      {guides.length > 0 && typeof document !== "undefined"
        ? createPortal(
            <>
              {guides.map((guide, index) =>
                guide.axis === "x" ? (
                  <div
                    key={`x-${index}`}
                    aria-hidden="true"
                    className="pointer-events-none fixed z-[60] w-px bg-primary"
                    style={{ left: guide.position, top: guide.from, height: guide.to - guide.from }}
                  />
                ) : (
                  <div
                    key={`y-${index}`}
                    aria-hidden="true"
                    className="pointer-events-none fixed z-[60] h-px bg-primary"
                    style={{ top: guide.position, left: guide.from, width: guide.to - guide.from }}
                  />
                )
              )}
            </>,
            document.body
          )
        : null}
    </div>
  );
}
