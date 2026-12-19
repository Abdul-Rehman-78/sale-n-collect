"use client";

import { useState, type ReactNode } from "react";
import { Check, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/components/language-provider";
import { isValidEmail, MAX_TO_ADDRESSES } from "@/lib/document-email/recipients";
import { cn } from "@/lib/utils";

/** The addresses typed or picked in the To value (comma or semicolon separated). */
export function splitToEntries(value: string): string[] {
  return value.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
}

/** True when To has at least one address and every address is valid. */
export function isToValueValid(value: string): boolean {
  const entries = splitToEntries(value);
  return entries.length > 0 && entries.every(isValidEmail);
}

const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * To row for every dialog that emails a document. When the client has saved addresses, each one
 * is a chip that starts ticked; untick it to leave that address out of this email. Extra one-off
 * addresses can be added. With no saved address it is the plain single input it always was.
 * The value stays one comma-separated string, so the dialogs' send payload does not change.
 */
export function DocumentToField({
  id,
  options,
  value,
  onChange,
  onBlur,
  disabled = false,
  placeholder,
  className,
  inputClassName,
}: {
  id: string;
  /** The client's saved addresses. */
  options: readonly string[];
  value: string;
  onChange: (next: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  placeholder?: string;
  /** Spacing for the whole field. */
  className?: string;
  /** Height and look of the plain single input shown when the client has one email. */
  inputClassName?: string;
}): ReactNode {
  const { t } = useI18n();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  if (options.length === 0) {
    return (
      <Input
        id={id}
        name="recipient-email"
        type="email"
        autoComplete="email"
        inputMode="email"
        data-ltr
        className={inputClassName}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    );
  }

  const entries = splitToEntries(value);
  const isChecked = (address: string) => entries.some((e) => sameAddress(e, address));
  const extras = entries.filter((e) => !options.some((o) => sameAddress(o, e)));
  const build = (checkedOptions: readonly string[], nextExtras: readonly string[]) =>
    [...checkedOptions, ...nextExtras].join(", ");

  function toggle(address: string) {
    const checked = options.filter((o) => (sameAddress(o, address) ? !isChecked(o) : isChecked(o)));
    onChange(build(checked, extras));
  }

  function removeExtra(address: string) {
    onChange(build(options.filter(isChecked), extras.filter((e) => !sameAddress(e, address))));
  }

  function addDraft() {
    const next = draft.trim().replace(/[,;]+$/, "");
    if (!next) return;
    if (!isValidEmail(next)) {
      setError(t("documentTo.invalid"));
      return;
    }
    if (entries.length >= MAX_TO_ADDRESSES) {
      setError(t("documentTo.max", { max: String(MAX_TO_ADDRESSES) }));
      return;
    }
    setError("");
    setDraft("");
    if (isChecked(next) || options.some((o) => sameAddress(o, next))) {
      // A saved address typed again just gets ticked.
      onChange(build(options.filter((o) => isChecked(o) || sameAddress(o, next)), extras));
      return;
    }
    onChange(build(options.filter(isChecked), [...extras, next]));
  }

  const selectedCount = entries.length;
  const total = options.length + extras.length;
  const allSelected = selectedCount === total;

  return (
    <div className={cn("min-w-0", className)} role="group" aria-label={t("brandedDocumentSend.to")} data-ltr>
      <div className="overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-field)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] px-3 py-2">
          <span className="text-muted-foreground text-xs font-medium">
            {t("documentTo.selected", { count: String(selectedCount), total: String(total) })}
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(allSelected ? "" : build(options, extras))}
            className="text-primary rounded-md px-1.5 py-0.5 text-xs font-semibold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
          >
            {allSelected ? t("documentTo.clear") : t("documentTo.selectAll")}
          </button>
        </div>
        <ul className="divide-y divide-[var(--color-border-subtle)]">
          {options.map((address) => {
            const checked = isChecked(address);
            return (
              <li key={address}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={disabled}
                  onClick={() => toggle(address)}
                  className="flex min-h-11 w-full min-w-0 items-center gap-3 px-3 text-start transition hover:bg-black/[0.03] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex size-[18px] shrink-0 items-center justify-center rounded-[6px] border transition",
                      checked ? "border-primary bg-primary text-primary-foreground" : "border-[var(--color-border-subtle)] bg-card",
                    )}
                  >
                    {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
                  </span>
                  <span className={cn("min-w-0 flex-1 truncate text-sm transition", checked ? "text-foreground" : "text-muted-foreground")}>
                    {address}
                  </span>
                </button>
              </li>
            );
          })}
          {extras.map((address) => (
            <li key={address} className="flex min-h-11 min-w-0 items-center gap-3 ps-3 pe-1">
              <span
                aria-hidden="true"
                className="border-primary bg-primary text-primary-foreground inline-flex size-[18px] shrink-0 items-center justify-center rounded-[6px] border"
              >
                <Check className="size-3.5" strokeWidth={3} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{address}</span>
              <button
                type="button"
                aria-label={`${t("documentCc.remove")} ${address}`}
                disabled={disabled}
                onClick={() => removeExtra(address)}
                className="text-muted-foreground hover:text-foreground inline-flex size-9 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
          <li className="flex min-h-11 items-center gap-3 px-3">
            <Plus aria-hidden="true" className="text-muted-foreground size-[18px] shrink-0" />
            <input
              id={id}
              name="recipient-email-extra"
              type="email"
              autoComplete="off"
              inputMode="email"
              data-ltr
              value={draft}
              disabled={disabled}
              placeholder={t("documentTo.add")}
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addDraft();
                }
              }}
              onBlur={addDraft}
              className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            />
          </li>
        </ul>
      </div>
      {error ? <p className="text-destructive mt-1.5 text-xs">{error}</p> : null}
    </div>
  );
}
