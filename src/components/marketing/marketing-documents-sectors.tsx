"use client";

import {
  Briefcase,
  Factory,
  Globe2,
  Package,
  Ship,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";

const SECTOR_ITEMS: {
  id: string;
  icon: LucideIcon;
  labelKey: MessageKey;
}[] = [
  { id: "manufacturer", icon: Factory, labelKey: "landing.sector.manufacturer" },
  { id: "importer", icon: Ship, labelKey: "landing.sector.importer" },
  { id: "exporter", icon: Globe2, labelKey: "landing.sector.exporter" },
  { id: "distributor", icon: Truck, labelKey: "landing.sector.distributor" },
  { id: "wholesaler", icon: Package, labelKey: "landing.sector.wholesaler" },
  { id: "retailer", icon: Store, labelKey: "landing.sector.retailer" },
  { id: "serviceProvider", icon: Briefcase, labelKey: "landing.sector.serviceProvider" },
];

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function MarketingDocumentsSectors({ className }: { className?: string }) {
  const { t } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const indexRef = useRef(0);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const interval = window.setInterval(() => {
      indexRef.current = (indexRef.current + 1) % SECTOR_ITEMS.length;
      setActiveIndex(indexRef.current);
    }, 2600);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <article
      data-animate="rise"
      className={cn(
        "marketing-card marketing-docs-sectors flex h-full flex-col bg-[var(--m-lavender)] p-6 md:p-8",
        className,
      )}
    >
      <h3 className="text-lg font-semibold text-[var(--m-ink)]">{t("landing.docs.sectorsTitle")}</h3>
      <p className="marketing-body marketing-muted mt-2 text-pretty">{t("landing.docs.sectorsIntro")}</p>

      <ul className="mt-6 flex flex-col gap-2" aria-label={t("landing.docs.sectorsTitle")}>
        {SECTOR_ITEMS.map((sector, index) => {
          const active = index === activeIndex;
          const Icon = sector.icon;
          return (
            <li key={sector.id}>
              <div
                className={cn(
                  "marketing-docs-sector-row flex min-h-11 items-center gap-3 rounded-2xl border px-3 py-2.5 transition-[background-color,border-color,box-shadow] duration-300",
                  active
                    ? "border-[var(--m-forest)]/20 bg-[var(--m-white)] shadow-[0_8px_24px_rgb(39_75_63_/8%)]"
                    : "border-transparent bg-[var(--m-white)]/45",
                )}
                aria-current={active ? "true" : undefined}
              >
                <span
                  className={cn(
                    "marketing-docs-sector-check flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors duration-300",
                    active
                      ? "border-[var(--m-forest)] bg-[var(--m-forest)] text-[var(--m-on-forest)]"
                      : "border-[var(--m-border)] bg-[var(--m-white)] text-transparent",
                  )}
                  aria-hidden
                >
                  <svg viewBox="0 0 12 10" className="size-3" fill="none">
                    <path
                      d="M1 5.2 4.1 8.3 11 1.4"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    active ? "text-[var(--m-forest)]" : "text-[var(--m-muted)]",
                  )}
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span
                  className={cn(
                    "text-sm font-medium transition-colors duration-300",
                    active ? "text-[var(--m-forest)]" : "text-[var(--m-ink)]",
                  )}
                >
                  {t(sector.labelKey)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="marketing-body mt-5 text-sm text-[var(--m-ink)] text-pretty">
        {t("landing.docs.sectorsFootnote")}
      </p>
    </article>
  );
}
