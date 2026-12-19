"use client";

import { PhoneOff } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

/** Red "Not on WhatsApp" pill shown when Meta reported the number cannot receive WhatsApp messages. */
export function NotOnWhatsAppBadge({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <span
      title={t("inbox.notOnWhatsAppHint")}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-red-500/10 font-semibold whitespace-nowrap text-red-700 dark:text-red-300",
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[10px]",
        className,
      )}
    >
      {t("inbox.notOnWhatsApp")}
    </span>
  );
}

/** Full explanation for the conversation details panel. */
export function NotOnWhatsAppNotice({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("rounded-xl border border-red-500/20 bg-red-500/10 p-2.5", className)} role="status">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-red-800 dark:text-red-200">
        <PhoneOff className="size-3.5 shrink-0" aria-hidden />
        {t("inbox.notOnWhatsApp")}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-foreground/85">{t("inbox.notOnWhatsAppHint")}</p>
    </div>
  );
}
