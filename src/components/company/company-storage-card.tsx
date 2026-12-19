"use client";

import { AlertTriangle, Database, Files, HardDrive } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { formatStorageBytes, formatStorageMb } from "@/lib/storage-quota/evaluate";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";
import { cn } from "@/lib/utils";

function barTone(level: CompanyStorageSummary["level"]) {
  switch (level) {
    case "full":
    case "critical":
      return "bg-destructive";
    case "warning":
      return "bg-amber-500";
    default:
      return "bg-emerald-600 dark:bg-emerald-500";
  }
}

export function CompanyStorageCard({ storage }: { storage: CompanyStorageSummary }) {
  const { t } = useI18n();
  const usedText = formatStorageBytes(storage.totalBytes);
  const limitText =
    storage.effectiveLimitBytes !== null ? formatStorageBytes(storage.effectiveLimitBytes) : t("storage.unlimited");
  const barPercent = storage.percentUsed === null ? 0 : Math.min(100, storage.percentUsed);
  const showWarning = storage.level !== "ok" && storage.effectiveLimitBytes !== null;

  const categories = [
    { key: "uploads", label: t("storage.catUploads"), bytes: storage.breakdown.documentUploadsBytes },
    { key: "whatsapp", label: t("storage.catWhatsapp"), bytes: storage.breakdown.whatsappMediaBytes },
    { key: "mailbox", label: t("storage.catMailbox"), bytes: storage.breakdown.mailboxFilesBytes },
    { key: "knowledge", label: t("storage.catKnowledge"), bytes: storage.breakdown.knowledgeBaseBytes },
    { key: "logos", label: t("storage.catLogos"), bytes: storage.breakdown.brandingLogoBytes },
    { key: "database", label: t("storage.catDatabase"), bytes: storage.breakdown.databaseRecordsBytes },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section className="flex flex-col gap-5 rounded-[var(--radius-card)] bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60">
              <HardDrive className="size-5 text-[var(--color-ink)]" strokeWidth={1.6} aria-hidden />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-foreground">{t("storage.title")}</h2>
              <p className="text-sm text-muted-foreground">{t("storage.subtitle")}</p>
            </div>
          </div>

          <div className="rounded-full bg-[var(--color-field)] px-3.5 py-1.5 text-xs font-semibold text-foreground">
            {t("storage.planLabel")}: {storage.planName ? `${storage.planName} · ` : ""}
            {storage.effectiveLimitMb === null ? t("storage.unlimited") : formatStorageMb(storage.effectiveLimitMb)}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 rounded-2xl bg-[var(--color-field)] p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
            <p className="text-lg font-bold text-foreground sm:text-xl">
              {storage.effectiveLimitBytes !== null && storage.percentUsed !== null
                ? t("storage.usedOfLimit", {
                    used: usedText,
                    limit: limitText,
                    percent: storage.percentUsed,
                  })
                : t("storage.usedUnlimited", { used: usedText })}
            </p>
          </div>

          {storage.effectiveLimitBytes !== null && (
            <div className="h-3 w-full overflow-hidden rounded-full bg-card">
              <div
                className={cn("h-full rounded-full transition-all", barTone(storage.level))}
                style={{ width: `${Math.max(barPercent, storage.totalBytes > 0 ? 2 : 0)}%` }}
              />
            </div>
          )}

          <div className="mt-1 grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-xl bg-card px-3.5 py-2.5">
              <Files className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 text-xs">
                <p className="text-muted-foreground">{t("storage.filesTotal")}</p>
                <p className="font-semibold text-foreground tabular-nums">
                  {formatStorageBytes(storage.fileBytes)} ({storage.fileCount.toLocaleString()})
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-card px-3.5 py-2.5">
              <Database className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 text-xs">
                <p className="text-muted-foreground">{t("storage.databaseTotal")}</p>
                <p className="font-semibold text-foreground tabular-nums">
                  {formatStorageBytes(storage.dbBytes)} ({storage.dbRowCount.toLocaleString()})
                </p>
              </div>
            </div>
          </div>
        </div>

        {showWarning && (
          <div
            className={cn(
              "flex items-start gap-3 rounded-2xl border px-4 py-3.5",
              storage.level === "warning"
                ? "border-amber-300/80 bg-amber-50/90 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100"
                : "border-destructive/40 bg-destructive/10 text-foreground",
            )}
          >
            <AlertTriangle
              className={cn(
                "mt-0.5 size-5 shrink-0",
                storage.level === "warning" ? "text-amber-700 dark:text-amber-300" : "text-destructive",
              )}
              aria-hidden
            />
            <div className="text-sm">
              <p className="font-semibold">{t("storage.contactAdminTitle")}</p>
              <p className="mt-0.5 text-muted-foreground">{t("storage.contactAdminHint")}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => {
            const share = storage.totalBytes > 0 ? Math.round((cat.bytes / storage.totalBytes) * 100) : 0;
            return (
              <div
                key={cat.key}
                className="flex flex-col gap-2 rounded-2xl border border-[var(--color-border-subtle)] p-4"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-muted-foreground">{cat.label}</span>
                  <span className="tabular-nums text-muted-foreground">{share}%</span>
                </div>
                <p className="text-base font-semibold text-foreground tabular-nums">
                  {formatStorageBytes(cat.bytes)}
                </p>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[var(--color-forest)]"
                    style={{ width: `${Math.max(share, cat.bytes > 0 ? 3 : 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
