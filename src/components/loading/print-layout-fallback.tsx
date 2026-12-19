"use client";

import { useSearchParams } from "next/navigation";
import { SkeletonPrintPreview } from "@/components/loading/print-preview-skeleton";

/** Suspense fallback for the print layout's own session and permission reads. Embedded renders (`?embed=1`) get nothing. */
export function PrintLayoutFallback() {
  const embedded = useSearchParams().get("embed") === "1";
  return embedded ? null : <SkeletonPrintPreview />;
}
