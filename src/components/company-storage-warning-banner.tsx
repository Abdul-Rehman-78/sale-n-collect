"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, HardDrive, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import type { StorageEnforcementMode, StorageLevel } from "@/lib/storage-quota/types";
import { cn } from "@/lib/utils";

function dismissStorageKey(tenantId: string) {
  return `jadeedx-storage-warn-dismissed:${tenantId}`;
}

export function CompanyStorageWarningBanner({
  tenantId,
  level,
  percentUsed,
  usedText,
  limitText,
  enforcement,
  usageHref = "/settings/company?tab=storage",
}: {
  tenantId: string;
  level: Exclude<StorageLevel, "ok">;
  percentUsed: number;
  usedText: string;
  limitText: string;
  enforcement: StorageEnforcementMode;
  usageHref?: string;
}) {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (level !== "warning") return;
    try {
      if (window.sessionStorage.getItem(dismissStorageKey(tenantId)) === "1") {
        setDismissed(true);
      }
    } catch {
      // Ignore private browsing sessionStorage restrictions.
    }
  }, [tenantId, level]);

  if (level === "warning" && dismissed) return null;

  const urgent = level === "critical" || level === "full";
  const message =
    level === "full"
      ? enforcement === "warn_only"
        ? t("storage.fullWarnOnlyBanner", { used: usedText, limit: limitText, percent: percentUsed })
        : t("storage.fullBanner", { used: usedText, limit: limitText, percent: percentUsed })
      : level === "critical"
        ? t("storage.criticalBanner", { used: usedText, limit: limitText, percent: percentUsed })
        : t("storage.warningBanner", { used: usedText, limit: limitText, percent: percentUsed });

  function handleDismiss() {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(dismissStorageKey(tenantId), "1");
    } catch {
      // Ignore.
    }
  }

  return (
    <div
      role={urgent ? "alert" : "status"}
      className={cn(
        "mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-3",
        urgent
          ? "border-destructive/40 bg-destructive/10 text-foreground"
          : "border-amber-300/80 bg-amber-50/90 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {urgent ? (
          <AlertTriangle className="size-5 shrink-0 text-destructive" aria-hidden />
        ) : (
          <HardDrive className="size-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
        )}
        <p className="text-sm leading-snug">{message}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={usageHref}
          className={cn(
            "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors md:min-h-10",
            urgent
              ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
              : "bg-amber-900 text-white hover:bg-amber-900/90 dark:bg-amber-300 dark:text-amber-950",
          )}
        >
          {t("storage.viewUsage")}
        </Link>
        {level === "warning" && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={t("storage.dismiss")}
            className="inline-flex size-11 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 md:size-10"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
