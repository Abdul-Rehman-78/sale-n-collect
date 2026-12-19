"use client";

import { usePathname } from "next/navigation";
import { SkeletonDocumentList, SkeletonQuotationList } from "@/components/loading/docs-list-skeletons";

export default function Loading() {
  const pathname = usePathname();
  const normalized = pathname.replace(/\/$/, "");
  if (normalized === "/docs/sale_quotation") return <SkeletonQuotationList />;
  return <SkeletonDocumentList fiscalize={normalized === "/docs/sale_invoice"} />;
}
