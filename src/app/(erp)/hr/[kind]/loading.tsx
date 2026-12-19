import { SkeletonListPage } from "@/components/loading/erp-skeletons";

export default function Loading() {
  return <SkeletonListPage label="Loading HR" kpis={3} filters={2} columns={6} />;
}
