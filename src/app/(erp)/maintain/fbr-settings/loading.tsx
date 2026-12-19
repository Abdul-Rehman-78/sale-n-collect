import { SkeletonFormPage } from "@/components/loading/erp-skeletons";

export default function Loading() {
  return <SkeletonFormPage label="Loading FBR settings" sections={3} fields={4} />;
}
