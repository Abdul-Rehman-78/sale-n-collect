"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import { createDashboardPeriodTransition, type DashboardPeriodState } from "@/lib/dashboard-period-transition";
import { PeriodPillToggle } from "@/components/period-pill-toggle";
import { useI18n } from "@/components/language-provider";

type DashboardPeriodContextValue = {
  period: DashboardPeriod;
  pending: boolean;
  setPeriod: (period: DashboardPeriod) => void;
};

const DashboardPeriodContext = createContext<DashboardPeriodContextValue | null>(null);

export function DashboardPeriodProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DashboardPeriodState>({ period: "monthly", pending: false });
  const [transition] = useState(() => createDashboardPeriodTransition(setState));
  const pathname = usePathname();
  const setPeriod = useCallback((period: DashboardPeriod) => {
    transition.select(period, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, [transition]);

  useEffect(() => () => transition.dispose(), [transition]);
  useEffect(() => {
    if (pathname !== "/") transition.finish();
  }, [pathname, transition]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => { if (media.matches) transition.finish(); };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [transition]);
  const value = useMemo(() => ({ ...state, setPeriod }), [state, setPeriod]);
  return (
    <DashboardPeriodContext.Provider value={value}>{children}</DashboardPeriodContext.Provider>
  );
}

export function useDashboardPeriod() {
  const ctx = useContext(DashboardPeriodContext);
  if (!ctx) {
    throw new Error("useDashboardPeriod must be used within DashboardPeriodProvider");
  }
  return ctx;
}

export function DashboardPeriodToggle({
  className,
  buttonClassName,
}: {
  className?: string;
  buttonClassName?: string;
}) {
  const { period, setPeriod } = useDashboardPeriod();
  const { t } = useI18n();
  const periods = useMemo(
    () => [
      { value: "daily" as DashboardPeriod, label: t("period.daily") },
      { value: "weekly" as DashboardPeriod, label: t("period.weekly") },
      { value: "monthly" as DashboardPeriod, label: t("period.monthly") },
    ],
    [t]
  );

  return (
    <PeriodPillToggle
      options={periods}
      value={period}
      onChange={setPeriod}
      ariaLabel={t("period.dashboardAria")}
      className={className}
      buttonClassName={buttonClassName}
    />
  );
}
