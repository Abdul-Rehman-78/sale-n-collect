"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_REGION_PREFS,
  REGION_COOKIE,
  formatDateByPref,
  formatGroupedNumber,
  parseRegionPrefs,
  type RegionPrefs,
} from "@/lib/region-format";

function readCookie(): RegionPrefs {
  const m = document.cookie.match(new RegExp(`(?:^|; )${REGION_COOKIE}=([^;]+)`));
  return parseRegionPrefs(m ? decodeURIComponent(m[1]) : null);
}

/** The signed-in user's date and amount-grouping preference, ready-made formatters included. */
export function useRegionFormat() {
  const [prefs, setPrefs] = useState<RegionPrefs>(DEFAULT_REGION_PREFS);
  useEffect(() => setPrefs(readCookie()), []);
  const formatNumber = useCallback((n: number, maxFraction = 0) => formatGroupedNumber(n, prefs.numberGrouping, maxFraction), [prefs]);
  const formatDate = useCallback((iso: string) => formatDateByPref(iso, prefs.dateFormat), [prefs]);
  return { prefs, formatNumber, formatDate };
}
