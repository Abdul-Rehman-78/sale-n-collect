"use client";

import { DEFAULT_LINE_UOM, normalizeUomCode } from "@/lib/documents";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { cn } from "@/lib/utils";

type UomOption = { code: string; label: string };

export function LineUomSelect({
  value,
  options,
  onChange,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  options: UomOption[];
  onChange: (code: string) => void;
  className?: string;
  "aria-label"?: string;
}) {
  const code = normalizeUomCode(value || DEFAULT_LINE_UOM);

  return (
    <ErpDropdown
      value={code}
      size="sm"
      truncateLabel
      matchTriggerWidth
      aria-label={ariaLabel}
      className={cn(
        "min-w-0 !h-7 !min-h-7 !rounded-lg !border !border-[var(--color-control-border)] !px-1 !py-0 !shadow-none !gap-0",
        "[&>.erp-dropdown-label]:whitespace-nowrap [&>.erp-dropdown-label]:text-start",
        className
      )}
      options={options.map((u) => ({ value: u.code, label: u.label }))}
      onChange={onChange}
    />
  );
}
