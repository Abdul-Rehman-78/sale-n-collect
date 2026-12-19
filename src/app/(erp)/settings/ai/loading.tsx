"use client";

import { useI18n } from "@/components/language-provider";
import { CompanyAiSettingsSkeleton } from "@/components/whatsapp/ai/company-ai-settings-skeleton";

export default function Loading() {
  const { t } = useI18n();
  return <CompanyAiSettingsSkeleton label={t("common.loadingWorkspace")} />;
}
