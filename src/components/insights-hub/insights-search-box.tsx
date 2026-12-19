"use client";

import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

/**
 * Access-Control-style pill SearchBox for filtering Insights Hub modules and live records.
 */
export function InsightsSearchBox({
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
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!autoFocusDesktop) return;
    if (typeof window === "undefined" || !window.matchMedia("(min-width: 768px)").matches) return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [autoFocusDesktop]);

  return (
    <div className={cn("relative flex items-center", className)}>
      <Search
        className="pointer-events-none absolute start-3.5 top-1/2 size-[17px] -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        ref={inputRef}
        type="text"
        aria-label={t("insightsHub.searchAria")}
        placeholder={t("insightsHub.searchPlaceholder")}
        value={query}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "w-full rounded-full border border-[var(--color-border-subtle)] bg-card ps-10 text-[14px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-[var(--color-forest)] focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]/20",
          query ? "pe-10" : "pe-4",
          inputClassName ?? "h-10 max-md:h-12"
        )}
      />
      {query ? (
        <button
          type="button"
          aria-label={t("insightsHub.clearSearch")}
          onClick={() => {
            onChange("");
            inputRef.current?.focus({ preventScroll: true });
          }}
          className="absolute end-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
