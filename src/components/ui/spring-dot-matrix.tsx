"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export function SpringDotMatrix({ className, compact = false }: { className?: string; compact?: boolean }) {
  const reduceMotion = useReducedMotion();
  const dot = compact ? "size-1.5" : "size-2";
  const gap = compact ? "gap-1.5" : "gap-2.5";

  return (
    <div className={cn("grid grid-cols-3", gap, className)} aria-hidden>
      {Array.from({ length: 9 }).map((_, i) => (
        <motion.div
          key={i}
          className={cn(dot, "rounded-full bg-[var(--color-chart-sales)] dark:bg-[var(--color-lime-strong)]")}
          animate={reduceMotion ? undefined : { scale: [1, 0.45, 1], opacity: [0.85, 1, 0.85] }}
          transition={
            reduceMotion
              ? undefined
              : {
                  duration: 1.4,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: (Math.floor(i / 3) + (i % 3)) * 0.12,
                }
          }
        />
      ))}
    </div>
  );
}

export default SpringDotMatrix;
