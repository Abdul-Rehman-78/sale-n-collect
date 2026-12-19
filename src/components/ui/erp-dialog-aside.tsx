"use client";

import type { ReactNode } from "react";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { cn } from "@/lib/utils";

/**
 * Building blocks for the forest panel of `ErpFormDialog` (the "Record payment" look): identity with the
 * WhatsApp-inbox DiceBear avatar, a translucent stat card, lime chips, a progress bar and dark-surface fields.
 */

/** Text field on the forest panel. */
export const ERP_ASIDE_FIELD =
  "h-12 w-full rounded-[14px] border border-white/25 bg-white/10 px-3.5 text-[15px] font-medium text-white shadow-none outline-none placeholder:text-white/50 focus-visible:border-[var(--color-lime)] focus-visible:bg-white/15 focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-lime)_28%,transparent)]";
export const ERP_ASIDE_LABEL = "mb-2 block text-[13px] font-semibold text-white";
const FOCUS_ON_FOREST =
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-forest)]";

/** ALL-CAPS names read as shouting, so title-case them. */
export function tidyName(name: string) {
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

export function formatAmount(n: number) {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(n);
}

/** Avatar + name + one muted line, as at the top of the Record payment panel. */
export function ErpAsideIdentity({
  name,
  phone,
  sub,
  avatar,
  stacked = false,
}: {
  name: string;
  phone?: string | null;
  sub?: ReactNode;
  /** Replaces the DiceBear avatar (a count bubble, an icon, an avatar stack). */
  avatar?: ReactNode;
  /**
   * Puts the avatar above the text, with the text at full panel width. Use it with wide avatars such as
   * `ErpAvatarStack`, which otherwise squeeze the name into a narrow column and break words mid-word.
   */
  stacked?: boolean;
}) {
  const text = (
    <div className="min-w-0 flex-1">
      <p className="break-words text-base font-semibold leading-tight">{name ? tidyName(name) : "—"}</p>
      {sub ? <p className="mt-0.5 break-words text-[13px] tabular-nums text-white/80">{sub}</p> : null}
    </div>
  );
  const figure = avatar ?? <PartyAvatar name={name || "New"} phone={phone} className="size-11" />;
  if (stacked) {
    return (
      <div className="flex min-w-0 flex-col gap-3.5">
        {figure}
        {text}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3">
      {figure}
      {text}
    </div>
  );
}

/** Round lime bubble with a count or icon, for multi-item panels. */
export function ErpAsideBubble({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[15px] font-bold text-[#1d2b24]">
      {children}
    </div>
  );
}

/** Overlapping DiceBear avatars, with a +N tail. */
export function ErpAvatarStack({ people, max = 4 }: { people: { name: string; phone?: string | null }[]; max?: number }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className="flex items-center">
      {shown.map((person, index) => (
        <PartyAvatar
          key={`${person.name}-${index}`}
          name={person.name}
          phone={person.phone}
          className="-ms-2 size-9 border-2 border-[var(--color-forest)] first:ms-0"
        />
      ))}
      {extra > 0 ? (
        <span className="-ms-2 grid size-9 place-items-center rounded-full border-2 border-[var(--color-forest)] bg-white/20 text-xs font-bold tabular-nums">+{extra}</span>
      ) : null}
    </div>
  );
}

/** Translucent label / value card ("Outstanding  PKR 25,000"). */
export function ErpAsideStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3.5">
      <span className="text-[13.5px] text-white/85">{label}</span>
      <span className="min-w-0 truncate text-base font-semibold tabular-nums" dir="ltr">{value}</span>
    </div>
  );
}

/** Small label / value line under a divider. */
export function ErpAsideRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-white/80">{label}</span>
      <span className="min-w-0 truncate text-[15px] font-semibold tabular-nums" dir="ltr">{value}</span>
    </div>
  );
}

export function ErpAsideSection({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      {title ? <p className="mb-2.5 text-[13px] font-semibold">{title}</p> : null}
      {children}
    </div>
  );
}

/** Pill chip on the forest panel (Full balance / Half). */
export function ErpAsideChip({ active, onClick, children, disabled }: { active?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-full border px-4 text-[13px] font-semibold transition-colors disabled:opacity-50 md:min-h-10",
        FOCUS_ON_FOREST,
        active ? "border-[var(--color-lime)] bg-[var(--color-lime)] text-[#1d2b24]" : "border-white/40 bg-transparent text-[var(--color-on-forest)] hover:bg-white/10",
      )}
    >
      {children}
    </button>
  );
}

export function ErpAsideProgress({ value, label }: { value: number; label: string }) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="h-2.5 overflow-hidden rounded-full bg-white/15">
      <div className="h-full rounded-full bg-[var(--color-lime-strong)] transition-[width] duration-200" style={{ width: `${pct}%` }} />
    </div>
  );
}

const TONE_DOT = { idle: "bg-white/60", ok: "bg-[var(--color-lime-strong)]", part: "bg-[#ffd479]", bad: "bg-[#ffb4a8]" } as const;

/** Dot + status sentence. */
export function ErpAsideStatus({ tone = "idle", children }: { tone?: keyof typeof TONE_DOT; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", TONE_DOT[tone])} />
      <p role="status" className="text-[13.5px] leading-snug">{children}</p>
    </div>
  );
}

/** Bottom block of the panel: progress, status, then a divider and a final row. Sits at the bottom on desktop. */
export function ErpAsideFooter({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 md:mt-auto">{children}</div>;
}

export function ErpAsideDivider({ children }: { children: ReactNode }) {
  return <div className="border-t border-white/20 pt-3">{children}</div>;
}

/** Switch tuned for the dark panel. */
export function ErpAsideSwitch({ checked, onChange, label, disabled }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "flex h-[30px] w-[52px] shrink-0 items-center rounded-full p-[3px] transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        FOCUS_ON_FOREST,
        checked ? "justify-end bg-[var(--color-lime)]" : "justify-start bg-white/25",
      )}
    >
      <span className={cn("block size-6 rounded-full", checked ? "bg-[var(--color-forest)]" : "bg-white")} />
    </button>
  );
}

/** Segmented choice on the dark panel (Company / Organization / Family). */
export function ErpAsideSegments<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-[14px] bg-white/10 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(max-content, 1fr))` }}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={option.disabled}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-1.5 text-[13px] font-semibold transition-colors",
              FOCUS_ON_FOREST,
              active ? "bg-[var(--color-lime)] text-[#1d2b24]" : "text-white/85 hover:bg-white/10",
              option.disabled && "cursor-not-allowed opacity-45 hover:bg-transparent",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
