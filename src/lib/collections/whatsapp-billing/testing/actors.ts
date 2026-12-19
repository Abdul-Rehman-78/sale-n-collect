import type { PermissionKey } from "@/lib/permissions/catalog";

export const TENANT_A = "tenant-a";
export const TENANT_B = "tenant-b";

const VIEW = "collections.whatsapp.view" as PermissionKey;
const RECEIVABLES = "collections.receivables.view" as PermissionKey;
const SEND = "collections.whatsapp.send" as PermissionKey;
const AUTOMATE = "collections.whatsapp.automate" as PermissionKey;

export type BillingActorId = "U-VIEW" | "U-SEND" | "U-AUTO" | "U-FULL" | "U-NONE";

export type BillingActor = {
  id: BillingActorId;
  tenantId: string;
  userId: string;
  name: string;
  keys: Set<PermissionKey>;
  bypass: boolean;
};

function actor(
  id: BillingActorId,
  keys: PermissionKey[],
  tenantId = TENANT_A,
  bypass = false,
): BillingActor {
  return {
    id,
    tenantId,
    userId: `user-${id}`,
    name: id,
    keys: new Set(keys),
    bypass,
  };
}

/** Permission matrix from SQA plan §2. */
export const ACTORS: Record<BillingActorId, BillingActor> = {
  "U-VIEW": actor("U-VIEW", [RECEIVABLES, VIEW]),
  "U-SEND": actor("U-SEND", [RECEIVABLES, VIEW, SEND]),
  "U-AUTO": actor("U-AUTO", [RECEIVABLES, VIEW, AUTOMATE]),
  "U-FULL": actor("U-FULL", [RECEIVABLES, VIEW, SEND, AUTOMATE]),
  "U-NONE": actor("U-NONE", []),
};

export function actorPermissions(actorDef: BillingActor) {
  return { keys: actorDef.keys, isSuperadminBypass: actorDef.bypass };
}
