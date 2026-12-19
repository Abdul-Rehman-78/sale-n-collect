"use client";

import { useSearchParams } from "next/navigation";
import { BillingPageSkeleton, type BillingSkeletonTab } from "./billing-skeletons";

const TABS = new Set<string>(["pending", "monthly", "templates", "logs", "usage"]);

/** Route loading state that matches the tab in the URL, so a link to Delivery history does not flash To remind first. */
export function WhatsAppBillingRouteLoading() {
  const requested = useSearchParams().get("tab") ?? "";
  const tab: BillingSkeletonTab = TABS.has(requested) ? (requested as BillingSkeletonTab) : "pending";
  return <BillingPageSkeleton channel="whatsapp" tab={tab} />;
}
