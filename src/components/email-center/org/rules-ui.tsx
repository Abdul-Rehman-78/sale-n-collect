"use client";

import { useId, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { addTag, removeLastTag, removeTagAt } from "@/components/email-center/ui";
import { cn } from "@/lib/utils";

import { useTr } from "./org-primitives";

export const RULES_FIELD =
  "rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] transition focus-within:border-[var(--color-forest)] focus-within:bg-card focus-within:ring-2 focus-within:ring-[var(--color-forest)]/15";
export const RULES_LABEL = "text-xs font-semibold text-foreground/80";
export const RULES_INPUT =
  "w-full min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Card with an icon tile, title and one-line description. */
export function RulesCard({
  icon: Icon,
  title,
  badge,
  action,
  id,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
  id?: string;
  children?: ReactNode;
}) {
  return (
    <section id={id} className="min-w-0 rounded-[var(--radius-card)] bg-card p-5 md:px-7 md:py-6">
      <header className="flex min-w-0 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-violet-soft)] text-[var(--color-violet-deep)]">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="min-w-0 break-words text-[15px] font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
            {badge}
          </div>
        </div>
        {action}
      </header>
      {children ? <div className="mt-4 min-w-0 space-y-5">{children}</div> : null}
    </section>
  );
}

/**
 * Chip field with a visible count. With `validate="email"` a bad address stays in the
 * input and shows an inline error instead of becoming a chip.
 */
export function RulesChipField({
  label,
  value,
  onChange,
  max,
  placeholder,
  hint,
  validate,
  disabled,
  id,
}: {
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  max: number;
  placeholder: string;
  hint?: string;
  validate?: "email";
  disabled?: boolean;
  id?: string;
}) {
  const t = useTr();
  const generated = useId();
  const inputId = id ?? generated;
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  function commit() {
    const raw = draft.trim().replace(/[,;]+$/, "");
    if (!raw) return;
    if (validate === "email" && !EMAIL_PATTERN.test(raw)) {
      setError(t("emailOrg.rules2.copy.invalid"));
      return;
    }
    const next = addTag(value, validate === "email" ? raw.toLowerCase() : raw, max);
    if (next !== value) onChange(next);
    setDraft("");
    setError(null);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className={RULES_LABEL}>
          {label}
        </label>
        <span className="text-xs text-muted-foreground">{t("emailOrg.rules2.count", { count: value.length, max })}</span>
      </div>
      <div className={cn(RULES_FIELD, "flex min-h-[52px] min-w-0 flex-wrap items-center gap-2 px-2.5 py-2", disabled && "opacity-60")}>
        {value.map((tag, index) => (
          <span
            key={`${tag}-${index}`}
            className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-card py-0.5 ps-3 pe-0.5 text-[13.5px]"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{tag}</span>
            <button
              type="button"
              disabled={disabled}
              aria-label={`${t("emailOrg.chip.remove")} ${tag}`}
              onClick={() => onChange(removeTagAt(value, index))}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:size-7"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <input
          id={inputId}
          type={validate === "email" ? "email" : "text"}
          inputMode={validate === "email" ? "email" : "text"}
          value={draft}
          disabled={disabled || value.length >= max}
          placeholder={placeholder}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === "," || event.key === ";") {
              event.preventDefault();
              commit();
            } else if (event.key === "Backspace" && draft === "" && value.length > 0) {
              onChange(removeLastTag(value));
            }
          }}
          onBlur={commit}
          className={cn(RULES_INPUT, "min-h-9 min-w-[7rem] flex-1 px-1")}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** Numbered step with a connector line to the next step. */
export function RulesStep({ n, title, last, children }: { n: number; title: string; last?: boolean; children: ReactNode }) {
  return (
    <div className="flex min-w-0 gap-4">
      <div className="flex flex-col items-center">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-ink-solid)] text-[13px] font-semibold text-white dark:text-black">
          {n}
        </span>
        {last ? null : <span className="my-1.5 w-0.5 flex-1 bg-[var(--color-border-subtle)]" />}
      </div>
      <div className={cn("min-w-0 flex-1 space-y-2.5", last ? "" : "pb-5")}>
        <p className="text-sm font-semibold leading-7">{title}</p>
        {children}
      </div>
    </div>
  );
}
