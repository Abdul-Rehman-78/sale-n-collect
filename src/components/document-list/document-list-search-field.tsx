"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useEffect, useId, useRef, useState } from "react";
import { Package } from "lucide-react";
import { searchCatalogItems, type CatalogSearchHit } from "@/actions/catalog-search";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function DocumentListSearchField({
  value,
  onChange,
  placeholder,
  "aria-label": ariaLabel,
  className,
  inputClassName,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  "aria-label": string;
  className?: string;
  inputClassName?: string;
}) {
  const { t } = useI18n();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [hits, setHits] = useState<CatalogSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const debouncedQuery = useDebouncedValue(value, 220);

  useEffect(() => {
    const q = debouncedQuery.trim();
    if (q.length < 2) {
      setHits([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void searchCatalogItems(q, 6)
      .then((rows) => {
        if (!cancelled) setHits(rows);
      })
      .catch(() => {
        if (!cancelled) setHits([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setFocused(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const showHits = focused && debouncedQuery.trim().length >= 2 && (loading || hits.length > 0);

  return (
    <div ref={rootRef} className={cn("relative min-w-0", className)}>
      <PlatformSearchField
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-controls={showHits ? listId : undefined}
        aria-expanded={showHits}
        aria-autocomplete="list"
        inputClassName={inputClassName}
        onFocus={() => setFocused(true)}
      />
      {showHits ? (
        <div
          id={listId}
          role="listbox"
          className="absolute z-50 mt-1.5 w-full overflow-hidden rounded-[var(--radius-card)] border border-border bg-popover shadow-md"
        >
          <p className="border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
            {t("docList.catalogHitsHeading")}
          </p>
          <ul className="max-h-56 overflow-y-auto py-1 scrollbar-hide">
            {loading && hits.length === 0 ? (
              <li className="px-3 py-2.5 text-sm text-muted-foreground">{t("docList.catalogHitsLoading")}</li>
            ) : null}
            {hits.map((hit) => {
              const meta = [hit.sku, hit.hsCode].filter(Boolean).join(" · ");
              return (
                <li key={hit.id} role="option">
                  <Link
                    href={`/maintain/items?item=${encodeURIComponent(hit.id)}`}
                    className="flex min-h-11 items-start gap-2.5 px-3 py-2.5 text-sm transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                    onClick={() => setFocused(false)}
                  >
                    <Package className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">{hit.name}</span>
                      {meta ? (
                        <span className="block truncate text-xs text-muted-foreground">{meta}</span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
