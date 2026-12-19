"use client";

import { Rocket } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export function LaunchingSoonBanner({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-[var(--color-lime)]/40 bg-[var(--color-lime)]/15 px-4 py-3",
        className
      )}
      role="status"
    >
      <Rocket className="mt-0.5 size-5 shrink-0 text-[var(--color-ink)]" strokeWidth={1.65} aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--color-ink)]">{t("launching.title")}</p>
        <p className="mt-0.5 text-sm text-[var(--color-muted-on-field)]">{t("launching.body")}</p>
      </div>
    </div>
  );
}

export function LaunchingSoonShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <LaunchingSoonBanner />
      <div className="pointer-events-none flex flex-col gap-6 select-none opacity-55">{children}</div>
    </div>
  );
}
