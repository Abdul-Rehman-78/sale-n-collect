"use client";

import { parentSendChoice, type ParentChoiceRow } from "@/lib/collections/parent-routing";
import { ERP_FORM_CHOICE_OFF, ERP_FORM_CHOICE_ON, ERP_FORM_FOCUS_RING, ERP_FORM_LABEL } from "@/components/ui/erp-form-dialog";
import { cn } from "@/lib/utils";

function parentHint(choice: ReturnType<typeof parentSendChoice>) {
  if (choice.ok) return choice.parentName;
  const body = choice.reason.replace(/^Parent number is unavailable because /i, "").replace(/\.$/, "");
  return body.charAt(0).toUpperCase() + body.slice(1);
}

export function DestinationChoice({
  rows,
  destination,
  onChange,
  name,
  compact = false,
}: {
  rows: readonly ParentChoiceRow[];
  destination: "parent" | "member";
  onChange: (value: "parent" | "member") => void;
  name: string;
  /** Compact inline layout for sticky table selection bars. */
  compact?: boolean;
}) {
  const choice = parentSendChoice(rows);
  const labelId = `${name}-label`;
  if (compact) {
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">
        <p id={labelId} className="shrink-0 text-xs font-medium text-muted-foreground">Send to</p>
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          className="grid min-w-0 flex-1 grid-cols-1 gap-1 rounded-[11px] bg-card/65 p-1 ring-1 ring-[var(--color-border-subtle)]/70 sm:inline-grid sm:flex-none sm:grid-cols-2 dark:bg-card/30"
        >
          <Choice
            compact
            checked={destination === "member"}
            hint="Their own WhatsApp"
            onSelect={() => onChange("member")}
            title="Each member"
          />
          <Choice
            compact
            checked={destination === "parent"}
            disabled={!choice.ok}
            hint={parentHint(choice)}
            onSelect={() => onChange("parent")}
            title="Parent number"
            unavailable={choice.ok ? undefined : choice.reason}
          />
        </div>
      </div>
    );
  }
  return (
    <div className="min-w-0 flex-1">
      <p id={labelId} className={ERP_FORM_LABEL}>Send to</p>
      <div role="radiogroup" aria-labelledby={labelId} className="grid max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Choice
          checked={destination === "member"}
          hint="Their own WhatsApp"
          onSelect={() => onChange("member")}
          title="Each member's number"
        />
        <Choice
          checked={destination === "parent"}
          disabled={!choice.ok}
          hint={parentHint(choice)}
          onSelect={() => onChange("parent")}
          title="Parent number"
          unavailable={choice.ok ? undefined : choice.reason}
        />
      </div>
    </div>
  );
}

function Choice({
  title,
  hint,
  checked,
  disabled = false,
  unavailable,
  compact = false,
  onSelect,
}: {
  title: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  unavailable?: string;
  compact?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      title={unavailable}
      onClick={onSelect}
      className={cn(
        "flex cursor-pointer flex-col justify-center transition-colors duration-150 motion-reduce:transition-none",
        compact ? "items-center text-center" : "items-start text-left",
        compact
          ? "min-h-11 rounded-[8px] px-3.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          : cn("min-h-[56px] rounded-[14px] border px-4 py-2.5", ERP_FORM_FOCUS_RING),
        compact
          ? checked ? "bg-[var(--color-lime)] text-[var(--color-ink-solid)]" : "text-foreground hover:bg-card/60"
          : checked ? cn("text-[var(--color-forest)] dark:text-foreground", ERP_FORM_CHOICE_ON) : ERP_FORM_CHOICE_OFF,
        disabled && "cursor-not-allowed text-muted-foreground opacity-75 hover:bg-transparent",
      )}
    >
      <span className={cn("leading-tight", compact ? "text-sm font-semibold" : "text-sm font-semibold")}>{title}</span>
      <span className={cn(
        "mt-0.5 leading-tight",
        compact ? "line-clamp-1 text-xs" : "text-xs leading-snug",
        compact && checked ? "text-[var(--color-ink-solid)]/75" : "text-muted-foreground",
      )}>
        {hint}
      </span>
    </button>
  );
}
