"use client";

import { usePathname } from "next/navigation";
import { useI18n } from "@/components/language-provider";
import { SkeletonListPage } from "@/components/loading/erp-skeletons";
import { PartyWorkspaceSkeleton } from "@/components/maintain/party-workspace-skeleton";

export default function Loading() {
  const pathname = usePathname();
  const { t } = useI18n();
  if (/\/maintain\/(clients|customers|vendors)\/?$/.test(pathname)) {
    return <PartyWorkspaceSkeleton label={t("common.loadingWorkspace")} vendor={/\/vendors\/?$/.test(pathname)} />;
  }
  return <SkeletonListPage label="Loading records" kpis={0} filters={2} columns={5} />;
}
