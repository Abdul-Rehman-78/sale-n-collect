import { PlansWorkspace } from "@/components/superadmin/plans-workspace";
import { requireSuperadmin } from "@/lib/auth/session";
import { listPlans } from "@/lib/plans-server";
import { allModuleIds } from "@/lib/team-modules";

export default async function SuperadminPlansPage() {
  await requireSuperadmin();
  const plans = await listPlans();

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <h1 className="sr-only">Plans</h1>
      <PlansWorkspace plans={plans} moduleIds={allModuleIds()} />
    </div>
  );
}
