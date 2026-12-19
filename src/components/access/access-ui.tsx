"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Check, Search, X } from "lucide-react";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { AvatarChoice } from "@/lib/avatar-choice";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import { accessActionLabel } from "@/lib/permissions/user-access";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import {
  PRESETS,
  TIERS,
  tierOfEntry,
  type AccessMap,
  type ModuleModel,
  type PresetId,
  type Row,
  type Tier,
} from "./access-model";

/** Presentational pieces of the Access control UI, shared by the company page and the superadmin tab. */

export type AccessMember = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "staff";
  department?: string;
  roleTags?: string[];
  avatarStyle: AvatarStyleId;
  avatar: AvatarChoice | null;
};

export function MemberAvatar({ member, size, className }: { member: AccessMember; size: number; className?: string }) {
  return (
    <DicebearAvatar
      userId={member.id}
      avatarStyle={member.avatarStyle}
      size={size}
      alt=""
      fallbackInitial={member.name || member.email}
      choice={member.avatar}
      className={className}
    />
  );
}

export function Switch({ on, label, disabled, onClick }: { on: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-[26px] w-11 shrink-0 items-center rounded-full p-[3px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)] disabled:opacity-60",
        on ? "bg-[var(--color-forest)]" : "bg-[#8F8C80]",
      )}
    >
      <span className={cn("size-5 rounded-full bg-white transition-transform duration-200", on ? "translate-x-[18px]" : "translate-x-0")} />
    </button>
  );
}

export function Tick({
  tier,
  on,
  viewOn,
  locked,
  interactive = true,
}: {
  tier: Tier;
  on: boolean;
  viewOn: boolean;
  locked?: boolean;
  interactive?: boolean;
}) {
  if (on) {
    return (
      <span className={cn("flex size-7 items-center justify-center rounded-full transition-transform", interactive && "group-hover:scale-110", tier === 2 ? "bg-[#B4530B]" : "bg-[var(--color-forest)]")}>
        <Check className="size-3.5 text-white" strokeWidth={3} aria-hidden />
      </span>
    );
  }
  return (
    <span
      className={cn(
        "block size-7 rounded-full border-2 transition-transform",
        interactive && "group-hover:scale-110",
        viewOn && !locked ? "border-[#8F8C80]" : "border-dashed border-[#CFCCC2] dark:border-[#4a4a4a]",
      )}
    />
  );
}

/* ----------------------------------------------------------------------------------------- */

export function SearchBox({
  query,
  onChange,
  className,
  inputClassName,
  autoFocusDesktop = false,
}: {
  query: string;
  onChange: (value: string) => void;
  className?: string;
  inputClassName?: string;
  autoFocusDesktop?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!autoFocusDesktop || !window.matchMedia("(min-width: 768px)").matches) return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [autoFocusDesktop]);
  return (
    <label className={cn("relative block", className)}>
      <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        ref={inputRef}
        type="text"
        aria-label="Search features"
        placeholder="Search features..."
        value={query}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "w-full rounded-full border border-[var(--color-border-subtle)] bg-card pl-11 pr-11 text-[15px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)]",
          inputClassName ?? "h-11",
        )}
      />
      {query ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={(event) => {
            event.preventDefault();
            onChange("");
          }}
          className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </label>
  );
}

type SaveProps = {
  label: string;
  saving: boolean;
  onDiscard: () => void;
  onReview?: () => void;
  onSave: () => void;
};

export function DirtyPill({ label, saving, onDiscard, onReview, onSave }: SaveProps) {
  return (
    <div role="status" className="flex shrink-0 items-center gap-1 rounded-full bg-[#17201B] py-1 pl-4 pr-1 text-white dark:bg-[#2b2b2b]">
      <span aria-hidden className="mr-2 size-2 rounded-full bg-[#F2B24C]" />
      <span className="whitespace-nowrap pr-2 text-[13.5px] font-semibold">{label}</span>
      <button type="button" disabled={saving} onClick={onDiscard} className="h-9 rounded-full px-3 text-[13px] font-semibold text-[#E8E6DF] hover:bg-white/10 disabled:opacity-60">
        Discard
      </button>
      {onReview ? (
        <button type="button" onClick={onReview} className="h-9 rounded-full border border-[#4B574F] px-3.5 text-[13px] font-semibold hover:bg-white/10">
          Review
        </button>
      ) : null}
      <button type="button" disabled={saving} onClick={onSave} className="h-9 rounded-full bg-[#D9F0A0] px-4 text-[13px] font-bold text-[#17201B] hover:brightness-95 disabled:opacity-60">
        {saving ? "Saving…" : "Save"}
      </button>
    </div>
  );
}

export function MobileSaveBar({ label, saving, onDiscard, onReview, onSave }: SaveProps) {
  return (
    <div className="pointer-events-none sticky bottom-5 z-20 flex justify-center pb-1 max-md:pr-14 md:hidden">
      <div role="status" className="pointer-events-auto flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-3xl bg-[#17201B] py-2.5 pl-5 pr-2.5 text-white shadow-[0_20px_44px_rgba(23,32,27,0.3)] dark:bg-[#2b2b2b]">
        <span aria-hidden className="size-[9px] rounded-full bg-[#F2B24C]" />
        <span className="pr-1.5 text-[14.5px] font-semibold">{label}</span>
        <button type="button" disabled={saving} onClick={onDiscard} className="h-11 rounded-full px-4 text-sm font-semibold text-[#E8E6DF] hover:bg-white/10 disabled:opacity-60">
          Discard
        </button>
        {onReview ? (
          <button type="button" onClick={onReview} className="h-11 rounded-full border border-[#4B574F] px-[18px] text-sm font-semibold hover:bg-white/10">
            Review
          </button>
        ) : null}
        <button type="button" disabled={saving} onClick={onSave} className="h-11 rounded-full bg-[#D9F0A0] px-[22px] text-sm font-bold text-[#17201B] hover:brightness-95 disabled:opacity-60">
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}

export function SavedToast() {
  const { t } = useI18n();
  return (
    <div role="status" className="flex w-fit shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[#E4F2C3] px-4 py-2.5 text-sm font-semibold text-[#244A1B]">
      <Check className="size-4" strokeWidth={3} aria-hidden /> {t("docWorkspace.saveAllSaved")}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------- */

export function AccessLegend({ offTitle = "Feature is off", offHint = "Click to switch it on with this action" }: { offTitle?: string; offHint?: string }) {
  return (
    <section aria-label="How to read" className="rounded-3xl bg-card px-6 py-5">
      <h2 className="mb-3.5 text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">How to read</h2>
      <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-1">
        <li className="flex items-center gap-3">
          <span aria-hidden className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-[var(--color-forest)]"><Check className="size-3.5 text-white" strokeWidth={3} /></span>
          <span className="text-sm font-medium">Allowed</span>
        </li>
        <li className="flex items-center gap-3">
          <span aria-hidden className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-[#B4530B]"><Check className="size-3.5 text-white" strokeWidth={3} /></span>
          <span className="flex flex-col"><span className="text-sm font-medium">Allowed, sensitive</span><span className="text-[12.5px] text-muted-foreground">Cancels, deletes or talks to FBR</span></span>
        </li>
        <li className="flex items-center gap-3">
          <span aria-hidden className="size-[26px] shrink-0 rounded-full border-2 border-[#8F8C80]" />
          <span className="text-sm font-medium">Not allowed</span>
        </li>
        <li className="flex items-center gap-3">
          <span aria-hidden className="size-[26px] shrink-0 rounded-full border-2 border-dashed border-[#CFCCC2] dark:border-[#4a4a4a]" />
          <span className="flex flex-col"><span className="text-sm font-medium">{offTitle}</span><span className="text-[12.5px] text-muted-foreground">{offHint}</span></span>
        </li>
      </ul>
      <p className="mt-4 hidden border-t border-[var(--color-border-subtle)] pt-3.5 text-[13px] leading-relaxed text-muted-foreground md:block">
        Tip: click a column title to toggle that action for every row at once.
      </p>
    </section>
  );
}

type Tone = "neutral" | "warm" | "violet";

const STAT_TONE: Record<Tone, { card: string; label: string; unit: string; track: string; fill: string }> = {
  neutral: { card: "bg-muted/60", label: "text-muted-foreground", unit: "text-muted-foreground", track: "bg-black/10 dark:bg-white/10", fill: "bg-[var(--color-forest)]" },
  warm: { card: "bg-[#FBF1E3] text-[#6B3A07]", label: "", unit: "", track: "bg-[#F0DDC2]", fill: "bg-[#B4530B]" },
  violet: { card: "bg-muted/60", label: "text-muted-foreground", unit: "text-muted-foreground", track: "bg-black/10 dark:bg-white/10", fill: "bg-[#6D5BD0]" },
};

export function StatCard({ label, value, total, tone = "neutral", ready = true }: { label: string; value: number; total: number; tone?: Tone; ready?: boolean }) {
  const t = STAT_TONE[tone];
  return (
    <div className={cn("flex min-w-[140px] flex-1 flex-col gap-2 rounded-[18px] px-4 py-3.5 lg:w-[170px] lg:flex-none", t.card)}>
      <span className={cn("text-[12.5px]", t.label)}>{label}</span>
      <span className="text-2xl font-bold tracking-tight tabular-nums">
        {ready ? value : "–"}
        <span className={cn("text-sm font-medium", t.unit)}> / {total}</span>
      </span>
      <span className={cn("block h-1.5 overflow-hidden rounded-full", t.track)}>
        <span className={cn("block h-full rounded-full transition-[width]", t.fill)} style={{ width: `${total ? (100 * value) / total : 0}%` }} />
      </span>
    </div>
  );
}

export function PresetBar({
  presets = PRESETS,
  current,
  ready,
  onPick,
  children,
}: {
  presets?: readonly { id: PresetId | string; label: string }[];
  current: string | null;
  ready: boolean;
  onPick: (id: string) => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border-subtle)] pt-5">
      <span className="text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">Quick start</span>
      <div className="flex flex-1 flex-wrap gap-2">
        {presets.map((preset) => {
          const on = current === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={on}
              disabled={!ready}
              onClick={() => onPick(preset.id)}
              className={cn(
                "h-11 rounded-full border px-[18px] text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)] disabled:opacity-50",
                on
                  ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-white"
                  : "border-[var(--color-border-subtle)] bg-card hover:bg-muted/60",
              )}
            >
              {["manager", "initiator", "post-review", "finance"].includes(preset.id) ? t(`teamAccess.${preset.id}`) : preset.label}
            </button>
          );
        })}
        <span
          aria-current={ready && !current ? "true" : undefined}
          title="Shown when the access doesn't match a preset"
          className={cn(
            "inline-flex h-11 items-center rounded-full border px-[18px] text-sm font-semibold transition-colors",
            ready && !current
              ? "border-transparent bg-[var(--color-lavender,#E2DDFB)] text-[#2F2780]"
              : "border-dashed border-[var(--color-border-subtle)] text-muted-foreground",
          )}
        >
          Custom mix
        </span>
      </div>
      {children}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------- */

export function ModuleTiles({
  modules,
  draft,
  activeId,
  isLocked,
  onSelect,
}: {
  modules: ModuleModel[];
  draft: AccessMap | undefined;
  /** Null while a search is showing results across every module. */
  activeId: string | null;
  isLocked?: (key: string) => boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <nav aria-label="Modules" className="rounded-3xl bg-card p-2.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {modules.map((m) => {
          const on = m.id === activeId;
          const open = isLocked ? m.entries.filter((e) => !isLocked(e.key)) : m.entries;
          const count = draft ? open.filter((e) => draft[e.key]).length : 0;
          const pct = draft && open.length ? (100 * count) / open.length : 0;
          const state = !draft ? "" : open.length === 0 ? "Off" : count === 0 ? "Off" : count === open.length ? "All on" : "Partial";
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(m.id)}
              className={cn(
                "flex min-h-[68px] flex-col justify-between gap-2 rounded-2xl px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)]",
                on ? "bg-[var(--color-forest)] text-white" : "bg-muted/50 hover:bg-muted",
                open.length === 0 && !on && "opacity-60",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-[14.5px] font-semibold">{m.label}</span>
                <span className={cn("shrink-0 text-xs font-semibold tabular-nums", on ? "text-white/80" : "text-muted-foreground")}>
                  {draft ? `${count}/${open.length}` : "–"}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className={cn("block h-1.5 flex-1 overflow-hidden rounded-full", on ? "bg-white/25" : "bg-black/10 dark:bg-white/10")}>
                  <span
                    className={cn("block h-full rounded-full", on ? "bg-[#D9F0A0]" : "bg-[var(--color-forest)]")}
                    style={{ width: `${pct}%` }}
                  />
                </span>
                <span className={cn("w-[44px] text-right text-[11px] font-semibold", on ? "text-white/80" : "text-muted-foreground")}>{state}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function ModuleMatrix({
  module,
  rows,
  draft,
  readOnly,
  isLocked,
  onApply,
  onUnlock,
  unlockLabel = "Turn on for company",
}: {
  module: ModuleModel;
  rows: Row[];
  draft: AccessMap | undefined;
  readOnly: boolean;
  /** Keys the company has switched off. They show greyed and cannot be toggled here. */
  isLocked?: (key: string) => boolean;
  onApply: (patch: AccessMap) => void;
  /** Called with the module id when the user asks to turn a locked feature on at company level. */
  onUnlock?: (moduleId: string) => void;
  unlockLabel?: string;
}) {
  const locked = (key: string) => Boolean(isLocked?.(key));
  const open = module.entries.filter((e) => !locked(e.key));
  const count = open.filter((e) => draft?.[e.key]).length;
  const visibleColumns = module.columns.filter((c) => rows.some((r) => r.byColumn[c.id]));
  const template = `260px${visibleColumns.length ? ` repeat(${visibleColumns.length}, 72px)` : ""}`;

  function columnToggle(columnId: string) {
    const entries = rows.map((r) => r.byColumn[columnId]).filter((e) => e && !locked(e.key));
    if (!entries.length) return;
    const all = entries.every((e) => draft?.[e.key]);
    onApply(Object.fromEntries(entries.map((e) => [e.key, !all])));
  }

  const { t } = useI18n();
  return (
    <section aria-label={module.label} className="overflow-hidden rounded-3xl bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pb-4 pt-5 md:px-7">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold tracking-tight">{module.label}</h2>
          <span className="rounded-full bg-[var(--color-lime)] px-2.5 py-1 text-[12.5px] font-semibold text-[#244A1B]">
            {count} of {open.length} on
          </span>
        </div>
        {!readOnly ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => onApply(Object.fromEntries(open.map((e) => [e.key, true])))} className="h-11 rounded-full border border-[var(--color-border-subtle)] px-4 text-sm font-semibold transition-colors hover:bg-muted/60 md:h-10">
              Allow all
            </button>
            <button type="button" onClick={() => onApply(Object.fromEntries(open.map((e) => [e.key, false])))} className="h-11 rounded-full border border-[var(--color-border-subtle)] px-4 text-sm font-semibold transition-colors hover:bg-muted/60 md:h-10">
              Clear
            </button>
          </div>
        ) : null}
      </header>

      {/* desktop matrix */}
      <div className="scroll-x-hidden hidden overflow-x-auto md:block">
        <div className="min-w-max">
          {visibleColumns.length > 0 ? (
            <>
              <div className="flex">
                <div className="w-[260px] shrink-0" />
                {TIERS.map((tier, i) => {
                  const n = visibleColumns.filter((c) => c.tier === i).length;
                  if (!n) return null;
                  return (
                    <div key={tier.label} style={{ width: n * 72 }} className="shrink-0 px-1">
                      <div className={cn("flex h-[26px] items-center justify-center overflow-hidden rounded-lg font-bold uppercase", n === 1 ? "text-[10px] tracking-normal" : "text-[11px] tracking-[0.07em]", tier.chip)}>{tier.label}</div>
                    </div>
                  );
                })}
              </div>
              <div className="grid items-center pt-1.5" style={{ gridTemplateColumns: template }}>
                <div className="sticky left-0 z-10 flex h-11 items-center bg-card px-7 text-[12.5px] font-semibold text-muted-foreground">Feature &amp; access</div>
                {visibleColumns.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    disabled={readOnly}
                    title={readOnly ? (col.title ?? col.label) : `Toggle ${col.title ?? col.label} for every row`}
                    onClick={() => columnToggle(col.id)}
                    className={cn(
                      "h-11 rounded-xl px-0.5 text-[12.5px] font-semibold leading-tight transition-colors enabled:hover:bg-muted focus-visible:outline-2 focus-visible:outline-[var(--color-forest)] disabled:cursor-default",
                      col.tier === 2 ? "text-[#7A4207] dark:text-[#F7CF9E]" : "text-foreground",
                    )}
                  >
                    {col.label}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          <div className="mt-1.5">
            {rows.map((row) => {
              const rowLocked = locked(row.feature.view.key);
              const viewOn = !rowLocked && Boolean(draft?.[row.feature.view.key]);
              const nOn = row.actions.filter((a) => draft?.[a.key]).length;
              const meta = rowLocked
                ? "Off for this company"
                : row.actions.length
                  ? viewOn
                    ? `${nOn} of ${row.actions.length} ${row.actions.length === 1 ? "action" : "actions"} allowed`
                    : "No access"
                  : viewOn
                    ? "Allowed"
                    : "Hidden";
              return (
                <div
                  key={row.feature.view.key}
                  className={cn("border-t border-[var(--color-border-subtle)]", !viewOn && "bg-[#FAF9F6] dark:bg-[#1f1f1f]")}
                >
                  <div className="grid items-center" style={{ gridTemplateColumns: template }}>
                    <div className={cn("sticky left-0 z-10 flex min-h-16 items-center gap-3.5 py-1.5 pl-7 pr-4", viewOn ? "bg-card" : "bg-[#FAF9F6] dark:bg-[#1f1f1f]")}>
                      <Switch
                        on={viewOn}
                        label={`${row.feature.view.label} access`}
                        disabled={readOnly || rowLocked}
                        onClick={() => onApply({ [row.feature.view.key]: !viewOn })}
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className={cn("truncate text-[15px] font-semibold", !viewOn && "text-muted-foreground")}>{row.feature.view.label}</span>
                        <span className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                          {meta}
                          {rowLocked && onUnlock ? (
                            <button
                              type="button"
                              onClick={() => onUnlock(module.id)}
                              className="rounded-full bg-[var(--color-lavender,#E2DDFB)] px-2 py-0.5 text-[11px] font-semibold text-[#2F2780] hover:brightness-95"
                            >
                              {unlockLabel}
                            </button>
                          ) : null}
                        </span>
                      </div>
                    </div>
                    {visibleColumns.map((col) => {
                      const entry = row.byColumn[col.id];
                      if (!entry) {
                        return (
                          <div key={col.id} className="flex h-16 items-center justify-center" aria-hidden>
                            <span className="h-0.5 w-2.5 rounded-sm bg-[#DAD7CE] dark:bg-[#3a3a3a]" />
                          </div>
                        );
                      }
                      const entryLocked = locked(entry.key);
                      const on = !entryLocked && Boolean(draft?.[entry.key]);
                      const title = entryLocked
                        ? `${col.title ?? col.label} · off for this company`
                        : `${col.title ?? col.label}${col.tier === 2 ? " (sensitive)" : ""}${!readOnly && !viewOn && !on ? " · turns the feature on" : ""}`;
                      return (
                        <div key={col.id} className="flex h-16 items-center justify-center">
                          <button
                            type="button"
                            aria-pressed={on}
                            aria-label={`${row.feature.view.label}: ${col.title ?? col.label}`}
                            title={title}
                            disabled={readOnly || entryLocked}
                            onClick={() => onApply({ [entry.key]: !on })}
                            className="group flex size-11 items-center justify-center focus-visible:outline-2 focus-visible:outline-[var(--color-forest)] disabled:cursor-default"
                          >
                            <Tick tier={col.tier} on={on} viewOn={viewOn} locked={entryLocked} interactive={!readOnly && !entryLocked} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {row.extras.length ? (
                    <div className="flex flex-wrap gap-2 pb-3 pl-[86px] pr-6">
                      {row.extras.map((extra) => {
                        const extraLocked = locked(extra.key);
                        const on = !extraLocked && Boolean(draft?.[extra.key]);
                        const sens = tierOfEntry(extra) === 2;
                        return (
                          <button
                            key={extra.key}
                            type="button"
                            aria-pressed={on}
                            disabled={readOnly || extraLocked}
                            title={extra.label}
                            onClick={() => onApply({ [extra.key]: !on })}
                            className={cn(
                              "inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-forest)]",
                              on
                                ? sens
                                  ? "bg-[#B4530B] text-white"
                                  : "bg-[var(--color-forest)] text-white"
                                : viewOn
                                  ? "border border-[#8F8C80] text-foreground"
                                  : "border border-dashed border-[#CFCCC2] text-muted-foreground dark:border-[#4a4a4a]",
                            )}
                          >
                            {on ? <Check className="size-3 shrink-0" strokeWidth={3} aria-hidden /> : null}
                            {extra.key === "collections.bank_statement.prepare" ? t("teamAccess.preparation") : accessActionLabel(extra)}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* mobile cards */}
      <div className="flex flex-col gap-3 px-3 pb-3 md:hidden">
        {rows.map((row) => {
          const rowLocked = locked(row.feature.view.key);
          const viewOn = !rowLocked && Boolean(draft?.[row.feature.view.key]);
          const nOn = row.actions.filter((a) => draft?.[a.key]).length;
          const meta = rowLocked
            ? "Off for this company"
            : row.actions.length
              ? viewOn
                ? `${nOn} of ${row.actions.length} ${row.actions.length === 1 ? "action" : "actions"} allowed`
                : "No access"
              : viewOn
                ? "Allowed"
                : "Hidden";
          const groups = TIERS.map((tier, i) => ({
            tier,
            chips: row.actions.filter((a) => tierOfEntry(a) === i),
          })).filter((g) => g.chips.length > 0);
          return (
            <article key={row.feature.view.key} className="flex flex-col gap-3.5 rounded-[22px] border border-[var(--color-border-subtle)] bg-background p-4">
              <div className="flex items-center gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cn("text-base font-semibold", !viewOn && "text-muted-foreground")}>{row.feature.view.label}</span>
                  <span className="text-[13px] text-muted-foreground">{meta}</span>
                  {rowLocked && onUnlock ? (
                    <button
                      type="button"
                      onClick={() => onUnlock(module.id)}
                      className="mt-1 w-fit rounded-full bg-[var(--color-lavender,#E2DDFB)] px-3 py-1.5 text-xs font-semibold text-[#2F2780]"
                    >
                      {unlockLabel}
                    </button>
                  ) : null}
                </div>
                <span className="flex size-11 items-center justify-center">
                  <Switch on={viewOn} label={`${row.feature.view.label} access`} disabled={readOnly || rowLocked} onClick={() => onApply({ [row.feature.view.key]: !viewOn })} />
                </span>
              </div>
              {groups.length > 0 ? (
                <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-3">
                  {groups.map(({ tier, chips }) => (
                    <div key={tier.label} className="flex flex-col gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-muted-foreground">{tier.label}</span>
                      <div className="flex flex-wrap gap-2">
                        {chips.map((entry) => {
                          const entryLocked = locked(entry.key);
                          const on = !entryLocked && Boolean(draft?.[entry.key]);
                          const sens = tierOfEntry(entry) === 2;
                          return (
                            <button
                              key={entry.key}
                              type="button"
                              aria-pressed={on}
                              disabled={readOnly || entryLocked}
                              onClick={() => onApply({ [entry.key]: !on })}
                              className={cn(
                                "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors enabled:active:scale-[0.97]",
                                on
                                  ? sens
                                    ? "bg-[#B4530B] text-white"
                                    : "bg-[var(--color-forest)] text-white"
                                  : viewOn
                                    ? "border border-[#8F8C80] bg-card"
                                    : "border border-dashed border-[#CFCCC2] text-muted-foreground dark:border-[#4a4a4a]",
                              )}
                            >
                              {on ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : null}
                              {entry.key === "collections.bank_statement.prepare" ? t("teamAccess.preparation") : accessActionLabel(entry)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function NoMatches({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl bg-card px-6 py-12 text-center">
      <span className="text-lg font-bold">No feature matches “{query}”</span>
      <span className="text-[14.5px] text-muted-foreground">Try a feature or action name, like quotation, export or fiscalize.</span>
      <button type="button" onClick={onClear} className="h-11 rounded-full border border-[var(--color-border-subtle)] px-5 text-sm font-semibold hover:bg-muted/60">
        Clear search
      </button>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------- */

export type ReviewItem = {
  key: string;
  granted: boolean;
  sensitive: boolean;
  what: string;
  where: string;
  /** Extra line under the item, e.g. how many admins lose a feature. */
  impact?: string;
};

export type ReviewGroup = {
  id: string;
  avatar: ReactNode;
  name: string;
  tag: string;
  items: ReviewItem[];
};

export function ReviewSheet({
  open,
  onOpenChange,
  groups,
  changeLabel,
  saving,
  onSave,
  onUndo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: ReviewGroup[];
  changeLabel: string;
  saving: boolean;
  onSave: () => void;
  onUndo: (groupId: string, key: string) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md" showCloseButton>
        <SheetHeader className="px-6 pb-3 pt-7">
          <SheetTitle className="text-[22px] font-bold tracking-tight">Review changes</SheetTitle>
          <SheetDescription className="text-[14.5px]">{changeLabel} will apply the moment you save.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6 pb-5">
          {groups.map((group) => (
            <section key={group.id}>
              <div className="mb-2.5 flex items-center gap-2.5">
                {group.avatar}
                <span className="text-[15px] font-bold">{group.name}</span>
                <span className="text-[12.5px] text-muted-foreground">{group.tag}</span>
              </div>
              <ul className="flex flex-col gap-2">
                {group.items.map((item) => (
                  <li key={item.key} className="flex items-center gap-3 rounded-2xl bg-muted/60 px-3.5 py-3">
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold",
                        item.granted
                          ? item.sensitive
                            ? "bg-[#FBE3C6] text-[#6B3A07]"
                            : "bg-[#E4F2C3] text-[#244A1B]"
                          : "bg-[#FBE1DC] text-[#8E2417]",
                      )}
                    >
                      {item.granted ? "Granted" : "Removed"}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[14.5px] font-semibold">{item.what}</span>
                      <span className="text-[12.5px] text-muted-foreground">{item.where}</span>
                      {item.impact ? <span className="text-[12.5px] font-semibold text-[#8E2417] dark:text-[#F4B6AB]">{item.impact}</span> : null}
                    </span>
                    <button type="button" onClick={() => onUndo(group.id, item.key)} className="h-10 shrink-0 rounded-full border border-[var(--color-border-subtle)] bg-card px-3.5 text-[13px] font-semibold hover:bg-muted/60">
                      Undo
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="flex gap-2.5 border-t border-[var(--color-border-subtle)] px-6 pb-6 pt-4">
          <button type="button" onClick={() => onOpenChange(false)} className="h-[50px] flex-1 rounded-full border border-[var(--color-border-subtle)] text-[15px] font-semibold hover:bg-muted/60">
            Keep editing
          </button>
          <button type="button" disabled={saving} onClick={onSave} className="h-[50px] flex-[1.4] rounded-full bg-[var(--color-forest)] text-[15px] font-bold text-white hover:brightness-110 disabled:opacity-60">
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
