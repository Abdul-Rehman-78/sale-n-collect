import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function InvoiceLoadingMark({ className, ...props }: ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 56 64" fill="none" aria-hidden="true" className={cn("invoice-loading-mark", className)} {...props}>
      <path className="invoice-loading-paper" d="M12 3h23l12 12v42a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Z" />
      <path className="invoice-loading-outline" d="M35 3v9a3 3 0 0 0 3 3h9M16 15h10" />
      <g className="invoice-loading-rows" strokeLinecap="round">
        <path d="M16 27h15m7 0h1" />
        <path d="M16 34h12m10 0h1" />
        <path d="M16 41h17m5 0h1" />
      </g>
      <path className="invoice-loading-outline" d="M16 48h23m-10 6h10" strokeLinecap="round" />
      <path className="invoice-loading-scan" d="M12 0h31" strokeLinecap="round" />
    </svg>
  );
}
