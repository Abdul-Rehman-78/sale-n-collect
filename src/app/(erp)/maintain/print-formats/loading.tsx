"use client";

import { useI18n } from "@/components/language-provider";
import { PrintFormatsWorkspaceSkeleton } from "@/components/maintain/print-formats-workspace-skeleton";

export default function Loading() {
  const { t } = useI18n();
  return <PrintFormatsWorkspaceSkeleton label={t("common.loadingWorkspace")} />;
}
