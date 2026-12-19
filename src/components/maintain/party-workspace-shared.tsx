"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PartyTab = "directory" | "quickadd";
export type PartyFilter = "all" | "registered" | "unregistered" | "fix";
export type PartyCollectionsSummary = {
  openCount: number;
  openOutstanding: number;
  totalCount: number;
  collectedTotal: number;
};

/** Soft avatar tones (light and dark) cycled by record, so a long list is easy to scan. */
const AVATAR_TONES = [
  "bg-[#e4defb] text-[#3d2a9c] dark:bg-[#3a3170] dark:text-[#e4defb]",
  "bg-[#dff0e3] text-[#14603f] dark:bg-[#1f3d30] dark:text-[#cdebd6]",
  "bg-[#fbeccb] text-[#6e4300] dark:bg-[#4a3a17] dark:text-[#f6e2b4]",
  "bg-[#dbe9f9] text-[#1d4f8f] dark:bg-[#1f3550] dark:text-[#cfe2f7]",
  "bg-[#fbe0e6] text-[#8f2547] dark:bg-[#4a2030] dark:text-[#f6d0da]",
] as const;

export function partyInitials(name: string) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
  return letters || "?";
}

function toneFor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

export function PartyAvatar({
  name,
  seed,
  className,
}: {
  name: string;
  seed: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-[14px] text-sm font-bold",
        toneFor(seed || name),
        className,
      )}
    >
      {partyInitials(name)}
    </span>
  );
}

export function RegistrationPill({ type, className }: { type: string; className?: string }) {
  const registered = type !== "Unregistered";
  return (
    <span
      className={cn(
        "inline-flex h-[26px] w-fit items-center rounded-full px-2.5 text-xs font-semibold whitespace-nowrap",
        registered
          ? "bg-[#e0f0e6] text-[#115c3a] dark:bg-[#1f3d30] dark:text-[#cdebd6]"
          : "bg-[#fdf0d2] text-[#724600] dark:bg-[#4a3a17] dark:text-[#f6e2b4]",
        className,
      )}
    >
      {registered ? "Registered" : "Unregistered"}
    </span>
  );
}

/** Two-option toggle used for Registered / Unregistered. */
export function PartySegmented({
  value,
  onChange,
  options,
  ariaLabel,
  disabled,
  className,
  buttonClassName,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
}) {
  return (
    <span
      role="group"
      aria-label={ariaLabel}
      className={cn("inline-flex gap-0.5 rounded-full border bg-muted/60 p-[3px]", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          disabled={disabled}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-9 min-w-11 cursor-pointer rounded-full px-3 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
            value === option.value
              ? "bg-[var(--color-forest)] text-white"
              : "text-muted-foreground hover:text-foreground",
            buttonClassName,
          )}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

/** Directory | Quick add switch shown at the top of the main card. */
export function PartyTabs({
  tab,
  onTab,
  directoryCount,
  quickAddCount,
  showQuickAdd = true,
}: {
  tab: PartyTab;
  onTab: (tab: PartyTab) => void;
  directoryCount: number;
  quickAddCount: number;
  showQuickAdd?: boolean;
}) {
  const items: { id: PartyTab; label: string; count: number }[] = [
    { id: "directory", label: "Directory", count: directoryCount },
    ...(showQuickAdd ? [{ id: "quickadd" as const, label: "Quick add", count: quickAddCount }] : []),
  ];
  return (
    <div role="group" aria-label="View" className="inline-flex gap-1 rounded-2xl bg-muted/70 p-1">
      {items.map((item) => {
        const on = tab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={on}
            onClick={() => onTab(item.id)}
            className={cn(
              "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors",
              on ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
            <span
              className={cn(
                "inline-flex h-[22px] min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums",
                on ? "bg-[var(--color-violet-soft)] text-[#3d2a9c]" : "bg-border/70",
              )}
            >
              {item.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function FilterChip({
  label,
  count,
  on,
  onClick,
}: {
  label: string;
  count: number;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors",
        on
          ? "border-foreground bg-foreground text-background"
          : "bg-card hover:bg-muted/60",
      )}
    >
      {label}
      <span className="text-xs tabular-nums opacity-75">{count}</span>
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-[7px] border border-b-2 bg-muted/50 px-1.5 text-xs font-semibold">
      {children}
    </kbd>
  );
}
