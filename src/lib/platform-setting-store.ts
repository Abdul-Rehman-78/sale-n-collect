import "server-only";

import { getSupabase } from "@/lib/supabase/server";
import { PLATFORM_SETTINGS_TENANT } from "@/lib/tenant-scope";

/** Compare-and-set keeps JSON settings safe across concurrent server instances. */
export async function mutatePlatformSetting<T>(
  key: string,
  mutation: (raw: string) => { value: string; result: T },
): Promise<T> {
  const client = getSupabase();
  for (let attempt = 0; attempt < 12; attempt++) {
    const { data: row, error: readError } = await client.from("AppSetting")
      .select("id,value").eq("tenantId", PLATFORM_SETTINGS_TENANT).eq("key", key).limit(1).maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!row) {
      // Both rows insert in one transaction. The permanent anchor serializes
      // initialization even if the queue revision changes before another insert.
      const { error } = await client.from("AppSetting").insert([
        { id: `platform-setting-init:${key}`, tenantId: PLATFORM_SETTINGS_TENANT, key: `${key}:initialized`, value: "1" },
        { id: crypto.randomUUID(), tenantId: PLATFORM_SETTINGS_TENANT, key, value: "[]" },
      ]);
      if (error && error.code !== "23505") throw new Error(error.message);
      continue;
    }
    const next = mutation(row.value);
    if (next.value === row.value) return next.result;
    // The row id serves as a bounded revision token. Never put the queue JSON
    // in a URL filter: long histories can exceed PostgREST gateway URI limits.
    const { data: saved, error } = await client.from("AppSetting").update({ id: crypto.randomUUID(), value: next.value })
      .eq("id", row.id).eq("tenantId", PLATFORM_SETTINGS_TENANT).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (saved) return next.result;
    // Another writer won; evaluate against its new value, including any decision.
  }
  throw new Error("Requests are being updated. Please try again.");
}
