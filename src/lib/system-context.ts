import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * A background job (no browser, no cookie) acting inside exactly one company. It exists so scheduled work can
 * reuse the same tenant-scoped helpers a signed-in user reaches, without running unscoped and passing a tenant
 * id by hand into every query.
 *
 * Only an internal route that has already verified its bearer secret may call `runAsSystem`. Nothing in a
 * normal request can enter it, because the store lives in this module's AsyncLocalStorage and is only set for
 * the duration of the callback.
 */
export type SystemActor = {
  /** The single company this run may read and write. */
  tenantId: string;
  /** Stable id recorded in audit rows and `createdBy`-style columns. Not an AppUser row. */
  id: string;
  /** Label shown on run rows and in the audit trail. */
  name: string;
};

const store = new AsyncLocalStorage<SystemActor>();

/** Tenant ids that can never be acted on as a company. */
const FORBIDDEN_TENANTS = new Set(["", "platform"]);

/** Id prefix that marks an actor as a background job rather than a person. */
export const SYSTEM_ACTOR_ID_PREFIX = "system:";

export function runAsSystem<T>(
  actor: { tenantId: string; name: string; key: string },
  fn: () => Promise<T>,
): Promise<T> {
  const tenantId = actor.tenantId.trim();
  if (FORBIDDEN_TENANTS.has(tenantId)) {
    throw new Error("A system run needs a company tenant id.");
  }
  const key = actor.key.trim();
  if (!key) throw new Error("A system run needs an actor key.");
  return store.run({ tenantId, id: `${SYSTEM_ACTOR_ID_PREFIX}${key}`, name: actor.name }, fn);
}

/** The current system actor, or null in any normal request. */
export function currentSystemActor(): SystemActor | null {
  return store.getStore() ?? null;
}

export function isSystemActorId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(SYSTEM_ACTOR_ID_PREFIX);
}
