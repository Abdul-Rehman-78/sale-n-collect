"use client";

/**
 * AI analyst streaming reply (React Bits Pro Bento 35 pattern).
 * Official block: set REACTBITS_LICENSE_KEY in `.env.local`, then `npm run add:bento-35`.
 */

import { Bento35PhoneChart } from "@/components/blocks/bento-35-phone-chart";
import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type Bento35Metric = {
  label: string;
  value: string;
};

/** Mini chart data for the phone preview (x = time buckets, y = numeric values). */
export type Bento35ChartSeries = {
  xLabels: string[];
  values: number[];
  yMin?: number;
  yMax?: number;
  yTickCount?: 3 | 4;
};

export type Bento35Line = {
  title: string;
  meta: string;
};

export type Bento35Turn = {
  id: string;
  prompt: string;
  reply: string;
  metrics?: Bento35Metric[];
  lines?: Bento35Line[];
  chart?: Bento35ChartSeries;
};

export type Bento35Props = {
  title: string;
  turns: Bento35Turn[];
  ariaLabel: string;
  className?: string;
  /** Fills lower phone viewport with a minimal line chart synced to metrics. */
  phoneChart?: boolean;
  phoneChartAriaLabel?: string;
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function Bento35({
  title,
  turns,
  ariaLabel,
  className,
  phoneChart = false,
  phoneChartAriaLabel,
}: Bento35Props) {
  const [turnIndex, setTurnIndex] = useState(0);
  const [visibleChars, setVisibleChars] = useState(0);
  const [phase, setPhase] = useState<"prompt" | "stream" | "hold">("prompt");
  const timersRef = useRef<number[]>([]);

  const turn = turns[turnIndex] ?? turns[0];
  const reply = turn?.reply ?? "";
  const streamed = reply.slice(0, visibleChars);
  const showTyping = phase === "prompt" && visibleChars === 0;
  const showCaret = phase === "stream";
  const metricsVisible = phase === "hold" && visibleChars >= reply.length;
  /** Phone chart mounts after the prompt beat, then draws while the reply streams. */
  const chartRevealed = phoneChart && (phase === "stream" || phase === "hold");
  const metrics = turn?.metrics ?? [];
  const lines = turn?.lines ?? [];

  useEffect(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (!turn || turns.length === 0) return;

    const reduced = prefersReducedMotion();
    setVisibleChars(0);
    setPhase("prompt");

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    if (reduced) {
      setPhase("hold");
      setVisibleChars(reply.length);
      return;
    }

    schedule(() => {
      setPhase("stream");
      let i = 0;
      const tick = () => {
        i += 1;
        setVisibleChars(i);
        if (i < reply.length) {
          const id = window.setTimeout(tick, 14 + (i % 3) * 2);
          timersRef.current.push(id);
        } else {
          schedule(() => setPhase("hold"), 280);
        }
      };
      tick();
    }, 500);

    schedule(() => {
      setTurnIndex((prev) => (prev + 1) % turns.length);
    }, 500 + reply.length * 16 + 2400);

    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [turnIndex, turn?.id, reply, turns.length]);

  if (!turn) return null;

  return (
    <article
      className={cn(
        "bento-35 marketing-card flex h-full min-h-0 flex-col overflow-hidden bg-[var(--m-white)]",
        className,
      )}
      aria-label={ariaLabel}
    >
      <header className="bento-35-header">
        <span className="bento-35-header-icon" aria-hidden>
          <Sparkles className="size-3.5" strokeWidth={1.75} />
        </span>
        <span className="bento-35-header-title">{title}</span>
        <span className="bento-35-live" aria-hidden>
          <span className="bento-35-live-dot" />
          Live
        </span>
      </header>

      <div className={cn("bento-35-thread", phoneChart && "bento-35-thread--phone")}>
        <div className="bento-35-thread-chat">
          <p className="bento-35-prompt">{turn.prompt}</p>

          <div className="bento-35-reply-shell">
            {showTyping ? (
              <div className="bento-35-typing" aria-hidden>
                <span />
                <span />
                <span />
              </div>
            ) : (
              <p className="bento-35-reply">
                {streamed}
                {showCaret ? <span className="bento-35-caret" aria-hidden /> : null}
              </p>
            )}
            {lines.length > 0 ? (
              <ul className="bento-35-lines" aria-hidden={!metricsVisible}>
                {metricsVisible
                  ? lines.map((line) => (
                      <li key={`${line.title}-${line.meta}`} className="bento-35-line">
                        <span className="bento-35-line-title">{line.title}</span>
                        <span className="bento-35-line-meta">{line.meta}</span>
                      </li>
                    ))
                  : lines.map((line, index) => (
                      <li
                        key={`skeleton-${line.title}-${index}`}
                        className="bento-35-line bento-35-line--skeleton"
                      />
                    ))}
              </ul>
            ) : null}
          </div>

          {metrics.length > 0 ? (
            <ul
              className={cn(
                "bento-35-metrics",
                metricsVisible ? "bento-35-metrics--visible" : "bento-35-metrics--hidden",
              )}
              aria-hidden={!metricsVisible}
            >
              {metrics.map((metric) => (
                <li key={`${metric.label}-${metric.value}`} className="bento-35-metric">
                  <span className="bento-35-metric-value">{metric.value}</span>
                  <span className="bento-35-metric-label">{metric.label}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {phoneChart ? (
          <div
            className={cn(
              "bento-35-phone-chart-slot",
              chartRevealed ? "bento-35-phone-chart-slot--open" : "bento-35-phone-chart-slot--closed",
            )}
            aria-hidden={!chartRevealed}
          >
            {chartRevealed ? (
              <Bento35PhoneChart
                chartKey={`${turn.id}-${turnIndex}`}
                series={turn.chart}
                metrics={metrics}
                active
                ariaLabel={phoneChartAriaLabel}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
