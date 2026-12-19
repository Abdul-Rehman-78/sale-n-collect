"use server";

import { revalidatePath } from "next/cache";
import { requireSession, requireSuperadmin } from "@/lib/auth/session";
import {
  getMessageTemplateGrants,
  setMessageTemplateGrants,
  type MessageTemplateGrantId,
} from "@/lib/superadmin/message-template-grants";
import { currentTenantId, PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";

export type MessageTemplateGrantsActionResult = { ok: true; grants: MessageTemplateGrantId[] } | { ok: false; message: string };

function actionError(error: unknown): { ok: false; message: string } {
  const message = error instanceof Error ? error.message : "Could not save template grants.";
  return { ok: false, message };
}

export async function getSuperadminMessageTemplateGrants(tenantId: string): Promise<MessageTemplateGrantsActionResult> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }
  try {
    const grants = await runUnscoped(() => getMessageTemplateGrants(target));
    return { ok: true, grants };
  } catch (error) {
    return actionError(error);
  }
}

export async function setSuperadminMessageTemplateGrants(
  tenantId: string,
  ids: string[],
): Promise<MessageTemplateGrantsActionResult> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }
  try {
    const grants = await runUnscoped(() => setMessageTemplateGrants(target, ids));
    revalidatePath("/superadmin/companies");
    revalidatePath(`/superadmin/companies/${target}`);
    return { ok: true, grants };
  } catch (error) {
    return actionError(error);
  }
}

/** Company ERP read — session tenant only; never accepts a client tenant id. */
export async function getCompanyMessageTemplateGrants(): Promise<MessageTemplateGrantsActionResult> {
  await requireSession();
  const tenantId = await currentTenantId();
  if (!tenantId || tenantId === PLATFORM_TENANT) {
    return { ok: false, message: "Select a company to view messaging templates." };
  }
  try {
    const grants = await getMessageTemplateGrants(tenantId);
    return { ok: true, grants };
  } catch (error) {
    return actionError(error);
  }
}
