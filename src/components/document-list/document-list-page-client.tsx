"use client";

import { useMemo } from "react";
import type { DocumentListRow } from "@/actions/documents";
import { DocumentListView } from "@/components/document-list/document-list-view";
import { NewDocumentMobileLink } from "@/components/document-list/new-document-mobile-link";
import { buildDocumentKpis } from "@/components/document-list/document-list-kpis";
import { useI18n } from "@/components/language-provider";
import { getLocalizedDocumentTitle } from "@/lib/i18n/breadcrumb";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import { SalesQuotationList } from "@/components/document-list/sales-quotation-list";

const MOBILE_COUNT_KEY: Partial<Record<string, MessageKey>> = {
  sale_quotation: "kpi.quotesShort",
  sale_order: "kpi.ordersShort",
  delivery_challan: "kpi.challansShort",
  purchase_order: "kpi.poShort",
  goods_receipt: "kpi.grnShort",
  purchase_invoice: "kpi.invoicesShort",
  purchase_invoice_nontax: "kpi.invoicesShort",
  import_purchase: "kpi.invoicesShort",
};

export function DocumentListPageClient({
  type,
  title,
  rows,
  partyKind,
  fiscalize,
  initialFbr,
  initialStatus,
  documentCaps,
}: {
  type: string;
  title: string;
  rows: DocumentListRow[];
  partyKind?: "customer" | "vendor";
  fiscalize: boolean;
  initialFbr?: string;
  initialStatus?: string;
  documentCaps?: Pick<DocumentCaps, "create" | "export"> & Partial<Pick<DocumentCaps, "delete">>;
}) {
  const { t } = useI18n();
  const localizedTitle = getLocalizedDocumentTitle(type, t);
  const newHref = `/docs/${type}/new`;
  const newLabel = t("breadcrumb.new", { title: localizedTitle });
  const partyLabel =
    partyKind === "vendor" ? t("party.vendor") : partyKind === "customer" ? t("party.customer") : localizedTitle;
  const kind = partyKind === "vendor" ? "purchase" : partyKind === "customer" ? "sale" : "register";
  const mobileCountKey = MOBILE_COUNT_KEY[type];
  const kpis = useMemo(
    () =>
      buildDocumentKpis(rows, kind, {
        fbr: fiscalize,
        mobileCountLabel: mobileCountKey ? t(mobileCountKey) : undefined,
      }),
    [rows, kind, fiscalize, mobileCountKey, t]
  );
  const mobilePlaceholder = t("docList.searchNumberOrParty", { party: partyLabel });

  if (type === "sale_quotation") {
    return <SalesQuotationList rows={rows} canCreate={documentCaps?.create ?? true} />;
  }

  return (
    <DocumentListView
      type={type}
      title={title}
      rows={rows}
      partyLabel={partyLabel}
      fiscalize={fiscalize}
      kpis={kpis}
      newButton={{ href: newHref, label: newLabel }}
      mobileLaunchSlot={
        documentCaps?.create ?? true ? <NewDocumentMobileLink href={newHref} label={newLabel} /> : undefined
      }
      mobilePlaceholder={mobilePlaceholder}
      initialFbr={initialFbr}
      initialStatus={initialStatus}
      emptyHref={newHref}
      documentCaps={documentCaps}
      overview
      mobileKpiStack={kind !== "register"}
      mobileHeroSparkline={kind !== "register"}
      mobileCenteredMetrics={kind !== "register"}
    />
  );
}

