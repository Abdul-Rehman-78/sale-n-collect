import { SkeletonListPage } from "@/components/loading/erp-skeletons";

export default function Loading() {
  return <SkeletonListPage label="Loading quick entry" kpis={0} filters={1} columns={6} />;
}
