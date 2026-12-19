"use client";

import { useEffect, useState } from "react";
import { SkeletonInvoiceRecord } from "@/components/loading/erp-skeletons";
import { SkeletonErpShell } from "@/components/loading/print-preview-skeleton";

const RETURN_KEY = "erp-return-from-print";
const RETURN_TTL_MS = 15_000;

/** Called by the print preview's back button: the next ERP layout mount is a return from print. */
export function markReturnFromPrint() {
  try {
    sessionStorage.setItem(RETURN_KEY, String(Date.now()));
  } catch {
    // Storage unavailable: the return just shows no shell skeleton.
  }
}

function isReturningFromPrint() {
  if (typeof window === "undefined") return false;
  try {
    const at = Number(sessionStorage.getItem(RETURN_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < RETURN_TTL_MS;
  } catch {
    return false;
  }
}

/**
 * Suspense fallback for the ERP layout itself. Only the return from the print preview uses it: that navigation
 * mounts the layout fresh and would otherwise show a blank screen while the layout resolves. Every other entry
 * (first load, login, other pages) keeps its own page skeleton and gets nothing here.
 */
export function ErpShellFallback() {
  const [returning] = useState(isReturningFromPrint);
  useEffect(() => {
    if (returning) {
      try {
        sessionStorage.removeItem(RETURN_KEY);
      } catch {
        // ignore
      }
    }
  }, [returning]);
  if (!returning) return null;
  return (
    <SkeletonErpShell>
      <SkeletonInvoiceRecord />
    </SkeletonErpShell>
  );
}
