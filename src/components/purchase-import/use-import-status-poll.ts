"use client";

import { useEffect, useRef } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { getPurchaseImportStatuses } from "@/actions/purchase-imports";

const POLL_INTERVAL_MS = 5000;
const IN_FLIGHT_STATUSES = ["pending", "processing"];

/**
 * Watches imports that are still extracting. Each tick reads only id and status
 * (no rows, no PDF), and the page refreshes once when a status actually changes
 * instead of re-running the whole server tree every few seconds.
 */
export function usePurchaseImportStatusPoll(rows: { id: string; extractionStatus: string }[]) {
  const router = useRouter();
  const processingIds = rows
    .filter((row) => IN_FLIGHT_STATUSES.includes(row.extractionStatus))
    .map((row) => row.id);
  const processingKey = processingIds.join(",");
  const knownStatuses = useRef<Record<string, string>>({});

  useEffect(() => {
    knownStatuses.current = Object.fromEntries(rows.map((row) => [row.id, row.extractionStatus]));
  });

  useEffect(() => {
    if (!processingKey) return;
    const ids = processingKey.split(",");
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const latest = await getPurchaseImportStatuses(ids);
        if (latest.some((row) => knownStatuses.current[row.id] !== row.extractionStatus)) {
          router.refresh({ feedback: "silent" });
        }
      } catch {
        // Transient failure: the next tick tries again.
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [processingKey, router]);
}
