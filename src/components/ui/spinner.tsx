import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Compact member of the invoice-loading family. Parent controls own the status copy. */
export function Spinner({ className, "aria-label": label, ...props }: ComponentProps<"svg"> & { strokeWidth?: number }) {
  return (
    <svg
      data-slot="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" aria-hidden={label ? undefined : true} role={label ? "status" : undefined}
      aria-label={label} className={cn("invoice-spinner size-4 shrink-0", className)} {...props}
    >
      <path className="invoice-spinner-row" d="M5 6h14" />
      <path className="invoice-spinner-row" d="M5 12h10" />
      <path className="invoice-spinner-row" d="M5 18h14" />
    </svg>
  );
}
