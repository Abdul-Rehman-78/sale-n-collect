import { notFound } from "next/navigation";
import { getBankStatementBySlug } from "@/actions/bank-statements";
import { BankStatementReview } from "@/components/collections/bank-statements/bank-statement-review";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";

export default async function BankStatementReviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { permissions } = await requireSessionPermissions();
  assertViewPermissionOrRedirect("/collections/bank-statements", permissions);
  const detail = await getBankStatementBySlug(slug);
  if (!detail) notFound();

  return <BankStatementReview key={detail.statement.id} detail={detail} canApply={detail.canApply} canDelete={detail.canDelete} />;
}
