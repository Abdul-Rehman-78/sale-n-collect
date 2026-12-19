"use client";

import { SkeletonFormPage, SkeletonListPage } from "@/components/loading/erp-skeletons";
import { SuperadminAnalyticsSkeleton } from "@/components/superadmin/analytics/superadmin-analytics-skeleton";
import { CompanyDetailPageSkeleton } from "@/components/superadmin/company-detail-tab-skeleton";
import { EmailPageSkeleton } from "@/components/superadmin/email-center/email-page-skeleton";
import { LlmSettingsSkeleton } from "@/components/superadmin/llm/llm-settings-skeleton";
import { SuperadminCompaniesSkeleton } from "@/components/superadmin/superadmin-companies-skeleton";

export function SuperadminRouteSkeleton({ pathname }: { pathname: string }) {
  const normalized = pathname.replace(/\/$/, "") || "/";
  if (normalized === "/superadmin/companies") {
    return <SuperadminCompaniesSkeleton />;
  }
  if (normalized.startsWith("/superadmin/companies/")) {
    return <CompanyDetailPageSkeleton />;
  }
  if (normalized === "/superadmin/analytics") {
    return <SuperadminAnalyticsSkeleton tab="storage" />;
  }
  if (normalized === "/superadmin/settings/ai") {
    return <LlmSettingsSkeleton variant="platform" />;
  }
  if (normalized === "/superadmin/settings/email") {
    return <EmailPageSkeleton tab="platform" orgSelected={false} />;
  }
  if (normalized === "/superadmin/settings" || normalized === "/superadmin/profile") {
    return <SkeletonFormPage label="Loading settings" sections={2} fields={4} />;
  }
  return <SkeletonListPage label="Loading" kpis={0} filters={2} columns={5} />;
}
