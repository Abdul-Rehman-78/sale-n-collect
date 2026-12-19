"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

export type BendingMarqueeTwProps = {
  items?: string[];
  separator?: string;
  panelWidth?: number;
  panelHeight?: number;
  bend?: number;
  depth?: number;
  perspective?: number;
  speed?: number;
  direction?: "left" | "right";
  rows?: number;
  rowGap?: number;
  itemGap?: number;
  bandPadding?: number;
  fontSize?: number;
  fontWeight?: number;
  letterSpacing?: number;
  color?: string;
  bandColor?: string;
  markSway?: number;
  pauseOnHover?: boolean;
  pauseDamping?: number;
  fit?: boolean;
  maxScale?: number;
  /** Stretch the triptych to the full width of the root (e.g. viewport bleed). */
  fullWidth?: boolean;
  className?: string;
  style?: CSSProperties;
};

type BandProps = {
  children: ReactNode;
  direction: "left" | "right";
  speed: number;
  paused: boolean;
  bandColor: string;
  bandPadding: number;
  fontSize: number;
  fontWeight: number;
  letterSpacing: number;
  color: string;
  itemGap: number;
  markSway: number;
  separator: string;
};

function MarqueeBand({
  children,
  direction,
  speed,
  paused,
  bandColor,
  bandPadding,
  fontSize,
  fontWeight,
  letterSpacing,
  color,
  itemGap,
  markSway,
  separator,
}: BandProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [repeatWidth, setRepeatWidth] = useState(0);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const first = el.querySelector<HTMLElement>("[data-marquee-chunk]");
      if (first) setRepeatWidth(first.offsetWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  const duration = speed;
  const animName = direction === "left" ? "bending-marquee-scroll-left" : "bending-marquee-scroll-right";

  return (
    <div
      className="bending-marquee-band"
      style={{
        backgroundColor: bandColor,
        paddingBlock: bandPadding,
      }}
    >
      <div
        className="bending-marquee-band-track"
        style={{
          animationName: repeatWidth > 0 ? animName : undefined,
          animationDuration: `${duration}s`,
          animationTimingFunction: "linear",
          animationIterationCount: "infinite",
          animationPlayState: paused ? "paused" : "running",
          ["--marquee-shift" as string]: `${repeatWidth}px`,
        }}
      >
        <div
          ref={trackRef}
          className="bending-marquee-band-inner"
          style={{
            gap: itemGap,
            fontSize,
            fontWeight,
            letterSpacing: `${letterSpacing}px`,
            color,
          }}
        >
          <div data-marquee-chunk className="bending-marquee-chunk">
            {children}
          </div>
          <div className="bending-marquee-chunk" aria-hidden>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function BendingMarqueeTw({
  items = [
    "designed in the open",
    "shipped every week",
    "built for the web",
  ],
  separator = "✳",
  panelWidth = 420,
  panelHeight = 520,
  bend = 50,
  depth = -200,
  perspective: perspectivePx = 800,
  speed = 16,
  direction = "left",
  rows = 1,
  rowGap = 22,
  itemGap = 26,
  bandPadding = 18,
  fontSize = 34,
  fontWeight = 600,
  letterSpacing = 1,
  color = "#fafafa",
  bandColor = "#111111",
  markSway = 14,
  pauseOnHover = true,
  fit = true,
  maxScale = 1,
  fullWidth = false,
  className,
  style,
}: BendingMarqueeTwProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [hovered, setHovered] = useState(false);
  const paused = pauseOnHover && hovered;

  const phraseRow = useMemo(
    () =>
      items.map((item, i) => (
        <span key={`${item}-${i}`} className="bending-marquee-phrase whitespace-nowrap">
          {item}
          {i < items.length - 1 ? (
            <span className="bending-marquee-sep mx-[0.35em] opacity-90">{separator}</span>
          ) : null}
        </span>
      )),
    [items, separator],
  );

  useEffect(() => {
    if (!fit || !rootRef.current) return;
    const el = rootRef.current;
    const update = () => {
      const available = el.clientHeight;
      if (available <= 0) return;
      const next = Math.min(maxScale, available / panelHeight);
      setScale(next);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, maxScale, panelHeight]);

  const onEnter = useCallback(() => setHovered(true), []);
  const onLeave = useCallback(() => setHovered(false), []);

  const renderPanel = (panelKey: "left" | "center" | "right") =>
    Array.from({ length: Math.max(1, rows) }, (_, rowIndex) => {
      const rowDirection =
        rowIndex % 2 === 0 ? direction : direction === "left" ? "right" : "left";
      return (
        <MarqueeBand
          key={`${panelKey}-${rowIndex}`}
          direction={rowDirection}
          speed={speed}
          paused={paused}
          bandColor={bandColor}
          bandPadding={bandPadding}
          fontSize={fontSize}
          fontWeight={fontWeight}
          letterSpacing={letterSpacing}
          color={color}
          itemGap={itemGap}
          markSway={markSway}
          separator={separator}
        >
          {phraseRow}
          <span className="bending-marquee-sep mx-[0.35em] opacity-90">{separator}</span>
          {phraseRow}
        </MarqueeBand>
      );
    });

  return (
    <div
      ref={rootRef}
      className={cn("bending-marquee-root", fullWidth && "bending-marquee-root--full-width", className)}
      style={{
        ...style,
        height: fullWidth ? panelHeight : fit ? panelHeight * scale : panelHeight,
        ["--bending-perspective" as string]: `${perspectivePx}px`,
        ["--bending-bend" as string]: `${bend}deg`,
      }}
      onMouseEnter={pauseOnHover ? onEnter : undefined}
      onMouseLeave={pauseOnHover ? onLeave : undefined}
    >
      <div
        className="bending-marquee-scene"
        style={{
          transform: fullWidth ? undefined : `scale(${scale})`,
          height: panelHeight,
        }}
      >
        <div
          className="bending-marquee-triptych"
          style={{
            transform: fullWidth ? undefined : `translateZ(${depth}px)`,
            gap: 0,
          }}
        >
          <div
            className="bending-marquee-panel bending-marquee-panel--left bending-marquee-panel--wing"
            style={{
              height: panelHeight,
              transform: fullWidth ? `rotateY(var(--bending-bend))` : `rotateY(${bend}deg)`,
            }}
          >
            <div className="bending-marquee-panel-inner" style={{ gap: rowGap }}>
              {renderPanel("left")}
            </div>
          </div>
          <div
            className="bending-marquee-panel bending-marquee-panel--center"
            style={{
              width: fullWidth ? undefined : panelWidth,
              height: panelHeight,
            }}
          >
            <div className="bending-marquee-panel-inner" style={{ gap: rowGap }}>
              {renderPanel("center")}
            </div>
          </div>
          <div
            className="bending-marquee-panel bending-marquee-panel--right bending-marquee-panel--wing"
            style={{
              height: panelHeight,
              transform: fullWidth ? `rotateY(calc(-1 * var(--bending-bend)))` : `rotateY(${-bend}deg)`,
            }}
          >
            <div className="bending-marquee-panel-inner" style={{ gap: rowGap }}>
              {renderPanel("right")}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
