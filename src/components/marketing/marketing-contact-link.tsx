"use client";

import { ArrowUpRight } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export const MARKETING_WHATSAPP = "https://wa.me/923392003691";
export const MARKETING_EMAIL = "support@erp.salesandcollect.com";

export function MarketingContactLink({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <a href={MARKETING_WHATSAPP} target="_blank" rel="noopener noreferrer"
      className={cn("marketing-cta marketing-focus-ring", className)}>
      {t("landing.refresh.demo")}<ArrowUpRight size={18} aria-hidden />
    </a>
  );
}
