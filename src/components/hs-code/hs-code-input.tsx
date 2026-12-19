"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { lookupHsOptionsForItemName } from "@/actions/fbr-hs-lookup";
import { Input } from "@/components/ui/input";
import type { HsOption, HsOptionTier } from "@/lib/fbr-hs-lookup";
import { cn } from "@/lib/utils";

const optionCache = new Map<string, Promise<HsOption[]>>();
const MAX_CACHED_NAMES = 200;

/** Shared per session: the same item name is looked up once while the page stays open. */
function loadHsOptions(name: string): Promise<HsOption[]> {
  const key = name.toLowerCase();
  const cached = optionCache.get(key);
  if (cached) return cached;
  if (optionCache.size >= MAX_CACHED_NAMES) optionCache.clear();
  const pending = lookupHsOptionsForItemName(name).catch(() => {
    optionCache.delete(key);
    return [] as HsOption[];
  });
  optionCache.set(key, pending);
  return pending;
}

const TIER: Record<HsOptionTier, { label: string; dot: string; text: string }> = {
  best: { label: "Best match", dot: "bg-emerald-500", text: "text-emerald-700" },
  likely: { label: "Possible", dot: "bg-amber-400", text: "text-amber-700" },
  weak: { label: "Weak match", dot: "bg-red-500", text: "text-red-600" },
};

const PANEL_WIDTH = 352;

type HsCodeInputProps = ComponentProps<typeof Input> & {
  /** Item name the options are looked up for. */
  itemName: string;
  /** Called when the user picks one of the options. The parent should treat it as a manual choice. */
  onPickOption: (option: HsOption) => void;
};

/**
 * HS code input backed by the FBR PDF reference.
 * - Lists ranked options: green = best match (the auto-filled code), yellow = possible, red = weak match.
 * - When more than one option exists and the user has not confirmed a choice, the field glows amber
 *   so it is clear the code needs checking. Picking an option or typing a code confirms it.
 */
export function HsCodeInput({
  itemName,
  onPickOption,
  onFocus,
  onBlur,
  onKeyDown,
  onChange,
  className,
  ...inputProps
}: HsCodeInputProps) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<HsOption[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const name = itemName.trim();
  const hasValue = String(inputProps.value ?? "").trim().length > 0;

  // A changed item name means the code above is no longer confirmed for it.
  useEffect(() => {
    setReviewed(false);
  }, [name]);

  useEffect(() => {
    if (name.length < 3 || (!open && !hasValue)) {
      setOptions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void loadHsOptions(name).then((list) => {
        if (!cancelled) setOptions(list);
      });
    }, open ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, name, hasValue]);

  const showPanel = open && options.length > 0 && !inputProps.disabled;

  // The menu is portalled to <body> so the table's scroll area cannot clip it.
  useLayoutEffect(() => {
    if (!showPanel) return;
    function place() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      setPos({ top: rect.bottom + 4, left, width });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [showPanel]);

  const needsReview = !reviewed && hasValue && options.length > 1;

  function handleFocus(event: FocusEvent<HTMLInputElement>) {
    setOpen(true);
    onFocus?.(event);
  }

  function handleBlur(event: FocusEvent<HTMLInputElement>) {
    setOpen(false);
    onBlur?.(event);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") setOpen(false);
    onKeyDown?.(event);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setReviewed(true);
    onChange?.(event);
  }

  return (
    <div ref={anchorRef} className="relative min-w-0 flex-1">
      <Input
        {...inputProps}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onChange={handleChange}
        aria-describedby={needsReview ? `${inputProps.id ?? "hs"}-review` : undefined}
        className={cn(
          className,
          needsReview &&
            "border-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.35),0_0_14px_3px_rgba(251,191,36,0.45)] transition-shadow",
        )}
      />
      {needsReview ? (
        <span id={`${inputProps.id ?? "hs"}-review`} className="sr-only">
          More than one HS code option is available. Check the code and pick the right one.
        </span>
      ) : null}
      {showPanel && pos
        ? createPortal(
            <div
              role="listbox"
              aria-label="HS code options"
              style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width }}
              className="z-[200] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
            >
              <p className="px-2 pb-1 pt-0.5 text-[11px] font-medium text-muted-foreground">
                Choose the HS code for this item
              </p>
              {options.map((option) => {
                const tier = TIER[option.tier];
                return (
                  <button
                    key={option.hsCode}
                    type="button"
                    role="option"
                    aria-selected={String(inputProps.value) === option.hsCode}
                    // Keep focus in the input so the panel does not close before the click lands.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setReviewed(true);
                      setOpen(false);
                      onPickOption(option);
                    }}
                    className="flex min-h-11 w-full items-start gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-muted sm:min-h-0"
                  >
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", tier.dot)} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-xs tabular-nums">{option.hsCode}</span>
                      <span className="block truncate text-xs text-muted-foreground">{option.description}</span>
                    </span>
                    <span className={cn("shrink-0 pt-0.5 text-[11px] font-medium", tier.text)}>{tier.label}</span>
                  </button>
                );
              })}
              <p className="px-2 pb-0.5 pt-1 text-[10px] text-muted-foreground">
                Green: best match · Yellow: possible · Red: weak match
              </p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
