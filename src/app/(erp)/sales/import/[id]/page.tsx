import { notFound } from "next/navigation";
import { getPurchaseImportReviewContext } from "@/actions/purchase-imports";
import { PurchaseImportReview } from "@/components/purchase-import-review";
import { requireViewPermissionForPath } from "@/lib/permissions/request-access";

export default async function SaleImportReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireViewPermissionForPath("/sales/import");
  const { id } = await params;
  const context = await getPurchaseImportReviewContext(id);
  if (!context || context.module !== "sale") notFound();

  const phase = ["needs_review", "linked"].includes(context.import.extractionStatus) ? "review" : context.import.extractionStatus;
  return <PurchaseImportReview key={`${id}:${phase}`} context={context} />;
}
