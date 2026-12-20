"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export type GridPulseProps = Omit<
  React.ComponentPropsWithoutRef<"div">,
  "children"
> & {
  /** Cell size in px. The hairlines and the lit cells share it. */
  cell?: number;
  /** Whether pointer movement lights cells on hover. Set false for a static grid. */
  interactive?: boolean;
  /** How far from the pointer a cell can still catch light, in cells. */
  reach?: number;
  /** How many cells light on their own each beat, so the grid is never dead. */
  ambient?: number;
  /** A lid, so a fast sweep cannot light the whole field at once. */
  maxLit?: number;
  /**
   * Elements whose lines of text the light holds back from, looked up
   * inside the grid's parent.
   */
  avoid?: string;
};

/**
 * Exact light-mode Amekit Sales and Collect accent token families (from src/app/globals.css).
 * Cells pick directly from these token swatches rather than interpolating around
 * the HSL hue wheel (which would invent non-brand rainbow hues like red/yellow/cyan).
 *
 * - Green: --color-lime (#d9edbf), --color-lime-strong (#8bd450), --color-forest (#274b3f) tints
 * - Orange: --color-warning-tint (#ffe9d9), --color-orange (#fe8c4e) tints
 * - Purple: --color-violet-soft (#dcd2fb), --color-violet (#b7a4f4), --color-lilac (#e2a6ee), --color-violet-deep (#6b47dc) tints
 */
const ERP_TOKEN_BANDS: ReadonlyArray<ReadonlyArray<string>> = [
  // Top: ERP Green (forest + lime tokens)
  ["#e8f4dc", "#d9edbf", "#c5e5a3", "#a8dc78", "#d2e2db", "#b4cfc3"],
  // Middle: ERP Orange (warning-tint + orange tokens)
  ["#fff0e4", "#ffe9d9", "#ffd5b5", "#ffbc8c", "#fe9f68", "#fe8c4e"],
  // Bottom: ERP Purple (violet-soft + violet + lilac tokens)
  ["#eee8fd", "#dcd2fb", "#cabcf8", "#b7a4f4", "#ecd0f4", "#e2a6ee"],
];

/** How faint a cell goes right behind a line of text. */
const FAINT = 0.13;
/** How many cells it takes to come back up to full strength. */
const FADE = 2.2;
/** Clearing kept around each line of text, in px. */
const PAD = 5;
const FADE_IN = 160;
const FADE_OUT = 750;

type Cell = {
  col: number;
  row: number;
  colour: string;
  /** How much of its colour the cell is allowed, 0 to 1. */
  dim: number;
  born: number;
  /** When it starts to fade out. */
  until: number;
};

const easeOut = (t: number) => 1 - (1 - t) ** 2;
const easeIn = (t: number) => t * t;

function pickErpTokenColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  // Weighted vertical bands: 45% green (top), 10% orange (slim center band, -70%), 45% purple (bottom).
  const greenEnd = 0.45;
  const orangeEnd = 0.55;
  const feather = 0.04;

  let bandIndex: number;
  if (clamped < greenEnd - feather) {
    bandIndex = 0;
  } else if (clamped < greenEnd + feather) {
    bandIndex = Math.random() < (clamped - (greenEnd - feather)) / (feather * 2) ? 1 : 0;
  } else if (clamped < orangeEnd - feather) {
    bandIndex = 1;
  } else if (clamped < orangeEnd + feather) {
    bandIndex = Math.random() < (clamped - (orangeEnd - feather)) / (feather * 2) ? 2 : 1;
  } else {
    bandIndex = 2;
  }

  const palette = ERP_TOKEN_BANDS[bandIndex];
  return palette[Math.floor(Math.random() * palette.length)];
}

/**
 * A fine light-mode grid that takes colour where the pointer passes and lets it
 * go a moment later, with a few cells lighting on their own. Uses Amekit Sales and Collect
 * accent colours (green, orange, purple) down the field so a sweep reveals a
 * coherent band of colour rather than confetti.
 *
 * Place it inside a positioned container, under the content. It is
 * decoration only: hidden from assistive tech, transparent to the pointer,
 * drawn on one canvas that sleeps whenever nothing is lit, paused off screen,
 * and still for readers who ask for reduced motion.
 */
export function GridPulse({
  cell = 24,
  interactive = true,
  reach = 1.6,
  ambient = 2,
  maxLit = 180,
  avoid = "[data-grid-avoid]",
  className,
  style,
  ...props
}: GridPulseProps) {
  const box = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const hoverEnabled = interactive && reach > 0;
  const canvasActive = hoverEnabled || ambient > 0;

  React.useEffect(() => {
    if (!canvasActive) return;
    const el = box.current;
    const paper = canvas.current;
    const ctx = paper?.getContext("2d");
    if (!el || !paper || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cols = 1;
    let rows = 1;
    let width = 0;
    let height = 0;
    let clear: DOMRect[] = [];
    const cells = new Map<string, Cell>();

    // Protect the lines of text, not the boxes that hold them: a paragraph
    // set to a measure keeps that width on its short last line too, and the
    // box would hold a band of cells dark where there is nothing to read.
    const measureText = () => {
      if (width === 0 || height === 0) {
        clear = [];
        return;
      }
      const bounds = el.getBoundingClientRect();
      const scope = el.parentElement ?? document;
      clear = [...scope.querySelectorAll(avoid)].flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()].filter(
          (r) => r.width > 0 && r.height > 0,
        );
        const boxes = lines.length > 0 ? lines : [node.getBoundingClientRect()];
        return boxes.map(
          (r) =>
            new DOMRect(
              r.left - bounds.left - PAD,
              r.top - bounds.top - PAD,
              r.width + PAD * 2,
              r.height + PAD * 2,
            ),
        );
      });
    };

    const measure = () => {
      width = el.clientWidth;
      height = el.clientHeight;
      if (width === 0 || height === 0) {
        cells.clear();
        return;
      }
      cols = Math.max(1, Math.ceil(width / cell));
      rows = Math.max(1, Math.ceil(height / cell));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      paper.width = Math.round(width * dpr);
      paper.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      measureText();
      wake();
    };

    /**
     * How bright a cell may be, by its distance from the nearest line of
     * text. Cells behind the words go faint rather than dark: a hole cut in
     * the grid reads as a fault, a dip in brightness reads as depth.
     */
    const brightness = (col: number, row: number) => {
      const x = col * cell + cell / 2;
      const y = row * cell + cell / 2;
      let nearest = Number.POSITIVE_INFINITY;
      for (const r of clear) {
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        nearest = Math.min(nearest, Math.hypot(dx, dy));
        if (nearest === 0) break;
      }
      if (nearest === Number.POSITIVE_INFINITY) return 1;
      return FAINT + (1 - FAINT) * Math.min(1, nearest / (FADE * cell));
    };

    const ink = (row: number) => {
      const t = rows > 1 ? Math.min(1, row / (rows - 1)) : 0;
      return pickErpTokenColor(t);
    };

    // One loop draws every cell; it runs only while something is lit.
    let frame = 0;
    const draw = (now: number) => {
      frame = 0;
      ctx.clearRect(0, 0, width, height);
      for (const [key, c] of cells) {
        let alpha: number;
        if (now < c.until) {
          alpha = easeOut(Math.min(1, (now - c.born) / FADE_IN));
        } else {
          const t = (now - c.until) / FADE_OUT;
          if (t >= 1) {
            cells.delete(key);
            continue;
          }
          alpha = 1 - easeIn(t);
        }
        ctx.globalAlpha = alpha * c.dim;
        ctx.fillStyle = c.colour;
        // Inset by the hairline, so the grid still shows between lit cells.
        ctx.fillRect(c.col * cell + 1, c.row * cell + 1, cell - 1, cell - 1);
      }
      ctx.globalAlpha = 1;
      if (cells.size > 0) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    /** Lights one cell, unless it is off the grid or already lit. */
    const light = (col: number, row: number, hold: number) => {
      if (width === 0 || height === 0) return;
      if (col < 0 || row < 0 || col >= cols || row >= rows) return;
      if (cells.size >= maxLit) return;
      const key = `${col},${row}`;
      const now = performance.now();
      const lit = cells.get(key);
      if (lit && now < lit.until) return;
      // A cell caught again while fading picks up from where it had got to,
      // instead of blinking out and back in.
      let born = now;
      if (lit) {
        const faded = 1 - easeIn(Math.min(1, (now - lit.until) / FADE_OUT));
        born = now - (1 - Math.sqrt(1 - faded)) * FADE_IN;
      }
      cells.set(key, {
        col,
        row,
        colour: lit?.colour ?? ink(row),
        dim: brightness(col, row),
        born,
        until: now + hold,
      });
      wake();
    };

    // The pointer paints. Cells further from it catch light less often, so
    // the edge of the trail breaks up instead of moving as a block.
    let pending = 0;
    let at: { x: number; y: number } | null = null;
    const paint = () => {
      pending = 0;
      if (!at || width === 0 || height === 0) return;
      const cx = Math.floor(at.x / cell);
      const cy = Math.floor(at.y / cell);
      const span = Math.ceil(reach);
      for (let dy = -span; dy <= span; dy++) {
        for (let dx = -span; dx <= span; dx++) {
          const away = Math.hypot(dx, dy);
          if (away > reach) continue;
          if (Math.random() > 1 - away / (reach + 0.6)) continue;
          light(cx + dx, cy + dy, 260 + Math.random() * 900);
        }
      }
    };
    // Listened for on the window, because the grid sits under the content
    // and never receives the pointer itself.
    const onMove = (event: PointerEvent) => {
      if (width === 0 || height === 0) return;
      const bounds = el.getBoundingClientRect();
      at = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      if (!pending) pending = requestAnimationFrame(paint);
    };

    // A few cells find their own way on, so the grid is alive on arrival and
    // on a screen with no pointer at all. Skipped when ambient is 0.
    let visible = true;
    let beat = 0;
    if (ambient > 0) {
      const drift = () => {
        beat = window.setTimeout(drift, 1400 + Math.random() * 1800);
        if (!visible || document.hidden || width === 0 || height === 0) return;
        for (let i = 0; i < ambient; i++) {
          light(
            Math.floor(Math.random() * cols),
            Math.floor(Math.random() * rows),
            900 + Math.random() * 1600,
          );
        }
      };
      beat = window.setTimeout(drift, 500);
    }

    const sight = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    sight.observe(el);
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    // Text added, removed or rewritten moves the lines to hold back from.
    let recheck = 0;
    const copy = new MutationObserver(() => {
      if (!recheck) {
        recheck = requestAnimationFrame(() => {
          recheck = 0;
          measureText();
        });
      }
    });
    copy.observe(el.parentElement ?? document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    measure();
    // Lines of text move once the web fonts arrive.
    document.fonts?.ready.then(measureText).catch(() => {});
    if (hoverEnabled) {
      window.addEventListener("pointermove", onMove, { passive: true });
    }

    return () => {
      sight.disconnect();
      resize.disconnect();
      copy.disconnect();
      cancelAnimationFrame(recheck);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      clearTimeout(beat);
      if (hoverEnabled) {
        window.removeEventListener("pointermove", onMove);
      }
    };
  }, [cell, reach, ambient, maxLit, avoid, hoverEnabled, canvasActive]);

  return (
    <div
      ref={box}
      aria-hidden
      data-slot="grid-pulse"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        // Light-mode hairlines tinted softly with ERP ink/forest.
        "[--grid-pulse-line:rgb(39_75_63/4%)]",
        className,
      )}
      style={
        {
          "--grid-pulse-cell": `${cell}px`,
          backgroundImage:
            "linear-gradient(to right, var(--grid-pulse-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-pulse-line) 1px, transparent 1px)",
          backgroundSize: "var(--grid-pulse-cell) var(--grid-pulse-cell)",
          ...style,
        } as React.CSSProperties
      }
      {...props}
    >
      {canvasActive ? <canvas ref={canvas} className="absolute inset-0 size-full" /> : null}
    </div>
  );
}
