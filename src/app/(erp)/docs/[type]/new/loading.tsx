"use client";

import { usePathname } from "next/navigation";
import { SkeletonEditor, SkeletonQuotationEditor } from "@/components/loading/erp-skeletons";

/**
 * Matches the editor's own chunk fallback for each document family, so the page goes from this
 * skeleton to the editor without swapping to a different layout in between.
 */
export default function Loading() {
  const pathname = usePathname();
  if (pathname.startsWith("/docs/sale_quotation/")) return <SkeletonQuotationEditor label="Loading new quotation" />;
  if (pathname.startsWith("/docs/sale_invoice")) return <SkeletonEditor label="Loading new document" showTypeTabs />;
  return <SkeletonEditor label="Loading new document" />;
}
