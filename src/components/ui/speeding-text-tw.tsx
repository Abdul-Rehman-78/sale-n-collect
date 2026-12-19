"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { gsap } from "gsap";

export type SpeedingTextTwProps = {
  value?: number;
  from?: number;
  words?: string[];
  duration?: number;
  interval?: number;
  swapDuration?: number;
  travel?: number;
  decimals?: number;
  locale?: string;
  prefix?: string;
  suffix?: string;
  blurStrength?: number;
  maxBlur?: number;
  showSeparator?: boolean;
  fontSize?: number;
  fontWeight?: number;
  italic?: boolean;
  textColor?: string;
  backgroundColor?: string;
  align?: "left" | "center" | "right";
  startOnView?: boolean;
  loop?: boolean;
  loopDelay?: number;
  paused?: boolean;
  width?: string | number;
  height?: string | number;
  className?: string;
  style?: CSSProperties;
  /** Spin the first two digit slots from 00 up to this value (e.g. 34), then run the tail counter. */
  leadingPairSpin?: number;
  /** Ms for the 00→leadingPairSpin phase. */
  leadingPairDuration?: number;
};

function formatValue(
  n: number,
  locale: string,
  decimals: number,
  showSeparator: boolean,
): string {
  const rounded = Math.round(n);
  if (!showSeparator) {
    return rounded.toFixed(decimals);
  }
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
}

function countDigits(formatted: string): number {
  return formatted.replace(/\D/g, "").length;
}

function isDigitPlaceSettled(
  current: number,
  target: number,
  digitIndexFromLeft: number,
  totalDigits: number,
): boolean {
  const power = 10 ** (totalDigits - digitIndexFromLeft - 1);
  return Math.floor(current / power) === Math.floor(target / power);
}

function horizontalSpeedShadow(color: string, intensity: number): string {
  if (intensity <= 0.05) return "none";
  const a = Math.min(0.55, 0.12 + intensity * 0.04);
  const parts: string[] = [];
  for (let i = 1; i <= 5; i += 1) {
    const px = i * (1.2 + intensity * 0.35);
    parts.push(
      `${px}px 0 ${px * 0.45}px color-mix(in srgb, ${color} ${Math.round(a * 100)}%, transparent)`,
    );
  }
  return parts.join(", ");
}

/**
 * Speeding Text (React Bits Pro API). Replace with licensed CLI build:
 * REACTBITS_LICENSE_KEY in `.env.local`, then `npm run add:speeding-text`.
 */
export function SpeedingTextTw({
  value = 20000,
  from = 0,
  duration = 2200,
  decimals = 0,
  locale = "en-US",
  prefix = "",
  suffix = "",
  blurStrength = 1,
  maxBlur = 14,
  showSeparator = true,
  fontSize = 96,
  fontWeight = 700,
  italic = true,
  textColor = "#0a0a0a",
  backgroundColor = "transparent",
  align = "center",
  startOnView = true,
  loop = false,
  loopDelay = 900,
  paused = false,
  travel = 90,
  width = "100%",
  height = "100%",
  className,
  style,
  leadingPairSpin,
  leadingPairDuration = 800,
}: SpeedingTextTwProps) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const tweenRef = useRef<gsap.core.Timeline | gsap.core.Tween | null>(null);
  const [display, setDisplay] = useState(from);
  const [velocity, setVelocity] = useState(0);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<"idle" | "lead" | "tail">("idle");
  const [leadPair, setLeadPair] = useState(0);
  const [leadVelocity, setLeadVelocity] = useState(0);

  const travelPx = travel * (fontSize / 96);

  const digitStr = String(Math.round(value)).replace(/\D/g, "");
  const tailLockValue =
    leadingPairSpin != null && digitStr.length > 2
      ? Number(`${leadingPairSpin}${"0".repeat(digitStr.length - 2)}`)
      : null;

  const run = () => {
    if (paused) return;
    tweenRef.current?.kill();
    setRunning(true);
    setLeadPair(0);
    setLeadVelocity(0);
    setPhase("lead");
    setDisplay(tailLockValue ?? from);
    setVelocity(0);

    const finish = () => {
      setVelocity(0);
      setLeadVelocity(0);
      setDisplay(value);
      setLeadPair(leadingPairSpin ?? 0);
      setPhase("tail");
      setRunning(false);
      if (loop) {
        gsap.delayedCall(loopDelay / 1000, () => {
          setPhase("idle");
          setLeadPair(0);
          setDisplay(from);
          run();
        });
      }
    };

    if (
      leadingPairSpin != null &&
      tailLockValue != null &&
      tailLockValue < value
    ) {
      const leadState = { n: 0, prev: 0 };
      const tailState = { n: tailLockValue, prev: tailLockValue };
      const tl = gsap.timeline({ onComplete: finish });
      tl.to(leadState, {
        n: leadingPairSpin,
        duration: leadingPairDuration / 1000,
        ease: "power2.inOut",
        onUpdate: () => {
          const current = leadState.n;
          setLeadVelocity(Math.abs(current - leadState.prev));
          setLeadPair(Math.round(current));
          setPhase("lead");
          leadState.prev = current;
        },
      });
      tl.to(tailState, {
        n: value,
        duration: duration / 1000,
        ease: "power1.out",
        onUpdate: () => {
          const current = tailState.n;
          setVelocity(Math.abs(current - tailState.prev));
          setDisplay(current);
          setPhase("tail");
          tailState.prev = current;
        },
      });
      tweenRef.current = tl;
      return;
    }

    setPhase("tail");
    const state = { n: from, prev: from };
    tweenRef.current = gsap.to(state, {
      n: value,
      duration: duration / 1000,
      ease: "power2.out",
      onUpdate: () => {
        const current = state.n;
        setVelocity(Math.abs(current - state.prev));
        setDisplay(current);
        state.prev = current;
      },
      onComplete: finish,
    });
  };

  useEffect(() => {
    const el = rootRef.current;
    if (!el || paused) return;

    const startRun = () => run();

    if (!startOnView) {
      startRun();
      return () => tweenRef.current?.kill();
    }

    const observer = new IntersectionObserver(
      entries => {
        if (!entries[0]?.isIntersecting) return;
        observer.disconnect();
        startRun();
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      tweenRef.current?.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    startOnView,
    paused,
    value,
    from,
    duration,
    leadingPairDuration,
    leadingPairSpin,
    loop,
    loopDelay,
  ]);

  const textAlign =
    align === "left" ? "left" : align === "right" ? "right" : "center";

  const targetFormatted = formatValue(value, locale, decimals, showSeparator);
  const currentFormatted = formatValue(display, locale, decimals, showSeparator);
  const paddedCurrent = currentFormatted.padStart(targetFormatted.length, " ");
  const totalDigits = countDigits(targetFormatted);
  const animationDone = Math.round(display) >= value && !running;
  const leadOnly = leadingPairSpin != null && phase !== "tail";
  const leadPadded = String(leadPair).padStart(2, "0");

  const cells = targetFormatted.split("").map((targetCh, i) => {
    const digitIdxBefore = targetFormatted.slice(0, i).replace(/\D/g, "").length;

    let displayCh: string;
    if (leadOnly && targetCh !== "," && digitIdxBefore < 2) {
      displayCh = leadPadded[digitIdxBefore] ?? "0";
    } else {
      const raw = paddedCurrent[i];
      displayCh =
        raw === " " || raw === undefined ? (targetCh === "," ? "," : "0") : raw;
    }

    if (targetCh === ",") {
      const commaOpacity = leadOnly
        ? 0
        : showSeparator
          ? Math.min(1, Math.max(0, (display - 900) / 200))
          : 0;
      return (
        <span
          key={`sep-${i}`}
          aria-hidden
          style={{
            display: "inline-block",
            opacity: animationDone ? 1 : commaOpacity,
          }}
        >
          ,
        </span>
      );
    }

    const digitIdx = digitIdxBefore;

    if (leadOnly && digitIdx >= 2) {
      return (
        <span
          key={`d-${i}`}
          aria-hidden
          style={{ display: "inline-block", minWidth: "0.55em", opacity: 0 }}
        >
          {displayCh}
        </span>
      );
    }

    const settled = isDigitPlaceSettled(display, value, digitIdx, totalDigits);
    const isLeadDigit = digitIdx < 2 && leadingPairSpin != null;

    let blurPx = 0;
    if (phase === "lead" && isLeadDigit) {
      const atTarget = leadPair >= leadingPairSpin;
      blurPx = atTarget
        ? 0
        : Math.min(maxBlur, leadVelocity * blurStrength * 0.45 + 5);
    } else if (phase === "tail" && isLeadDigit) {
      blurPx = 0;
    } else {
      const speedFactor = velocity * blurStrength * 0.28;
      blurPx =
        settled && animationDone
          ? 0
          : Math.min(maxBlur, speedFactor + (settled ? 0 : 5));
    }

    const motion = blurPx <= 0.25 ? 0 : Math.min(1, blurPx / maxBlur);
    const scaleX = 1 + motion * 0.35;
    const translateX = motion * travelPx * 0.12;

    return (
      <span
        key={`d-${i}`}
        style={{
          display: "inline-block",
          minWidth: "0.55em",
          textAlign: "center",
          fontStyle: italic ? "italic" : "normal",
          filter: blurPx > 0.25 ? `blur(${blurPx * 0.7}px)` : undefined,
          transform:
            blurPx > 0.25
              ? `translateX(${translateX}px) scaleX(${scaleX})`
              : undefined,
          textShadow: blurPx > 0.25 ? horizontalSpeedShadow(textColor, blurPx) : undefined,
          opacity: blurPx > 0.25 ? 0.94 : 1,
          willChange: blurPx > 0.25 ? "transform, filter" : "auto",
        }}
      >
        {displayCh}
      </span>
    );
  });

  return (
    <span
      ref={rootRef}
      className={className}
      style={{
        display: "inline-block",
        width,
        height,
        textAlign,
        fontSize,
        fontWeight,
        color: textColor,
        backgroundColor,
        verticalAlign: "baseline",
        lineHeight: 1.1,
        ...style,
      }}
      aria-live="polite"
    >
      {prefix ? (
        <span style={{ fontStyle: "normal", marginRight: "0.12em" }}>{prefix}</span>
      ) : null}
      <span
        className="inline-flex items-baseline"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {cells}
      </span>
      {suffix ? <span style={{ marginLeft: "0.12em" }}>{suffix}</span> : null}
      <span className="sr-only">
        {prefix}
        {targetFormatted}
        {suffix}
      </span>
    </span>
  );
}
