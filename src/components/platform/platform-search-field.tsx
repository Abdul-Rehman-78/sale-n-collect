"use client";

import { useRef } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/components/language-provider";
import { isRtlLocale } from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";

/** Toolbar/list search with icon at inline-start (left in LTR, right in ur-ar RTL) and custom clear button. */
export function PlatformSearchField({
  value,
  onChange,
  placeholder,
  "aria-label": ariaLabel,
  className,
  inputClassName,
  onFocus,
  onBlur,
  ...inputA11y
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  "aria-label": string;
  className?: string;
  inputClassName?: string;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
} & Pick<
  React.ComponentProps<typeof Input>,
  "aria-controls" | "aria-expanded" | "aria-autocomplete" | "aria-activedescendant"
>) {
  const { locale } = useI18n();
  const rtl = isRtlLocale(locale);
  const inputRef = useRef<HTMLInputElement>(null);
  const hasValue = value.length > 0;

  return (
    <div
      className={cn("platform-search-field relative min-w-0", className)}
      dir={rtl ? "rtl" : undefined}
    >
      <Search
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden
      />
      <Input
        ref={inputRef}
        type="search"
        dir={rtl ? "rtl" : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        className={cn(
          "w-full [&::-ms-clear]:hidden [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
          inputClassName,
          rtl
            ? cn("pe-9 text-right placeholder:text-right", hasValue ? "ps-8" : "ps-2.5")
            : cn("ps-9", hasValue && "pe-8")
        )}
        aria-label={ariaLabel}
        {...inputA11y}
      />
      {hasValue ? (
        <button
          type="button"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute end-1.5 top-1/2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.94] dark:hover:bg-white/10"
        >
          <X className="size-3.5" strokeWidth={2} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
