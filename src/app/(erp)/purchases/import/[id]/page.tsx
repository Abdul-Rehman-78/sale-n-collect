import { notFound } from "next/navigation";
import { getPurchaseImportReviewContext } from "@/actions/purchase-imports";
import { PurchaseImportReview } from "@/components/purchase-import-review";
import { requireViewPermissionForPath } from "@/lib/permissions/request-access";

export default async function PurchaseImportReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireViewPermissionForPath("/purchases/import");
  const { id } = await params;
  const context = await getPurchaseImportReviewContext(id);
  if (!context || context.module !== "purchase") notFound();

  // Keep the action owner mounted while confirmation updates the record and navigates.
  const phase = ["needs_review", "linked"].includes(context.import.extractionStatus) ? "review" : context.import.extractionStatus;
  return <PurchaseImportReview key={`${id}:${phase}`} context={context} />;
}
