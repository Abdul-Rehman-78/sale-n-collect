"use client";

import { useState, useTransition } from "react";
import { AppLink as Link } from "@/components/loading/app-link";
import { useLoadingRouter } from "@/components/loading/loading-provider";
import { useI18n } from "@/components/language-provider";
import { ArrowUpRight, Building2, CalendarDays, HardDrive, MessageCircle, Printer } from "lucide-react";
import { CompanySettingsForm } from "@/components/company-settings-form";
import { CompanyWhatsAppCard } from "@/components/company/company-whatsapp-card";
import { CompanyFinancialYears } from "@/components/company/company-financial-years";
import { CompanyCollectionsFeedCard } from "@/components/company/company-collections-feed-card";
import { CompanyDocumentRules } from "@/components/company/company-document-rules";
import { CompanyStorageCard } from "@/components/company/company-storage-card";
import { CompanyWorkspaceSkeleton } from "@/components/company/company-workspace-skeleton";
import type { CompanyWorkspaceData } from "@/lib/company-workspace";
import { CompanyWorkspaceTabs } from "@/components/company/company-workspace-tabs";

/* eslint-disable-next-line @next/next/no-img-element -- tenant logo is a data URL */
const LogoImage = ({ src }: { src: string }) => <img src={src} alt="" className="size-full object-contain p-1" />;

export type CompanyTab = "details" | "accounting" | "whatsapp" | "storage";

const HREFS: Record<CompanyTab, string> = {
  details: "/settings/company",
  accounting: "/settings/company?tab=accounting",
  whatsapp: "/settings/company?tab=whatsapp",
  storage: "/settings/company?tab=storage",
};

export function CompanyWorkspace({ data, tab }: { data: CompanyWorkspaceData; tab: CompanyTab }) {
  const router = useLoadingRouter();
  const { t } = useI18n();
  const [pendingTab, setPendingTab] = useState<CompanyTab | null>(null);
  const [isPending, startTransition] = useTransition();

  function switchTab(id: CompanyTab) {
    if (id === tab) return;
    setPendingTab(id);
    startTransition(() => {
      router.push(HREFS[id], { feedback: "local" });
    });
  }

  if (isPending && pendingTab) {
    return <CompanyWorkspaceSkeleton label={t("common.loadingWorkspace")} tab={pendingTab} />;
  }

  const tabs = [
    ...(data.access.companyView ? [{ id: "details" as const, label: "Company", Icon: Building2 }] : []),
    ...(data.access.financialYearView || data.access.documentsView || data.access.collectionsView ? [{ id: "accounting" as const, label: "Accounting & documents", Icon: CalendarDays }] : []),
    ...(data.access.companyView && data.whatsapp ? [{ id: "whatsapp" as const, label: "WhatsApp", Icon: MessageCircle }] : []),
    ...(data.access.storageView && data.storage ? [{ id: "storage" as const, label: t("storage.tab"), Icon: HardDrive }] : []),
  ];
  const nav = <CompanyWorkspaceTabs tabs={tabs} activeTab={tab} onChange={(id) => switchTab(id as CompanyTab)} />;

  const compactHeader = <header className="flex min-w-0 items-center gap-4 px-1">
    <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[18px] border border-[var(--color-border-subtle)] bg-white">
      {data.logoUrl ? <LogoImage src={data.logoUrl} /> : <Building2 className="size-6 text-muted-foreground" strokeWidth={1.5} />}
    </span>
    <h1 className="min-w-0 break-words text-2xl font-semibold leading-tight tracking-tight">{data.companyName}</h1>
  </header>;

  return <div className="mx-auto flex w-full min-w-0 max-w-[80rem] flex-col gap-4" style={{ zoom: 0.9 }}>
    <div id={`company-panel-${tab}`} role="tabpanel" aria-labelledby={`company-tab-${tab}`} className="flex min-w-0 flex-col gap-4">
      {tab === "details" && data.company && <CompanySettingsForm initial={data.company} initialBankAccounts={data.bankAccounts} canEdit={data.access.companyUpdate} companyName={data.companyName} logoUrl={data.logoUrl} nav={nav} />}
      {tab === "accounting" && <>
        {compactHeader}{nav}
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {data.access.financialYearView && <CompanyFinancialYears years={data.years} canEdit={data.access.financialYearUpdate} />}
          {data.access.collectionsView && data.collectionsFeed && <CompanyCollectionsFeedCard initial={data.collectionsFeed} canEdit={data.access.collectionsUpdate} />}
        </div>
        {data.access.documentsView && <CompanyDocumentRules />}
      </>}
      {tab === "whatsapp" && data.whatsapp && <>
        {compactHeader}{nav}
        <CompanyWhatsAppCard tenantId={data.tenantId} initial={data.whatsapp} messageTemplates={data.messageTemplates} companyName={data.companyName} />
      </>}
      {tab === "storage" && data.storage && <>
        {compactHeader}{nav}
        <CompanyStorageCard storage={data.storage} />
      </>}
    </div>
    {data.access.printFormatsView && tab === "details" && (
      <nav aria-label="Related company settings">
        <Link href="/maintain/print-formats" className="flex min-h-[4.5rem] items-center gap-3.5 rounded-[var(--radius-card)] bg-card px-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60"><Printer className="size-5" strokeWidth={1.6} /></span>
          <span className="flex-1 text-[15px] font-semibold">Print formats</span>
          <ArrowUpRight className="size-5 text-muted-foreground" />
        </Link>
      </nav>
    )}
  </div>;
}
