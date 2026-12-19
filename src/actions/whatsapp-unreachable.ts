"use server";

import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { requireTenantId } from "@/lib/tenant-scope";

/**
 * WhatsApp ids (digits only, e.g. 923001234567) of this company's numbers that Meta reported as not on WhatsApp
 * (error 131026). Used to warn before sending; it never blocks a send. Empty when the migration is not applied.
 */
export async function listNotOnWhatsAppNumbers(): Promise<string[]> {
  await requireSessionPermissions();
  const tenantId = await requireTenantId("WhatsApp numbers");
  const { data, error } = await getSupabaseServiceRole()
    .from("WhatsAppConversation")
    .select("recipient")
    .eq("tenantId", tenantId)
    .not("notOnWhatsAppAt", "is", null)
    .limit(2000);
  if (error) return [];
  return Array.from(new Set((data ?? []).map((row: { recipient: string }) => row.recipient)));
}
