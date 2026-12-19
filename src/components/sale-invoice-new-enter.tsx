"use client";

import { useEffect } from "react";

const ENTER_KEY = "jadeedx:sale-invoice-sheet-enter";
const MAIN_SCROLL_ID = "main-content";

function resetErpMainScroll() {
  document.getElementById(MAIN_SCROLL_ID)?.scrollTo({ top: 0, left: 0 });
}

export function markSaleInvoiceSheetEnter() {
  try {
    sessionStorage.setItem(ENTER_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Clears the flag set before navigation so it cannot linger. The editor no longer slides in over the skeleton. */
function clearEnterFlag() {
  try {
    sessionStorage.removeItem(ENTER_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Resets the ERP main scroll when a new document opens. The editor replaces the loading skeleton in place:
 * no slide-in, so the cards do not travel up from below the skeleton.
 */
export function SaleInvoiceNewEnter({
  children,
  enabled,
}: {
  children: React.ReactNode;
  enabled: boolean;
}) {
  useEffect(() => {
    if (!enabled) return;
    clearEnterFlag();
    resetErpMainScroll();
    const raf = requestAnimationFrame(resetErpMainScroll);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);

  return <>{children}</>;
}
