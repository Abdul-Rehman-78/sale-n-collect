"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { ERP_FOREST_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Service chips with a search/add field. Type to filter the suggestions, press Enter or pick
 * "Add as a custom service" to add anything new, and tap a suggestion to toggle it on or off.
 * Used by the recurring plan dialog and the receivable "Service provided" field, so both behave the same.
 */
export function ServiceChipPicker({
  inputId,
  selected,
  onChange,
  suggestions,
  allowCommas = true,
  invalid = false,
  describedBy,
  emptyHint = "Type a service name and press Enter.",
}: {
  inputId: string;
  selected: string[];
  onChange: (next: string[]) => void;
  suggestions: string[];
  /** Receivable text is stored comma-separated, so it turns commas off. */
  allowCommas?: boolean;
  invalid?: boolean;
  describedBy?: string;
  emptyHint?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const trimmedQuery = query.replace(/\s+/g, " ").trim();

  const filteredSuggestions = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return suggestions;
    return suggestions.filter((name) => name.toLowerCase().includes(q));
  }, [suggestions, trimmedQuery]);

  const exactSuggestionMatch = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return undefined;
    return suggestions.find((name) => name.toLowerCase() === q);
  }, [suggestions, trimmedQuery]);

  const canAddCustom = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return false;
    const alreadySelected = selected.some((s) => s.toLowerCase() === q);
    return !exactSuggestionMatch && !alreadySelected;
  }, [trimmedQuery, exactSuggestionMatch, selected]);

  function toggle(name: string) {
    const key = name.toLowerCase();
    onChange(
      selected.some((s) => s.toLowerCase() === key)
        ? selected.filter((s) => s.toLowerCase() !== key)
        : [...selected, name],
    );
  }

  function addCustom() {
    if (!trimmedQuery) return;
    if (exactSuggestionMatch) {
      toggle(exactSuggestionMatch);
      setQuery("");
      return;
    }
    if (!selected.some((s) => s.toLowerCase() === trimmedQuery.toLowerCase())) {
      onChange([...selected, trimmedQuery]);
    }
    setQuery("");
  }

  return (
    <div ref={rootRef} className="relative">
      <div
        className={cn(
          "rounded-[14px] bg-[var(--color-field)] focus-within:ring-4 focus-within:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]",
          invalid && "border border-[#9a3412]/60",
        )}
      >
        {selected.length > 0 ? (
          <div className="flex flex-wrap gap-2 px-3 pb-1 pt-3">
            {selected.map((svc) => (
              <span
                key={svc}
                title={svc}
                className="inline-flex min-h-[34px] max-w-full items-center gap-1 rounded-full border border-border bg-card ps-3 pe-1 text-[13px] font-semibold"
              >
                <span className="truncate">{svc}</span>
                <button
                  type="button"
                  onClick={() => toggle(svc)}
                  aria-label={`Remove ${svc}`}
                  className="grid size-[26px] shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-[var(--color-field)] focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]"
                >
                  <X className="size-3" strokeWidth={2.5} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <div className="flex h-12 items-center gap-2 px-3.5">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            id={inputId}
            type="text"
            value={query}
            placeholder="Search or add a service"
            aria-invalid={invalid}
            aria-describedby={describedBy}
            autoComplete="off"
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              const next = allowCommas ? e.target.value : e.target.value.replace(/,/g, "");
              setQuery(next);
              if (!open) setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustom();
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Hide services" : "Show services"}
            className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]"
          >
            <ChevronDown className={cn("size-[18px] transition-transform duration-150", open && "rotate-180")} />
          </button>
        </div>
      </div>

      {open ? (
        <div className="scrollbar-hide absolute inset-x-0 top-[calc(100%+6px)] z-20 flex max-h-64 flex-col gap-1 overflow-y-auto rounded-2xl border border-border bg-popover p-2 shadow-xl">
          {canAddCustom ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                addCustom();
                setOpen(false);
              }}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-[var(--color-forest)] hover:bg-[var(--color-field)] dark:text-[var(--color-lime)]"
            >
              <Plus className="size-[18px] shrink-0" />
              <span className="truncate">Add &ldquo;{trimmedQuery}&rdquo; as a custom service</span>
            </button>
          ) : null}
          {filteredSuggestions.length > 0 ? (
            filteredSuggestions.map((name) => {
              const active = selected.some((s) => s.toLowerCase() === name.toLowerCase());
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => toggle(name)}
                  className={cn(
                    "flex min-h-11 w-full shrink-0 items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]",
                    active
                      ? "border-[color-mix(in_oklab,var(--color-forest)_35%,transparent)] bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))] font-semibold text-[var(--color-forest)] dark:text-foreground"
                      : "border-transparent font-medium hover:bg-[var(--color-field)]",
                  )}
                >
                  <span className="truncate">{name}</span>
                  {active ? <Check className="size-[18px] shrink-0" strokeWidth={2.5} /> : <Plus className="size-[18px] shrink-0 text-muted-foreground" />}
                </button>
              );
            })
          ) : !canAddCustom ? (
            <p className="px-3 py-3 text-center text-[13px] text-muted-foreground">
              {suggestions.length === 0 ? emptyHint : "No matching services found."}
            </p>
          ) : null}
          <div className="mt-1.5 flex justify-end border-t border-border px-1 pt-1.5">
            <Button
              type="button"
              className={cn(ERP_FOREST_ACTION_BTN, "h-10 rounded-[12px] px-4 text-sm font-semibold")}
              onClick={() => {
                setOpen(false);
                setQuery("");
              }}
            >
              Done
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
