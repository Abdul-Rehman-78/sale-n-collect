"use client";

import { AccessControlSkeleton } from "@/components/access-control/access-control-skeleton";
import { DashboardGridSkeleton } from "@/components/dashboard/widget-skeletons";
import { BankStatementsSkeleton } from "@/components/collections/bank-statements/bank-statements-skeleton";
import { BillingPageSkeleton } from "@/components/collections/billing-skeletons";
import { CollectionParentsWorkspaceSkeleton } from "@/components/collections/collection-parents-workspace-skeleton";
import { CollectionQuotationWorkspaceSkeleton } from "@/components/collections/collection-quotation-workspace-skeleton";
import { CollectionsBoardSkeleton } from "@/components/collections/collections-board-skeleton";
import {
  CollectionsImportPageSkeleton,
  CollectionsReceivablesPageSkeleton,
  CollectionsTemplatesPageSkeleton,
} from "@/components/collections/collections-page-skeletons";
import { RecurringInvoicingSkeleton } from "@/components/collections/recurring/recurring-invoicing-skeleton";
import { WhatsAppBillingRouteLoading } from "@/components/collections/whatsapp-billing-route-loading";
import { CompanyWorkspaceSkeleton } from "@/components/company/company-workspace-skeleton";
import { CompanyUsagePageSkeleton } from "@/components/company-usage/company-usage-skeleton";
import { EmailSettingsSkeleton } from "@/components/email-center/org/email-settings-skeletons";
import { InventoryCsvImportSkeleton } from "@/components/import/inventory-csv-import-skeleton";
import { InsightsHubSkeleton } from "@/components/insights-hub/insights-hub-skeleton";
import { useI18n } from "@/components/language-provider";
import { LanguageSettingsSkeleton } from "@/components/language-settings-skeleton";
import { InventoryWorkspaceSkeleton, ItemsWorkspaceSkeleton } from "@/components/loading/catalog-skeletons";
import { SkeletonDocumentList, SkeletonQuotationList } from "@/components/loading/docs-list-skeletons";
import {
  SkeletonApprovalDetail,
  SkeletonApprovalsList,
  SkeletonEditor,
  SkeletonFormPage,
  SkeletonInvoiceRecord,
  SkeletonListPage,
  SkeletonQuotationEditor,
} from "@/components/loading/erp-skeletons";
import { EmailInboxSkeletonView, WhatsAppInboxSkeletonView } from "@/components/loading/inbox-skeletons";
import { AccountsWorkspaceSkeleton } from "@/components/maintain/accounts-workspace-skeleton";
import { PartyWorkspaceSkeleton } from "@/components/maintain/party-workspace-skeleton";
import { PrintFormatsWorkspaceSkeleton } from "@/components/maintain/print-formats-workspace-skeleton";
import { SuperadminCompaniesSkeleton } from "@/components/superadmin/superadmin-companies-skeleton";
import { CompanyUsersPageSkeleton } from "@/components/users/company-users-skeleton";
import { CompanyAiSettingsSkeleton } from "@/components/whatsapp/ai/company-ai-settings-skeleton";
import "@/components/mailbox/workspace.css";

/**
 * Mirrors each ERP route's exact `loading.tsx` skeleton so clicking a sidebar link
 * shows the real target skeleton immediately with zero skeleton swap on commit.
 */
export function ErpRouteSkeleton({ pathname }: { pathname: string }) {
  const { t } = useI18n();
  const normalized = pathname.replace(/\/$/, "") || "/";

  if (normalized === "/") {
    return <DashboardGridSkeleton />;
  }
  if (normalized === "/ai") {
    return <InsightsHubSkeleton />;
  }
  if (normalized === "/approvals/fiscalize") {
    return <SkeletonApprovalsList />;
  }
  if (normalized.startsWith("/approvals/fiscalize/")) {
    return <SkeletonApprovalDetail />;
  }
  if (normalized === "/whatsapp/inbox") {
    return <WhatsAppInboxSkeletonView selection={null} />;
  }
  if (normalized === "/email/inbox") {
    return <EmailInboxSkeletonView selection={null} />;
  }

  // Sales & purchases documents
  if (normalized === "/docs/sale_quotation") {
    return <SkeletonQuotationList />;
  }
  if (normalized === "/docs/sale_quotation/new") {
    return <SkeletonQuotationEditor label="Loading new quotation" />;
  }
  if (/^\/docs\/[^/]+\/new$/.test(normalized)) {
    return <SkeletonEditor label="Loading new document" showTypeTabs />;
  }
  if (/^\/docs\/[^/]+\/[^/]+$/.test(normalized)) {
    return <SkeletonInvoiceRecord />;
  }
  if (normalized === "/docs/sale_invoice") {
    return <SkeletonDocumentList fiscalize />;
  }
  if (/^\/docs\/[^/]+$/.test(normalized)) {
    return <SkeletonDocumentList />;
  }
  if (normalized === "/sales/import") {
    return <InventoryCsvImportSkeleton label="Loading sales import" />;
  }
  if (normalized === "/purchases/import") {
    return <InventoryCsvImportSkeleton label="Loading purchase import" />;
  }
  if (/^\/(sales|purchases)\/import\/[^/]+$/.test(normalized)) {
    return <SkeletonFormPage label="Loading import review" sections={2} fields={4} aside />;
  }

  // Inventory & catalog
  if (normalized === "/add-inventory" || normalized === "/add-inventory/view") {
    return <InventoryWorkspaceSkeleton />;
  }
  if (normalized === "/add-inventory/add") {
    return <SkeletonListPage label="Loading quick entry" kpis={0} filters={1} columns={6} />;
  }
  if (normalized === "/add-inventory/csv-import") {
    return <InventoryCsvImportSkeleton />;
  }
  if (normalized === "/maintain/items") {
    return <ItemsWorkspaceSkeleton />;
  }
  if (normalized === "/maintain/items/bulk") {
    return <SkeletonListPage label="Loading bulk items" kpis={0} filters={1} columns={6} />;
  }

  // Collections
  if (normalized === "/collections/receivables") {
    return <CollectionsReceivablesPageSkeleton />;
  }
  if (normalized === "/collections/board") {
    return <CollectionsBoardSkeleton />;
  }
  if (normalized === "/collections/quotations") {
    return <CollectionQuotationWorkspaceSkeleton />;
  }
  if (normalized === "/collections/parents") {
    return <CollectionParentsWorkspaceSkeleton />;
  }
  if (normalized === "/collections/recurring") {
    return <RecurringInvoicingSkeleton label="Loading recurring invoicing" />;
  }
  if (normalized === "/collections/whatsapp") {
    return <WhatsAppBillingRouteLoading />;
  }
  if (normalized === "/collections/email") {
    return <BillingPageSkeleton channel="email" />;
  }
  if (normalized === "/collections/templates") {
    return <CollectionsTemplatesPageSkeleton />;
  }
  if (normalized === "/collections/import") {
    return <CollectionsImportPageSkeleton />;
  }
  if (normalized === "/collections/bank-statements") {
    return <BankStatementsSkeleton />;
  }

  // Maintain & master data
  if (/^\/maintain\/(clients|customers|vendors)$/.test(normalized)) {
    return <PartyWorkspaceSkeleton label={t("common.loadingWorkspace")} vendor={normalized === "/maintain/vendors"} />;
  }
  if (normalized === "/maintain/accounts") {
    return <AccountsWorkspaceSkeleton />;
  }
  if (normalized === "/maintain/users") {
    return <CompanyUsersPageSkeleton label="Loading users" />;
  }
  if (normalized === "/maintain/print-formats") {
    return <PrintFormatsWorkspaceSkeleton label={t("common.loadingWorkspace")} />;
  }
  if (normalized === "/maintain/import") {
    return <InventoryCsvImportSkeleton label="Loading import" />;
  }
  if (normalized === "/maintain/barcode-labels") {
    return <SkeletonFormPage label="Loading barcode labels" sections={2} fields={4} aside />;
  }
  if (normalized === "/maintain/fbr-settings") {
    return <SkeletonFormPage label="Loading FBR settings" sections={3} fields={4} />;
  }
  if (normalized.startsWith("/maintain/")) {
    return <SkeletonListPage label="Loading records" kpis={0} filters={2} columns={5} />;
  }

  // HR
  if (normalized.startsWith("/hr/")) {
    return <SkeletonListPage label="Loading HR" kpis={3} filters={2} columns={6} />;
  }

  // Settings
  if (normalized === "/settings/company") {
    return <CompanyWorkspaceSkeleton label={t("common.loadingWorkspace")} tab="details" />;
  }
  if (normalized === "/settings/usage") {
    return <CompanyUsagePageSkeleton tab="storage" />;
  }
  if (normalized === "/settings/ai") {
    return <CompanyAiSettingsSkeleton label={t("common.loadingWorkspace")} />;
  }
  if (normalized === "/settings/email") {
    return <EmailSettingsSkeleton />;
  }
  if (normalized === "/settings/access") {
    return <AccessControlSkeleton />;
  }
  if (normalized === "/settings/language") {
    return <LanguageSettingsSkeleton label={t("common.loadingWorkspace")} />;
  }
  if (normalized.startsWith("/settings")) {
    return <SkeletonFormPage label="Loading settings" sections={2} fields={4} />;
  }

  // Cross-shell link to Platform Console
  if (normalized === "/superadmin/companies") {
    return <SuperadminCompaniesSkeleton />;
  }

  return <SkeletonListPage label="Loading workspace" />;
}
