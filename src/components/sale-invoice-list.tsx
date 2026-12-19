"use client";

import { useEffect, useMemo } from "react";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import type { DocumentListRow } from "@/actions/documents";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { BulkFiscalizeButton } from "@/components/sale-invoice/bulk-fiscalize-dialog";
import { DefaultInvoiceTypeButton, type InvoiceTypeOption } from "@/components/sale-invoice/default-invoice-type-button";
import { DocumentListView } from "@/components/document-list/document-list-view";
import { NewDocumentMobileLink } from "@/components/document-list/new-document-mobile-link";
import { buildDocumentKpis } from "@/components/document-list/document-list-kpis";
import { NewDocumentCard } from "@/components/document-list/new-document-card";
import { markSaleInvoiceSheetEnter } from "@/components/sale-invoice-new-enter";
import { documentHref } from "@/lib/document-routes";
import { useI18n } from "@/components/language-provider";
import type { DocumentCaps } from "@/lib/permissions/document-caps";

export function SaleInvoiceList({
  rows,
  initialFbr,
  initialStatus,
  documentCaps,
  emptyHref,
  superadminTenantId,
  canFiscalize = false,
  invoiceTypeOptions = [],
  canChangeDefault = false,
}: {
  rows: DocumentListRow[];
  initialFbr?: string;
  initialStatus?: string;
  documentCaps?: Pick<DocumentCaps, "create" | "export"> & Partial<Pick<DocumentCaps, "delete">>;
  emptyHref?: string;
  /** When set, list links open this company's superadmin sale-invoice editor. */
  superadminTenantId?: string;
  /** Holders of the fiscalize key can send several posted invoices to FBR at once. */
  canFiscalize?: boolean;
  invoiceTypeOptions?: InvoiceTypeOption[];
  canChangeDefault?: boolean;
}) {
  const { t } = useI18n();
  const kpis = useMemo(() => buildDocumentKpis(rows, "sale"), [rows]);
  const useErpRoutes = Boolean(superadminTenantId?.trim());
  const newHref = useErpRoutes ? "/docs/sale_invoice/new" : (emptyHref ?? "/docs/sale_invoice/new");
  const resolveDocumentHref = useErpRoutes
    ? (row: DocumentListRow) => documentHref("sale_invoice", row)
    : undefined;

  const list = (
    <DocumentListView
      type="sale_invoice"
      title={t("docList.saleInvoicesTitle")}
      rows={rows}
      partyLabel={t("party.customer")}
      fiscalize
      kpis={kpis}
      initialFbr={initialFbr}
      initialStatus={initialStatus}
      emptyHref={newHref}
      resolveDocumentHref={resolveDocumentHref}
      documentCaps={documentCaps}
      mobileKpiStack
      mobileHeroSparkline
      mobileCenteredMetrics
      mobileLaunchSlot={
        documentCaps?.create ?? true ? (
          <NewDocumentMobileLink
            href={newHref}
            label={t("docList.newSaleInvoice")}
            onBeforeNavigate={markSaleInvoiceSheetEnter}
          />
        ) : undefined
      }
      overview
      launchSlot={
        documentCaps?.create ?? true ? (
          <NewDocumentCard
            href={newHref}
            label={t("docList.newInvoiceShort")}
            hint={t("docList.newInvoiceHint")}
            onBeforeNavigate={markSaleInvoiceSheetEnter}
          />
        ) : undefined
      }
    />
  );

  const setMobileHeaderActions = useSetMobileHeaderActions();
  useEffect(() => {
    if (!setMobileHeaderActions || (!canFiscalize && !canChangeDefault)) return;
    setMobileHeaderActions(
      <div className="flex items-center gap-2">
        {canChangeDefault && invoiceTypeOptions.length > 1 ? (
          <DefaultInvoiceTypeButton options={invoiceTypeOptions} triggerClassName="h-10 min-h-10 px-3" />
        ) : null}
        {canFiscalize ? <BulkFiscalizeButton rows={rows} triggerClassName="h-10 min-h-10 px-3 max-md:min-h-10" /> : null}
      </div>,
    );
    return () => setMobileHeaderActions(null);
  }, [setMobileHeaderActions, canFiscalize, canChangeDefault, invoiceTypeOptions, rows]);

  if (!canFiscalize && !(canChangeDefault && invoiceTypeOptions.length > 1)) return list;
  return (
    <>
      <AppHeaderSlot>
        <div className="flex items-center gap-2">
          {canChangeDefault && invoiceTypeOptions.length > 1 ? (
            <DefaultInvoiceTypeButton options={invoiceTypeOptions} />
          ) : null}
          {canFiscalize ? <BulkFiscalizeButton rows={rows} /> : null}
        </div>
      </AppHeaderSlot>
      <div className="flex flex-col gap-3">
        {list}
      </div>
    </>
  );
}
