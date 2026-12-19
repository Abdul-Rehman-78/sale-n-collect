"use client";

import { useSearchParams } from "next/navigation";
import { useI18n } from "@/components/language-provider";
import type { CompanyTab } from "@/components/company/company-workspace";
import { CompanyWorkspaceSkeleton } from "@/components/company/company-workspace-skeleton";

export default function Loading() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const rawTab = searchParams.get("tab");
  const tab: CompanyTab =
    rawTab === "accounting"
      ? "accounting"
      : rawTab === "whatsapp"
        ? "whatsapp"
        : rawTab === "storage"
          ? "storage"
          : "details";
  return <CompanyWorkspaceSkeleton label={t("common.loadingWorkspace")} tab={tab} />;
}
