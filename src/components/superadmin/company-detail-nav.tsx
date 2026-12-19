"use client";

import Link from "next/link";
import {
  COMPANY_TABS,
  companyTabHref,
  type CompanyTabId,
} from "@/lib/superadmin-nav";
import { cn } from "@/lib/utils";

/** Underline tab bar for the company detail hero. Scrolls sideways instead of clipping. */
export function CompanyDetailNav({
  tenantId,
  activeTab,
  onSelectTab,
  className,
}: {
  tenantId: string;
  activeTab: CompanyTabId;
  onSelectTab?: (tab: CompanyTabId) => void;
  className?: string;
}) {
  return (
    <nav
      className={cn(
        "scrollbar-hide -mx-5 flex gap-0.5 overflow-x-auto border-t border-[var(--color-border-subtle)] px-3 sm:-mx-7 sm:px-5",
        className,
      )}
      aria-label="Company sections"
    >
      {COMPANY_TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <Link
            key={tab.id}
            href={companyTabHref(tenantId, tab.id)}
            prefetch={false}
            scroll={false}
            aria-current={isActive ? "page" : undefined}
            onNavigate={(event) => {
              if (!onSelectTab) return;
              event.preventDefault();
              onSelectTab(tab.id);
            }}
            className={cn(
              "inline-flex h-12 shrink-0 items-center whitespace-nowrap border-b-[3px] px-3.5 text-sm transition-colors sm:h-[52px]",
              isActive
                ? "border-[var(--color-forest)] font-semibold text-foreground"
                : "border-transparent font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
