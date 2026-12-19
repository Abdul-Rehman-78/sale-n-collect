import "server-only";
import { getSupabase } from "@/lib/supabase/server";
import { requireTenantId } from "@/lib/tenant-scope";

/** Tenant-scoped compare-and-set; row IDs keep revision URL filters bounded. */
export async function mutateCompanySetting<T>(key: string, mutation: (raw: string) => { value: string; result: T }, initialValue = "[]"): Promise<T> {
  const tenantId = await requireTenantId("AppSetting"); const client = getSupabase();
  for (let attempt = 0; attempt < 12; attempt++) {
    const { data: row, error } = await client.from("AppSetting").select("id,value").eq("tenantId", tenantId).eq("key", key).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) {
      const { error: insertError } = await client.from("AppSetting").insert([
        { id: `company-setting-init:${tenantId}:${key}`, tenantId, key: `${key}:initialized`, value: "1" },
        { id: crypto.randomUUID(), tenantId, key, value: initialValue },
      ]);
      if (insertError && insertError.code !== "23505") throw new Error(insertError.message);
      continue;
    }
    const next = mutation(row.value); if (next.value === row.value) return next.result;
    const { data: saved, error: saveError } = await client.from("AppSetting").update({ id: crypto.randomUUID(), value: next.value }).eq("id", row.id).eq("tenantId", tenantId).select("id").maybeSingle();
    if (saveError) throw new Error(saveError.message); if (saved) return next.result;
  }
  throw new Error("Items are being updated. Please try again.");
}
