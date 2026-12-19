"use client";

import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import type {
  DashboardGridItem,
  DashboardSizeTier,
  DashboardSliceStateMap,
  DashboardWidgetId,
} from "@/lib/dashboard/types";
import { DASHBOARD_WIDGET_REGISTRY } from "@/lib/dashboard/widget-registry";
import { WidgetBodySkeleton } from "../widget-skeletons";
import {
  CollectionsAgeingWidget,
  CollectionsBankRecWidget,
  CollectionsCashCollectedWidget,
  CollectionsOutstandingWidget,
  CollectionsPriorityFollowupsWidget,
  CollectionsRemindersCtaWidget,
  CollectionsStageTrendWidget,
} from "./collections-widgets";
import { CommsWhatsAppDeliveryWidget } from "./comms-whatsapp-delivery-widget";
import { OpsActionQueueWidget } from "./ops-widgets";
import {
  PurchasesPayablesKpiWidget,
  PurchasesPipelineWidget,
  PurchasesSpendChartWidget,
  PurchasesSpendKpiWidget,
  PurchasesTopVendorsWidget,
} from "./purchases-widgets";
import {
  SalesFbrComplianceWidget,
  SalesInvoicesKpiWidget,
  SalesRecentActivityWidget,
  SalesRevenueKpiWidget,
  SalesTopCustomersWidget,
  SalesVolumeChartWidget,
} from "./sales-widgets";
import { WidgetErrorState, type WidgetRenderContext } from "./widget-primitives";

export function DashboardWidgetRenderer({
  item,
  tier,
  isMobile = false,
  period,
  chartsReady,
  reducedMotion,
  slices,
  capabilities,
  forceLoading = false,
  onRetryWidget,
}: {
  item: DashboardGridItem;
  tier: DashboardSizeTier;
  isMobile?: boolean;
  period: DashboardPeriod;
  chartsReady: boolean;
  reducedMotion: boolean;
  slices: DashboardSliceStateMap;
  capabilities: InsightsHubCapabilities;
  forceLoading?: boolean;
  onRetryWidget: (widgetId: DashboardWidgetId) => void;
}) {
  const meta = DASHBOARD_WIDGET_REGISTRY[item.widgetId];
  const darkSurface = meta.tone === "ink" || meta.tone === "forest";
  const primarySlice = meta.dataSlices[0];
  const status = slices[primarySlice];

  if (forceLoading || !status || status.status === "loading") {
    return (
      <WidgetBodySkeleton
        widgetId={item.widgetId}
        kind={meta.skeletonKind}
        tier={tier}
        tone={meta.tone}
        cols={item.w}
        rows={item.h}
        isMobile={isMobile}
      />
    );
  }

  if (status.status === "error") {
    return (
      <WidgetErrorState
        message={status.message}
        dark={darkSurface}
        onRetry={() => onRetryWidget(item.widgetId)}
      />
    );
  }

  if (status.status === "forbidden") {
    return null;
  }

  const ctx: WidgetRenderContext = {
    cols: item.w,
    rows: item.h,
    tier,
    isMobile,
    period,
    chartsReady,
    reducedMotion,
  };

  switch (item.widgetId) {
    case "sales-revenue-kpi":
      return slices.sales?.status === "ok" ? (
        <SalesRevenueKpiWidget data={slices.sales.data} ctx={ctx} />
      ) : null;
    case "sales-invoices-kpi":
      return slices.sales?.status === "ok" ? (
        <SalesInvoicesKpiWidget data={slices.sales.data} ctx={ctx} />
      ) : null;
    case "sales-fbr-compliance":
      return slices.sales?.status === "ok" ? (
        <SalesFbrComplianceWidget data={slices.sales.data} ctx={ctx} />
      ) : null;
    case "sales-volume-chart":
      return slices.sales?.status === "ok" ? (
        <SalesVolumeChartWidget data={slices.sales.data} ctx={ctx} />
      ) : null;
    case "sales-top-customers":
      return slices.sales?.status === "ok" ? (
        <SalesTopCustomersWidget data={slices.sales.data} ctx={ctx} />
      ) : null;
    case "sales-recent-activity":
      return slices.sales?.status === "ok" ? (
        <SalesRecentActivityWidget data={slices.sales.data} ctx={ctx} />
      ) : null;

    case "collections-cash-collected":
      return slices.collections?.status === "ok" ? (
        <CollectionsCashCollectedWidget data={slices.collections.data} ctx={ctx} />
      ) : null;
    case "collections-outstanding":
      return slices.collections?.status === "ok" ? (
        <CollectionsOutstandingWidget data={slices.collections.data} ctx={ctx} />
      ) : null;
    case "collections-stage-trend":
      return slices.collections?.status === "ok" ? (
        <CollectionsStageTrendWidget data={slices.collections.data} ctx={ctx} />
      ) : null;
    case "collections-ageing":
      return slices.collections?.status === "ok" ? (
        <CollectionsAgeingWidget data={slices.collections.data} ctx={ctx} />
      ) : null;
    case "collections-priority-followups":
      return slices.collections?.status === "ok" ? (
        <CollectionsPriorityFollowupsWidget data={slices.collections.data} ctx={ctx} />
      ) : null;
    case "collections-reminders-cta":
      return slices.collections?.status === "ok" ? (
        <CollectionsRemindersCtaWidget
          collections={slices.collections.data}
          recurring={slices.recurring?.status === "ok" ? slices.recurring.data : null}
          canWhatsApp={capabilities.canViewWhatsAppBilling}
          canEmail={capabilities.canViewEmailBilling}
          ctx={ctx}
        />
      ) : null;
    case "collections-bank-rec":
      return slices["bank-rec"]?.status === "ok" ? (
        <CollectionsBankRecWidget data={slices["bank-rec"].data} ctx={ctx} />
      ) : null;

    case "purchases-spend-kpi":
      return slices.purchases?.status === "ok" ? (
        <PurchasesSpendKpiWidget data={slices.purchases.data} ctx={ctx} />
      ) : null;
    case "purchases-payables-kpi":
      return slices.purchases?.status === "ok" ? (
        <PurchasesPayablesKpiWidget data={slices.purchases.data} ctx={ctx} />
      ) : null;
    case "purchases-spend-chart":
      return slices.purchases?.status === "ok" ? (
        <PurchasesSpendChartWidget data={slices.purchases.data} ctx={ctx} />
      ) : null;
    case "purchases-pipeline":
      return slices.purchases?.status === "ok" ? (
        <PurchasesPipelineWidget data={slices.purchases.data} ctx={ctx} />
      ) : null;
    case "purchases-top-vendors":
      return slices.purchases?.status === "ok" ? (
        <PurchasesTopVendorsWidget data={slices.purchases.data} ctx={ctx} />
      ) : null;

    case "comms-whatsapp-delivery":
      return slices.whatsapp?.status === "ok" ? (
        <CommsWhatsAppDeliveryWidget data={slices.whatsapp.data} ctx={ctx} />
      ) : null;
    case "ops-action-queue":
      return slices.operations?.status === "ok" ? (
        <OpsActionQueueWidget data={slices.operations.data} capabilities={capabilities} ctx={ctx} />
      ) : null;
  }
}
