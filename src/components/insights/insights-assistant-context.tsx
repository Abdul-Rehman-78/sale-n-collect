"use client";

import { createContext, useContext } from "react";
import type { InsightsTab } from "@/lib/analytics/insights-permissions";
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";

type InsightsAssistantContextValue = {
  tab: InsightsTab | null;
  perms: InsightsPermissionSnapshot | null;
};

const InsightsAssistantContext = createContext<InsightsAssistantContextValue>({
  tab: null,
  perms: null,
});

export function InsightsAssistantProvider({
  tab,
  perms,
  children,
}: {
  tab: InsightsTab | null;
  perms: InsightsPermissionSnapshot;
  children: React.ReactNode;
}) {
  return (
    <InsightsAssistantContext.Provider value={{ tab, perms }}>
      {children}
    </InsightsAssistantContext.Provider>
  );
}

export function useInsightsAssistantPage() {
  return useContext(InsightsAssistantContext);
}
