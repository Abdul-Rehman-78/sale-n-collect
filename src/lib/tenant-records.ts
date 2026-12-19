import "server-only";
import { getSupabase } from "@/lib/supabase/server";
import { requireTenantId } from "@/lib/tenant-scope";
import type { Item, Uom, Location } from "@/types/database";
type Tables = { Item: Item; Uom: Uom; Location: Location };
const BATCH_SIZE = 500;
/** Explicit tenant-filtered batches avoid the Data API's default row cap. */
/** Catalog rows whose name, SKU, barcode or HS code contains the term, filtered in the database. */
export async function searchTenantItems(term: string, limit = 40): Promise<Item[]> {
  const tenantId = await requireTenantId("Item");
  const safe = term.replace(/["%_,()\\]/g, " ").trim();
  if (!safe) return [];
  const pattern = `"%${safe}%"`;
  const { data, error } = await getSupabase()
    .from("Item")
    .select("*")
    .eq("tenantId", tenantId)
    .or(`name.ilike.${pattern},sku.ilike.${pattern},barcode.ilike.${pattern},hsCode.ilike.${pattern}`)
    .order("name", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as Item[];
}

export async function listTenantRecords<T extends keyof Tables>(table: T): Promise<Tables[T][]> {
  const tenantId = await requireTenantId(table); const result: Tables[T][] = [];
  for (let offset = 0; ; offset += BATCH_SIZE) {
    const { data, error } = await getSupabase().from(table).select("*").eq("tenantId", tenantId).order("id", { ascending: true }).range(offset, offset + BATCH_SIZE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Tables[T][]; result.push(...rows);
    if (rows.length < BATCH_SIZE) return result;
  }
}
