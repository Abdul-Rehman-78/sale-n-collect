"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * One contact column in the client table: the first value with a count when there are more. Hovering it
 * (or tapping on touch) opens a popup listing every value, in the same style as the Pending Cash invoice count.
 */
export function PartyContactListCell({
  values,
  label,
  className,
}: {
  values: readonly string[];
  /** Column name, used in the popup heading and the accessible label. */
  label: string;
  className?: string;
}) {
  const clean = values.map((value) => value.trim()).filter(Boolean);
  if (clean.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  const [first, ...rest] = clean;

  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={120}
        closeDelay={150}
        render={
          <button
            type="button"
            aria-label={`${label}: ${clean.length} ${clean.length === 1 ? "entry" : "entries"}, show all`}
            className={cn(
              "inline-flex max-w-full items-center gap-1.5 rounded-md text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              className,
            )}
          />
        }
      >
        <span className="min-w-0 truncate">{first}</span>
        {rest.length > 0 ? (
          <span className="shrink-0 rounded-md bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">
            +{rest.length}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto min-w-64 max-w-[min(100vw-2rem,22rem)] gap-1 p-2"
        dir="ltr"
        lang="en"
      >
        <p className="px-2 pt-1 text-xs font-medium text-muted-foreground">
          {label} · {clean.length}
        </p>
        <ul className="flex flex-col">
          {clean.map((value) => (
            <li key={value} className="break-all rounded-md px-2 py-1.5 text-[13px] text-foreground">
              {value}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
