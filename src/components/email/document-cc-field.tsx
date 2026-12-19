"use client";

import { useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { EmailChipInput } from "@/components/email-center/ui";
import { useI18n } from "@/components/language-provider";
import { isValidEmail, MAX_CC_ADDRESSES } from "@/lib/document-email/recipients";
import { cn } from "@/lib/utils";

/** Addresses in the list that are not valid emails. The dialog blocks Send while this is not empty. */
export function invalidCcEntries(cc: readonly string[]): string[] {
  return cc.filter((address) => !isValidEmail(address));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const keys = new Set(a.map((x) => x.trim().toLowerCase()));
  return b.every((x) => keys.has(x.trim().toLowerCase()));
}

/**
 * CC row for every dialog that emails an invoice or document. It opens pre-filled with the
 * company's default CC (Settings, Email). Edits apply to this email only; the saved default
 * never changes from here. With no default, it stays a small "Add CC" link until needed.
 */
export function DocumentCcField({
  value,
  defaultValue,
  onChange,
  disabled = false,
  className,
  id = "document-cc",
}: {
  value: string[];
  /** The company default CC, used for the helper text and the reset link. */
  defaultValue: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const invalid = invalidCcEntries(value);
  const edited = !sameList(value, defaultValue);
  const hasDefault = defaultValue.length > 0;

  if (value.length === 0 && !hasDefault && !expanded) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setExpanded(true)}
        className={cn(
          "inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-1 text-sm font-medium text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:min-h-8",
          className,
        )}
      >
        <Plus className="size-4" aria-hidden="true" />
        {t("documentCc.add")}
      </button>
    );
  }

  return (
    <div className={cn("min-w-0", className)}>
      <EmailChipInput
        id={id}
        label={t("documentCc.label")}
        value={value}
        onChange={onChange}
        placeholder={t("documentCc.placeholder")}
        helper={hasDefault ? t("documentCc.helperDefault") : t("documentCc.helperManual")}
        disabled={disabled}
        maxItems={MAX_CC_ADDRESSES}
        removeLabel={t("documentCc.remove")}
      />
      {invalid.length > 0 ? (
        <p role="alert" className="mt-1.5 text-xs text-destructive">
          {t("documentCc.invalid", { emails: invalid.slice(0, 3).join(", ") })}
        </p>
      ) : null}
      {hasDefault && edited ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...defaultValue])}
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg text-xs font-medium text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:min-h-8"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {t("documentCc.reset")}
        </button>
      ) : null}
    </div>
  );
}
