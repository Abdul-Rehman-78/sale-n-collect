"use client";

import { useEffect, useState } from "react";
import { SpringDotMatrix } from "@/components/ui/spring-dot-matrix";
import { useI18n } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";

const PHASE_KEYS: MessageKey[] = [
  "instructions.purchase.importPhase.reading",
  "instructions.purchase.importPhase.extracting",
  "instructions.purchase.importPhase.lines",
  "instructions.purchase.importPhase.almost",
  "instructions.purchase.importPhase.finishing",
];

const SALE_PHASE_KEYS: MessageKey[] = [
  "instructions.purchase.importPhase.reading",
  "instructions.sales.importPhase.extracting",
  "instructions.purchase.importPhase.lines",
  "instructions.purchase.importPhase.almost",
  "instructions.purchase.importPhase.finishing",
];

const PHASE_MS = 2600;

export function PurchaseImportExtractStatusRow({ active, module = "purchase" }: { active: boolean; module?: "purchase" | "sale" }) {
  const { t } = useI18n();
  const [phase, setPhase] = useState(0);
  const phaseKeys = module === "sale" ? SALE_PHASE_KEYS : PHASE_KEYS;

  useEffect(() => {
    if (!active) {
      setPhase(0);
      return;
    }
    const tick = window.setInterval(() => {
      setPhase((current) => (current + 1) % phaseKeys.length);
    }, PHASE_MS);
    return () => window.clearInterval(tick);
  }, [active, phaseKeys.length]);

  if (!active) return null;

  return (
    <div className="flex min-h-11 w-full items-center justify-center px-2 py-0.5" role="status" aria-live="polite" aria-busy="true">
      <div
        className={cn(
          "inline-flex max-w-full items-center gap-2.5 rounded-full",
          "bg-[color-mix(in_oklab,var(--color-chart-sales)_10%,var(--card))]",
          "px-4 py-2.5 ring-1 ring-[color-mix(in_oklab,var(--color-chart-sales)_18%,transparent)]",
        )}
      >
        <p className="text-sm font-medium text-[var(--color-ink)] motion-safe:transition-opacity motion-safe:duration-300">
          {t(phaseKeys[phase])}
        </p>
        <SpringDotMatrix compact className="shrink-0 translate-y-px opacity-95" />
      </div>
    </div>
  );
}
