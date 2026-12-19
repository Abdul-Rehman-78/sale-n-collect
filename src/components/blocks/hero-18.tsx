"use client";

/**
 * Command-palette hero (React Bits Pro Hero 18 pattern).
 * Official block: set REACTBITS_LICENSE_KEY in `.env.local`, then `npm run add:hero-18`.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  FileText,
  PackagePlus,
  Search,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type Hero18Command = {
  label: string;
  description: string;
  shortcut: string[];
  icon: LucideIcon;
  active?: boolean;
};

export type Hero18Props = {
  eyebrow: string;
  titleLine1: string;
  titleLine2: string;
  intro: string;
  quickSearchLabel: string;
  modifierKey: string;
  actionKey: string;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
  palettePlaceholder: string;
  paletteGroupLabel: string;
  commands: Hero18Command[];
  footerNavigate: string;
  footerSelect: string;
  footerClose: string;
  className?: string;
};

function KeyChip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "hero-18-kbd inline-flex min-h-6 min-w-6 items-center justify-center rounded-md border border-[var(--m-border)] bg-[var(--m-white)] px-1.5 font-sans text-[11px] font-medium text-[var(--m-muted)] shadow-[0_1px_0_rgb(19_19_19_/6%)]",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

function CommandRow({
  command,
  index,
}: {
  command: Hero18Command;
  index: number;
}) {
  const Icon = command.icon;
  return (
    <div
      className={cn(
        "hero-18-command flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors",
        command.active
          ? "bg-[var(--m-lime)] text-[var(--m-ink)]"
          : "text-[var(--m-ink)] hover:bg-[var(--m-soft)]",
      )}
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg border",
          command.active
            ? "border-[var(--m-forest)]/15 bg-[var(--m-white)] text-[var(--m-forest)]"
            : "border-[var(--m-border)] bg-[var(--m-white)] text-[var(--m-muted)]",
        )}
      >
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium leading-tight">{command.label}</p>
        <p className="mt-0.5 truncate text-xs text-[var(--m-muted)]">{command.description}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {command.shortcut.map((key) => (
          <KeyChip key={key}>{key}</KeyChip>
        ))}
      </div>
    </div>
  );
}

export function Hero18({
  eyebrow,
  titleLine1,
  titleLine2,
  intro,
  quickSearchLabel,
  modifierKey,
  actionKey,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
  palettePlaceholder,
  paletteGroupLabel,
  commands,
  footerNavigate,
  footerSelect,
  footerClose,
  className,
}: Hero18Props) {
  return (
    <section className={cn("hero-18", className)}>
      <div className="marketing-container">
        <div className="hero-18-grid">
          <div className="hero-18-copy">
            <p
              className="hero-18-eyebrow marketing-chip inline-flex items-center rounded-full border border-[var(--m-border)] bg-[var(--m-white)] px-3 py-1 text-xs font-medium text-[var(--m-forest)]"
            >
              {eyebrow}
            </p>

            <h1 className="marketing-h1 mt-5 text-[var(--m-ink)]">
              <span className="block overflow-hidden">
                <span data-animate="hero-headline" className="block">
                  {titleLine1}
                </span>
              </span>
              <span className="mt-1 block overflow-hidden">
                <span data-animate="hero-headline" className="block">
                  {titleLine2}
                </span>
              </span>
            </h1>

            <p data-animate="hero-intro" className="marketing-body marketing-muted mt-5 max-w-xl">
              {intro}
            </p>

            <div
              className="mt-6 flex flex-wrap items-center gap-2"
              data-animate="hero-intro"
              aria-label={quickSearchLabel}
            >
              <span className="text-xs font-medium text-[var(--m-muted)]">{quickSearchLabel}</span>
              <div className="flex items-center gap-1">
                <KeyChip className="text-[var(--m-ink)]">{modifierKey}</KeyChip>
                <KeyChip className="text-[var(--m-ink)]">{actionKey}</KeyChip>
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href={primaryHref}
                className="marketing-focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[var(--m-forest)] px-6 text-sm font-medium text-[var(--m-on-forest)] transition-transform active:scale-[0.96] sm:w-auto"
              >
                {primaryLabel}
              </Link>
              <Link
                href={secondaryHref}
                className="marketing-focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[var(--m-border)] bg-[var(--m-white)] px-6 text-sm font-medium text-[var(--m-ink)] transition-transform active:scale-[0.96] sm:w-auto"
              >
                {secondaryLabel}
              </Link>
            </div>
          </div>

          <div className="hero-18-palette-wrap" data-animate="hero-dashboard">
            <div
              className="hero-18-palette marketing-card border border-[var(--m-border)] bg-[var(--m-white)] p-3 shadow-[0_24px_80px_rgb(39_75_63_/12%)] md:p-4"
              role="presentation"
              aria-hidden
            >
              <div className="flex items-center gap-2 rounded-xl border border-[var(--m-border)] bg-[var(--m-soft)] px-3 py-2.5">
                <Search className="size-4 shrink-0 text-[var(--m-muted)]" strokeWidth={1.75} aria-hidden />
                <span className="truncate text-sm text-[var(--m-muted)]">{palettePlaceholder}</span>
                <div className="ms-auto flex shrink-0 items-center gap-1">
                  <KeyChip>{modifierKey}</KeyChip>
                  <KeyChip>{actionKey}</KeyChip>
                </div>
              </div>

              <p className="mt-4 px-1 text-[11px] font-medium uppercase tracking-wide text-[var(--m-muted)]">
                {paletteGroupLabel}
              </p>

              <div className="mt-2 flex flex-col gap-1">
                {commands.map((command, index) => (
                  <CommandRow key={command.label} command={command} index={index} />
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--m-border)] px-1 pt-3 text-[11px] text-[var(--m-muted)]">
                <span className="inline-flex items-center gap-1">
                  <KeyChip>↑</KeyChip>
                  <KeyChip>↓</KeyChip>
                  {footerNavigate}
                </span>
                <span className="inline-flex items-center gap-1">
                  <KeyChip>↵</KeyChip>
                  {footerSelect}
                </span>
                <span className="inline-flex items-center gap-1">
                  <KeyChip>esc</KeyChip>
                  {footerClose}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export const HERO18_DEFAULT_COMMAND_ICONS = {
  invoice: FileText,
  insights: BarChart3,
  import: PackagePlus,
  assistant: Sparkles,
} as const;
