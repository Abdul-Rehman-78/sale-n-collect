"use client";

import { useSearchParams } from "next/navigation";
import { SkeletonPrintPreview } from "@/components/loading/print-preview-skeleton";

// PDF and email renders (`?embed=1`) are captured by Chromium, so they must never show a skeleton.
export default function Loading() {
  const embedded = useSearchParams().get("embed") === "1";
  if (embedded) return null;
  return <SkeletonPrintPreview />;
}
