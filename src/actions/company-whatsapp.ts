"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";
import {
  removeCompanyWhatsAppForActor,
  revealCompanyWhatsAppTokenForActor,
  saveCompanyWhatsAppForActor,
  testCompanyWhatsAppForActor,
  type CompanyWhatsAppActor,
  type CompanyWhatsAppView,
  type SaveCompanyWhatsAppInput,
} from "@/lib/whatsapp/company-connection";
import { verifyUserPassword } from "@/lib/user-profile";

export type CompanyWhatsAppActionResult =
  | { ok: true; view: CompanyWhatsAppView }
  | { ok: false; message: string; view?: CompanyWhatsAppView };

function actorFrom(user: { id: string; role: string; tenantId: string }): CompanyWhatsAppActor {
  return { id: user.id, role: user.role, tenantId: user.tenantId };
}

function refresh(tenantId: string) {
  revalidatePath("/", "layout");
  revalidatePath("/settings/company");
  revalidateSuperadminCompany(tenantId);
}

export async function saveCompanyWhatsAppAction(
  input: SaveCompanyWhatsAppInput,
): Promise<CompanyWhatsAppActionResult> {
  const user = await requireSession();
  const result = await saveCompanyWhatsAppForActor(actorFrom(user), input);
  if (result.view) refresh(input.tenantId);
  return result;
}

export async function testCompanyWhatsAppAction(tenantId: string): Promise<CompanyWhatsAppActionResult> {
  const user = await requireSession();
  const result = await testCompanyWhatsAppForActor(actorFrom(user), tenantId);
  if (result.view) refresh(tenantId);
  return result;
}

export async function removeCompanyWhatsAppAction(tenantId: string): Promise<CompanyWhatsAppActionResult> {
  const user = await requireSession();
  const result = await removeCompanyWhatsAppForActor(actorFrom(user), tenantId);
  if (result.ok) refresh(tenantId);
  return result;
}

export async function revealCompanyWhatsAppTokenAction(
  tenantId: string,
  password: string,
): Promise<{ ok: true; accessToken: string } | { ok: false; message: string }> {
  const user = await requireSession();
  return revealCompanyWhatsAppTokenForActor(actorFrom(user), tenantId, password, verifyUserPassword);
}
