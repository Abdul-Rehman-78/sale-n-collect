"use server";

import { meterCpu } from "@/lib/cpu-meter";
import {
  translateDisplayNameForTenant,
  type NameTranslationEntityKind,
} from "@/lib/llm/name-translation";
import type { PermissionKey } from "@/lib/permissions/catalog";
import {
  canMutateCatalogFromDocument,
  canMutatePartyFromDocument,
} from "@/lib/permissions/catalog-mutate";
import { hasPermission, type ResolvedPermissions } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

export type TranslateDisplayNameInput = {
  sourceText: string;
  entityKind: NameTranslationEntityKind;
  /** When translating from a document line or inline party create. */
  document?: { type: string; id?: string };
  /** Required for inline vendor vs customer party translate. */
  partyKind?: "customer" | "vendor";
};

function canTranslateDisplayName(
  permissions: ResolvedPermissions,
  input: TranslateDisplayNameInput,
): boolean {
  if (input.entityKind === "item") {
    if (hasPermission("maintain.items.create" as PermissionKey, permissions)) return true;
    if (hasPermission("maintain.items.update" as PermissionKey, permissions)) return true;
    return canMutateCatalogFromDocument(permissions, input.document);
  }

  const kind = input.partyKind ?? "customer";
  const maintainCreate = (
    kind === "customer" ? "maintain.customers.create" : "maintain.vendors.create"
  ) as PermissionKey;
  const maintainUpdate = (
    kind === "customer" ? "maintain.customers.update" : "maintain.vendors.update"
  ) as PermissionKey;
  if (hasPermission(maintainCreate, permissions) || hasPermission(maintainUpdate, permissions)) {
    return true;
  }
  return canMutatePartyFromDocument(permissions, kind, input.document);
}

async function translateDisplayNameImpl(
  input: TranslateDisplayNameInput,
): Promise<
  | { ok: true; text: string }
  | { ok: false; error: string; code: "NO_LLM" | "LIMIT" | "INVALID" | "PROVIDER_ERROR" }
> {
  const { permissions } = await requireSessionPermissions();
  if (!canTranslateDisplayName(permissions, input)) {
    return { ok: false, error: "You do not have permission to translate names.", code: "INVALID" };
  }

  const tenantId = await requireTenantId("Party");
  return translateDisplayNameForTenant(tenantId, {
    sourceText: input.sourceText,
    entityKind: input.entityKind,
  });
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function translateDisplayName(...args: Parameters<typeof translateDisplayNameImpl>): ReturnType<typeof translateDisplayNameImpl> {
  return meterCpu("action:name-translation.translateDisplayName", () => translateDisplayNameImpl(...args));
}
