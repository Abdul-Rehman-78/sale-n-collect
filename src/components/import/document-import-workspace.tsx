"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { documentImportTabs } from "@/components/import/document-import-meta";
import { DocumentImportWizard } from "@/components/import/document-import-wizard";
import { ImportHeaderTabs } from "@/components/import/import-header-tabs";
import { EnglishOnlyContent } from "@/components/language-provider";
import { PurchaseImportList } from "@/components/purchase-import-list";
import { PurchaseImportSetup } from "@/components/purchase-import-setup";
import { useDocumentImportJob } from "@/components/sales-import/document-import-job";
import type { DocumentImportType, ImportModule } from "@/lib/purchase-import/constants";
import type { PurchaseDocumentImportSummary } from "@/types/database";

export function DocumentImportWorkspace({
  module,
  initialTab,
  rows,
  setup,
  canUpload,
}: {
  module: ImportModule;
  initialTab: DocumentImportType;
  rows: PurchaseDocumentImportSummary[];
  setup: { ready: boolean; message: string };
  canUpload: boolean;
}) {
  const tabs = useMemo(() => documentImportTabs(module), [module]);
  const defaultTab = tabs[0]!.id;
  const job = useDocumentImportJob();
  const mine = job && job.module === module ? job : null;
  const running = Boolean(mine && (mine.phase === "extracting" || mine.phase === "making"));

  const resolveTab = useCallback(
    (candidate: string | null | undefined): DocumentImportType => {
      if (candidate && tabs.some((tab) => tab.id === candidate)) {
        return candidate as DocumentImportType;
      }
      return defaultTab;
    },
    [defaultTab, tabs],
  );

  const [activeTab, setActiveTab] = useState<DocumentImportType>(() => resolveTab(initialTab));

  useEffect(() => {
    setActiveTab(resolveTab(initialTab));
  }, [initialTab, resolveTab]);

  useEffect(() => {
    if (!mine?.documentType) return;
    if (running || mine.kind === "sheet") {
      setActiveTab(resolveTab(mine.documentType));
    }
  }, [mine?.documentType, mine?.id, mine?.kind, resolveTab, running]);

  useEffect(() => {
    const syncFromHistory = () => {
      const url = new URL(window.location.href);
      setActiveTab(resolveTab(url.searchParams.get("tab")));
    };
    window.addEventListener("popstate", syncFromHistory);
    return () => window.removeEventListener("popstate", syncFromHistory);
  }, [resolveTab]);

  const selectTab = useCallback(
    (next: DocumentImportType) => {
      if (running) return;
      const resolved = resolveTab(next);
      setActiveTab(resolved);
      const url = new URL(window.location.href);
      url.searchParams.set("tab", resolved);
      window.history.pushState({ documentImportTab: resolved }, "", `${url.pathname}${url.search}${url.hash}`);
    },
    [resolveTab, running],
  );

  const activeMeta = useMemo(
    () => tabs.find((tab) => tab.id === activeTab) ?? tabs[0]!,
    [tabs, activeTab],
  );

  const isPurchase = module === "purchase";

  return (
    <EnglishOnlyContent>
      <div className="erp-english-only-pane w-full space-y-5 md:space-y-6" dir="ltr" lang="en">
        <ImportHeaderTabs
          tabs={tabs}
          activeTab={activeMeta.id}
          onChange={selectTab}
          ariaLabel={isPurchase ? "Purchase import document type" : "Sales import document type"}
          idPrefix={isPurchase ? "purchase-import" : "sales-import"}
          disabled={running}
        />

        {!setup.ready ? <PurchaseImportSetup message={setup.message} module={module} /> : null}
        {!canUpload ? (
          <p className="text-sm text-muted-foreground">
            You have view access. Ask your company admin for permission to upload files.
          </p>
        ) : null}

        <div
          role="tabpanel"
          id={`${isPurchase ? "purchase-import" : "sales-import"}-panel-${activeMeta.id}`}
          aria-labelledby={`${isPurchase ? "purchase-import" : "sales-import"}-tab-${activeMeta.id}`}
        >
          <DocumentImportWizard
            key={activeMeta.id}
            module={module}
            tab={activeMeta}
            disabled={!setup.ready || !canUpload}
          />
        </div>

        <PurchaseImportList rows={rows} canRetry={canUpload} module={module} />
      </div>
    </EnglishOnlyContent>
  );
}
