import { SkeletonFormPage } from "@/components/loading/erp-skeletons";

export default function Loading() {
  return <SkeletonFormPage label="Loading import review" sections={2} fields={4} aside />;
}
