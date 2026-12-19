import type { ReactNode } from "react";

import type { KeyHealth, Tone } from "@/components/superadmin/llm/llm-health";
import { cn } from "@/lib/utils";

export const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  warn: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  bad: "bg-destructive/10 text-destructive",
  mute: "bg-[var(--color-field)] text-muted-foreground",
  run: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
};

export const CARD =
  "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

export function StatusChip({
  tone,
  children,
  dot = true,
  className,
}: {
  tone: Tone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold",
        TONE_CLASS[tone],
        className,
      )}
    >
      {dot ? (
        <span
          aria-hidden
          className={cn("size-1.5 rounded-full bg-current", tone === "run" && "animate-pulse")}
        />
      ) : null}
      {children}
    </span>
  );
}

/** Numbered key pill. The glyph keeps health readable without colour. */
export function KeyPill({ index, health }: { index: number; health: KeyHealth }) {
  return (
    <span
      title={`Key ${index + 1}: ${health.label}`}
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center gap-0.5 rounded-lg px-1.5 text-xs font-bold",
        TONE_CLASS[health.tone],
      )}
    >
      <span aria-hidden>{health.mark}</span>
      {index + 1}
      <span className="sr-only"> {health.label}</span>
    </span>
  );
}

export function SectionTitle({
  title,
  hint,
  right,
}: {
  title: string;
  hint?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
      </div>
      {right}
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>
  );
}
