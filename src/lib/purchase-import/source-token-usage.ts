import "server-only";

import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import { runUnscoped } from "@/lib/tenant-scope";

/**
 * Limited-use tracking for signed purchase-import source tokens.
 * The token still carries an HMAC + TTL; this bounds how many times the same
 * token can be fetched (e.g. replayed from third-party logs) before it is
 * rejected. A small allowance keeps Firecrawl retries and provider failover
 * working.
 */

const USAGE_KEY = "purchase_import_source_token_usage";
const MAX_USES_PER_TOKEN = 3;

type UsageRecord = { uses: number; exp: number };
type UsageStore = Record<string, UsageRecord>;

async function readStore(): Promise<UsageStore> {
  try {
    const raw = await getPlatformSetting(USAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as UsageStore;
  } catch {
    return {};
  }
}

/**
 * Records one fetch of the token id. Returns false once the token has been
 * used more than MAX_USES_PER_TOKEN times or has expired.
 */
export async function consumePurchaseImportSourceTokenUse(jti: string, expSec: number): Promise<boolean> {
  return runUnscoped(async () => {
    const store = await readStore();
    const now = Date.now() / 1000;

    // Prune expired entries so the shared setting stays small.
    for (const key of Object.keys(store)) {
      if (store[key].exp < now) delete store[key];
    }

    const record = store[jti];
    if (record && record.uses >= MAX_USES_PER_TOKEN) {
      await setPlatformSetting(USAGE_KEY, JSON.stringify(store));
      return false;
    }

    store[jti] = { uses: (record?.uses ?? 0) + 1, exp: expSec };
    await setPlatformSetting(USAGE_KEY, JSON.stringify(store));
    return true;
  });
}
