"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function LineFbrToggle({
  expanded,
  onToggle,
  saleType,
  lineNumber,
}: {
  expanded: boolean;
  onToggle: () => void;
  saleType?: string;
  lineNumber: number;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.button
      type="button"
      onClick={onToggle}
      aria-label={`FBR fields line ${lineNumber}`}
      aria-expanded={expanded}
      title={saleType?.trim() ? `Sale type: ${saleType}` : "FBR tax fields for this line"}
      whileTap={reduceMotion ? undefined : { scale: 0.94 }}
      transition={{ type: "spring", stiffness: 520, damping: 30 }}
      className={cn(
        "flex h-7 w-full min-w-0 items-center justify-center gap-0 rounded-lg border border-[var(--color-control-border)] px-0.5 text-[10px] font-semibold tracking-wide outline-none transition-colors duration-200",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        expanded
          ? "border-primary bg-primary/10 text-primary shadow-sm"
          : "border-input bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/40 hover:text-foreground"
      )}
    >
      <span>FBR</span>
      <ChevronDownIcon
        className={cn(
          "size-3 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
          expanded && "rotate-180"
        )}
      />
    </motion.button>
  );
}
