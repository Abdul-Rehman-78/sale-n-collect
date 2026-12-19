import "server-only";
import { mutateCompanySetting } from "@/lib/company-setting-store";

type Lease = { token?: string; expires?: number };
const KEY = "catalog_write_lease";
const DURATION = 5 * 60_000;

/** Serialize catalog writers through existing company settings, without a migration. */
export async function withCatalogWriteLock<T>(write: (checkpoint: () => Promise<void>) => Promise<T>): Promise<T> {
  const token = crypto.randomUUID();
  await mutateCompanySetting(KEY, raw => {
    const lease = JSON.parse(raw) as Lease;
    if (lease.token && (lease.expires ?? 0) > Date.now()) throw new Error("The catalog is being updated in another session. Please try again.");
    return { value: JSON.stringify({ token, expires: Date.now() + DURATION }), result: undefined };
  }, "{}");
  async function checkpoint() {
    await mutateCompanySetting(KEY, raw => {
      const lease = JSON.parse(raw) as Lease;
      if (lease.token !== token) throw new Error("The catalog changed in another session. Please try again.");
      return { value: JSON.stringify({ token, expires: Date.now() + DURATION }), result: undefined };
    }, "{}");
  }
  try { return await write(checkpoint); }
  finally {
    // A failed release expires naturally; never turn a successful save into a reported failure.
    await mutateCompanySetting(KEY, raw => ({ value: (JSON.parse(raw) as Lease).token === token ? "{}" : raw, result: undefined }), "{}").catch(() => undefined);
  }
}
