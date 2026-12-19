"use client";

import { useSearchParams } from "next/navigation";
import { CompanyUsagePageSkeleton } from "@/components/company-usage/company-usage-skeleton";

export default function CompanyUsageLoading() {
  const searchParams = useSearchParams();
  const isActivity = searchParams.get("tab") === "activity";
  return <CompanyUsagePageSkeleton tab={isActivity ? "activity" : "storage"} />;
}
