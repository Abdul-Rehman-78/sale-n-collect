import "server-only";

import { meterCpu } from "@/lib/cpu-meter";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import type { CompanyWhatsAppConnection } from "@/lib/whatsapp/company-connection-rules";
import { connectionFromBundleRow } from "@/lib/whatsapp/company-connection";
import { summarizeStorageInputs, type StorageInputs } from "@/lib/storage-quota/server";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";

export type ErpLayoutBundle = {
  /** Tenant settings by key; keys that are not stored are absent. */
  settings: Record<string, string>;
  /** Account settings (sidebar layout and pins) by key. */
  account: Record<string, string>;
  whatsapp: CompanyWhatsAppConnection | null;
  approvalCount: number;
  storage: CompanyStorageSummary | null;
  /** The user's unread notification count, or null when the function predates it (the bell then asks itself). */
  unread: number | null;
};

// Once the RPC is known to be missing (migration not applied) skip it for a while; the layout then uses its
// original per-feature reads.
let bundleRpcMissingUntil = 0;

/**
 * Everything the ERP layout reads from the database besides the company row and the user row, in one round trip
 * (get_erp_layout_bundle). Returns null when the function is missing or fails, so the caller falls back to
 * its individual reads.
 */
export async function loadErpLayoutBundle(args: {
  tenantId: string;
  userId: string;
  settingKeys: readonly string[];
  accountKeys: readonly string[];
  includeStorage: boolean;
}): Promise<ErpLayoutBundle | null> {
  if (Date.now() < bundleRpcMissingUntil) return null;
  return meterCpu("layout:bundle", async () => {
    try {
      const rpc = await getSupabaseServiceRole().rpc("get_erp_layout_bundle", {
        p_tenant: args.tenantId,
        p_user: args.userId,
        p_setting_keys: [...args.settingKeys],
        p_account_keys: [...args.accountKeys],
        p_include_storage: args.includeStorage,
      });
      if (rpc.error || !rpc.data || typeof rpc.data !== "object") {
        if (rpc.error && /does not exist|schema cache/i.test(rpc.error.message ?? "")) {
          bundleRpcMissingUntil = Date.now() + 10 * 60_000;
        }
        return null;
      }
      const data = rpc.data as {
        settings?: Record<string, string>;
        account?: Record<string, string>;
        whatsapp?: unknown;
        approvals?: number;
        storage?: StorageInputs | null;
        unread?: number;
      };
      const storageInputs = data.storage && typeof data.storage === "object" ? data.storage : null;
      return {
        settings: data.settings ?? {},
        account: data.account ?? {},
        whatsapp: connectionFromBundleRow(data.whatsapp),
        approvalCount: typeof data.approvals === "number" ? data.approvals : 0,
        unread: typeof data.unread === "number" ? Math.max(0, data.unread) : null,
        storage: storageInputs
          ? summarizeStorageInputs(args.tenantId, {
              usage: storageInputs.usage ?? null,
              plan: storageInputs.plan ?? null,
              override: storageInputs.override ?? null,
            })
          : null,
      };
    } catch {
      // No service-role configuration or a transport error: use the individual reads.
      return null;
    }
  });
}
