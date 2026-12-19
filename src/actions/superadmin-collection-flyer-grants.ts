"use server";

import { revalidatePath } from "next/cache";
import { requireSession, requireSuperadmin } from "@/lib/auth/session";
import type { CollectionFlyerId } from "@/lib/collections/invoice-services";
import {
  getCollectionFlyerGrant,
  setCollectionFlyerGrant,
} from "@/lib/superadmin/collection-flyer-grants";
import { currentTenantId, PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";

export type CollectionFlyerGrantActionResult =
  | { ok: true; flyerId: CollectionFlyerId | null }
  | { ok: false; message: string };

function actionError(error: unknown): { ok: false; message: string } {
  const message = error instanceof Error ? error.message : "Could not save the invoice flyer.";
  return { ok: false, message };
}

export async function getSuperadminCollectionFlyerGrant(
  tenantId: string,
): Promise<CollectionFlyerGrantActionResult> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }
  try {
    const flyerId = await runUnscoped(() => getCollectionFlyerGrant(target));
    return { ok: true, flyerId };
  } catch (error) {
    return actionError(error);
  }
}

export async function setSuperadminCollectionFlyerGrant(
  tenantId: string,
  flyerId: string | null,
): Promise<CollectionFlyerGrantActionResult> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }
  try {
    const saved = await runUnscoped(() => setCollectionFlyerGrant(target, flyerId));
    revalidatePath("/superadmin/companies");
    revalidatePath(`/superadmin/companies/${target}`);
    revalidatePath("/collections/templates");
    return { ok: true, flyerId: saved };
  } catch (error) {
    return actionError(error);
  }
}

/** Company ERP read — session tenant only; never accepts a client tenant id. */
export async function getCompanyCollectionFlyerGrant(): Promise<CollectionFlyerGrantActionResult> {
  await requireSession();
  const tenantId = await currentTenantId();
  if (!tenantId || tenantId === PLATFORM_TENANT) {
    return { ok: false, message: "Select a company to view invoice templates." };
  }
  try {
    const flyerId = await getCollectionFlyerGrant(tenantId);
    return { ok: true, flyerId };
  } catch (error) {
    return actionError(error);
  }
}
