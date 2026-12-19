import { revalidatePath } from "next/cache";

export function revalidateSuperadminCompany(tenantId: string) {
  const id = tenantId.trim();
  revalidatePath("/superadmin/companies");
  if (id) {
    revalidatePath(`/superadmin/companies/${id}`);
  }
}
