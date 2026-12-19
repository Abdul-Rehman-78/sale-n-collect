"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "./billing-ui";

/** Prevent an older search or unmounted tab from replacing newer results. */
export function useBillingResource<T>(loader: () => Promise<T>, enabled = true, initial: T | null = null) {
  const [data, setData] = useState<T | null>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [settledLoader, setSettledLoader] = useState<(() => Promise<T>) | null>(() => (initial ? loader : null));
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const value = await loader();
      if (request !== generation.current) return;
      setSettledLoader(() => loader);
      setData(value);
    } catch (err) {
      if (request === generation.current) setError(errorText(err));
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [loader]);
  useEffect(() => {
    if (!enabled) return;
    if (settledLoader === loader) return;
    void refresh();
    return () => {
      generation.current += 1;
    };
  }, [enabled, loader, refresh, settledLoader]);
  const waiting = enabled && !data && !error && settledLoader !== loader;
  // True from a filter change until its data arrives, so a screen can show a skeleton instead of the previous filter's data.
  // A manual refresh of the same filter is not pending: its data stays on screen.
  const pending = enabled && !error && settledLoader !== loader;
  return { data, loading: loading || waiting, pending, error, refresh };
}
