import { TemplatesWorkspace } from "@/components/superadmin/templates/templates-workspace";
import { requireSuperadmin } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function SuperadminTemplatesPage() {
  await requireSuperadmin();
  return (
    <div className="flex min-h-0 min-w-0 flex-col lg:h-full">
      <TemplatesWorkspace />
    </div>
  );
}
