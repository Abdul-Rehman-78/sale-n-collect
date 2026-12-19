"use client";

import { cn } from "@/lib/utils";

type NotesSuggestionInputProps = {
  value: string;
  onChange: (value: string) => void;
  /** Kept so callers stay unchanged; the suggestion dropdown has been removed. */
  suggestions?: readonly string[];
  maxLength?: number;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
};

/** Plain text field for the notes line on the invoice. */
export function NotesSuggestionInput({
  value,
  onChange,
  maxLength,
  placeholder,
  ariaLabel,
  className,
}: NotesSuggestionInputProps) {
  return (
    <input
      type="text"
      aria-label={ariaLabel}
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      className={cn("min-w-0 bg-transparent py-0.5 text-center outline-none placeholder:text-[#9A958A]", className)}
    />
  );
}
