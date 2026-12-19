"use client";

import { useI18n } from "@/components/language-provider";
import { LanguageSettingsSkeleton } from "@/components/language-settings-skeleton";

export default function Loading() {
  const { t } = useI18n();
  return <LanguageSettingsSkeleton label={t("common.loadingWorkspace")} />;
}
