"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import type { FinanceFilters } from "@/lib/insights/finance/types";
import { financeFiltersToSearchParams, parseFinanceSearchParams } from "@/lib/insights/finance/url-state";

export function useFinanceFilters() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const raw = useMemo(() => {
    const o: Record<string, string> = {};
    searchParams.forEach((v, k) => {
      o[k] = v;
    });
    return o;
  }, [searchParams]);

  const filters = useMemo(() => parseFinanceSearchParams(raw), [raw]);

  const setFilters = useCallback(
    (patch: Partial<FinanceFilters>, replace = false) => {
      const next = { ...filters, ...patch };
      const qs = financeFiltersToSearchParams(next).toString();
      const url = qs ? `${pathname}?${qs}` : pathname;
      router.replace(url, { scroll: false, feedback: "local" });
    },
    [filters, pathname, router]
  );

  const clearFilters = useCallback(() => {
    router.replace(pathname, { scroll: false, feedback: "local" });
  }, [pathname, router]);

  return { filters, setFilters, clearFilters, raw };
}
