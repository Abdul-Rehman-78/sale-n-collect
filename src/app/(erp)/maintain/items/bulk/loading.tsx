import { SkeletonListPage } from "@/components/loading/erp-skeletons";

export default function Loading() {
  return <SkeletonListPage label="Loading bulk items" kpis={0} filters={1} columns={6} />;
}
