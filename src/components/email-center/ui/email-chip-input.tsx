"use client";

import { useId, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  addTag,
  addTags,
  removeLastTag,
  removeTagAt,
  splitTagText,
} from "./chip-input-logic";

export type EmailChipInputProps = {
  value: string[];
  onChange: (next: string[]) => void;
  /** Visible label above the field. */
  label: string;
  placeholder?: string;
  helper?: string;
  disabled?: boolean;
  /** Stops adding tags at this count. */
  maxItems?: number;
  /** Translated word for remove, used in each remove button's aria-label as "{removeLabel} {tag}". */
  removeLabel: string;
  id?: string;
  className?: string;
};

/**
 * Keyword tag input. Enter or comma adds a tag, Backspace on an empty field removes the last one.
 * Tags are trimmed and deduplicated case-insensitively. Remove buttons are 44px on touch.
 */
export function EmailChipInput({
  value,
  onChange,
  label,
  placeholder,
  helper,
  disabled = false,
  maxItems,
  removeLabel,
  id,
  className,
}: EmailChipInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = `${inputId}-helper`;
  const [draft, setDraft] = useState("");
  const atLimit = maxItems !== undefined && value.length >= maxItems;

  function commit(raw: string) {
    const next = addTag(value, raw, maxItems);
    if (next !== value) onChange(next);
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commit(draft);
      return;
    }
    if (event.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(removeLastTag(value));
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text");
    if (!/[,\n\r]/.test(text)) return;
    event.preventDefault();
    const next = addTags(value, [draft, ...splitTagText(text)], maxItems);
    if (next !== value) onChange(next);
    setDraft("");
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={inputId} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <div
        className={cn(
          "flex min-h-11 min-w-0 flex-wrap items-center gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-2 py-1 transition",
          "focus-within:ring-2 focus-within:ring-ring",
          disabled && "opacity-50"
        )}
      >
        {value.map((tag, index) => (
          <span
            key={`${tag}-${index}`}
            className="inline-flex h-8 max-w-full min-w-0 items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-card ps-3 pe-0 text-sm text-foreground"
          >
            <span className="min-w-0 truncate">{tag}</span>
            <button
              type="button"
              aria-label={`${removeLabel} ${tag}`}
              disabled={disabled}
              onClick={() => onChange(removeTagAt(value, index))}
              className="-my-1.5 -me-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed md:size-6 md:my-0 md:me-0"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={inputId}
          type="text"
          value={draft}
          placeholder={atLimit ? undefined : placeholder}
          disabled={disabled || atLimit}
          aria-describedby={helper ? helperId : undefined}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={() => {
            if (draft.trim()) commit(draft);
          }}
          className="min-h-11 min-w-[8rem] flex-1 bg-transparent px-1 text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
      </div>
      {helper ? (
        <p id={helperId} className="text-xs text-muted-foreground">
          {helper}
        </p>
      ) : null}
    </div>
  );
}
