"use server";

import { revalidatePath } from "next/cache";
import { assertCanManageUsers, assertSingleSuperadmin } from "@/actions/auth";
import { bumpUserSessionVersion } from "@/lib/session-version";
import { ROLES } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { assertLastActiveAdmin } from "@/lib/permissions/last-admin";
import { masterUpsertPermissionKey } from "@/lib/permissions/master-entity";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import { saveCompanyFinancialYear } from "@/actions/company-workspace";

export async function upsertMaster(entity: string, formData: FormData) {
  const { user: actor, permissions } = await requireSessionPermissions();
  if (entity === "items" || entity === "locations") throw new Error("Use the Items/Products workspace to save these records.");
  const id = String(formData.get("id") || "");
  const redir = String(formData.get("redirect") || `/maintain/${entity}`);

  const permissionKey = masterUpsertPermissionKey(entity, Boolean(id));
  if (permissionKey) {
    guardPermission(permissionKey, permissions);
  }

  if (entity === "customers" || entity === "vendors") {
    const kind = entity === "customers" ? "customer" : "vendor";
    const data = {
      kind,
      name: String(formData.get("name") || ""),
      nameUr: String(formData.get("nameUr") || ""),
      ...(formData.has("contactName") ? { contactName: String(formData.get("contactName") || "") } : {}),
      ntn: String(formData.get("ntn") || ""),
      strn: String(formData.get("strn") || ""),
      phone: String(formData.get("phone") || ""),
      address: String(formData.get("address") || ""),
    };
    if (id) await db.party.update({ where: { id }, data });
    else await db.party.create({ data });
  }


  if (entity === "uoms") {
    const data = { code: String(formData.get("code") || ""), name: String(formData.get("name") || "") };
    if (id) await db.uom.update({ where: { id }, data });
    else await db.uom.create({ data });
  }


  if (entity === "employees") {
    const data = {
      name: String(formData.get("name") || ""),
      cnic: String(formData.get("cnic") || ""),
      phone: String(formData.get("phone") || ""),
      role: String(formData.get("role") || "Staff"),
      salary: Number(formData.get("salary") || 0),
      salaryPayDay: Number(formData.get("salaryPayDay") || 1),
      joining: String(formData.get("joining") || ""),
    };
    if (id) await db.employee.update({ where: { id }, data });
    else await db.employee.create({ data });
  }

  if (entity === "regions") {
    const data = { name: String(formData.get("name") || "") };
    if (id) await db.region.update({ where: { id }, data });
    else await db.region.create({ data });
  }

  if (entity === "jobs") {
    const data = { name: String(formData.get("name") || ""), status: String(formData.get("status") || "open") };
    if (id) await db.job.update({ where: { id }, data });
    else await db.job.create({ data });
  }

  if (entity === "users") {
    const roleInput = String(formData.get("role") || ROLES.ADMIN).trim().toLowerCase();
    const role = roleInput === ROLES.SUPERADMIN ? ROLES.SUPERADMIN : ROLES.ADMIN;
    await assertCanManageUsers(actor.role, role);
    await assertSingleSuperadmin(role, id || undefined);
    const data = {
      name: String(formData.get("name") || ""),
      email: String(formData.get("email") || ""),
      role,
      active: formData.get("active") !== "off",
    };
    // The acting company, so a superadmin opening a company ERP edits that
    // company's users rather than the platform tenant.
    const tenantId = await requireTenantId("AppUser");
    if (id) {
      const target = await db.appUser.findUnique({ where: { id } });
      if (!target || target.tenantId !== tenantId) {
        throw new Error("User not found in this company.");
      }
      await assertLastActiveAdmin(tenantId, id, { role: data.role, active: data.active });
      const roleChanged = target.role !== data.role;
      const deactivated = target.active && !data.active;
      await db.appUser.update({ where: { id }, data });
      if (roleChanged || deactivated) await bumpUserSessionVersion(id);
    } else {
      await db.appUser.create({ data: { ...data, tenantId } });
    }
  }

  if (entity === "financial-years") {
    const result = await saveCompanyFinancialYear({
      id: id || undefined,
      name: String(formData.get("name") || ""),
      startDate: String(formData.get("startDate") || ""),
      endDate: String(formData.get("endDate") || ""),
      makeCurrent: formData.get("isCurrent") === "on",
    });
    if (!result.ok) throw new Error(result.message);
  }

  if (entity === "charge-templates") {
    const data = { name: String(formData.get("name") || ""), rate: Number(formData.get("rate") || 0) };
    if (id) await db.chargeTemplate.update({ where: { id }, data });
    else await db.chargeTemplate.create({ data });
  }

  if (entity === "print-formats") {
    const data = { name: String(formData.get("name") || ""), body: String(formData.get("body") || "") };
    if (id) await db.printFormat.update({ where: { id }, data });
    else await db.printFormat.create({ data });
  }

  if (entity === "movement-types") {
    const data = { name: String(formData.get("name") || ""), direction: String(formData.get("direction") || "in") };
    if (id) await db.movementType.update({ where: { id }, data });
    else await db.movementType.create({ data });
  }

  if (entity === "asset-categories") {
    const data = { name: String(formData.get("name") || ""), lifeYears: Number(formData.get("lifeYears") || 5) };
    if (id) await db.assetCategory.update({ where: { id }, data });
    else await db.assetCategory.create({ data });
  }

  if (entity === "boms") {
    const data = { name: String(formData.get("name") || ""), itemId: String(formData.get("itemId") || "") };
    if (id) await db.bom.update({ where: { id }, data });
    else await db.bom.create({ data });
  }

  if (entity === "company") {
    const tenantId = await requireTenantId("Company");
    const existing = await db.company.findFirst({ where: { tenantId } });
    const data = {
      name: String(formData.get("name") || ""),
      ntn: String(formData.get("ntn") || ""),
      strn: String(formData.get("strn") || ""),
      address: String(formData.get("address") || ""),
      phone: String(formData.get("phone") || ""),
      email: String(formData.get("email") || ""),
      posId: String(formData.get("posId") || ""),
      province: String(formData.get("province") || ""),
    };
    if (existing) await db.company.update({ where: { id: existing.id }, data });
    else await db.company.create({ data: { ...data, tenantId } });
    revalidatePath("/settings/company");
    revalidatePath("/docs");
  }

  revalidatePath(redir);
}

export async function saveCash(formData: FormData) {
  const { permissions } = await requireSessionPermissions();
  const kind = String(formData.get("kind"));
  guardPermission(
    (kind === "receipt" ? "cash.receipts.create" : "cash.payments.create") as PermissionKey,
    permissions,
  );
  await db.cashTxn.create({
    data: {
      kind: String(formData.get("kind")),
      method: String(formData.get("method")),
      date: String(formData.get("date")),
      partyId: String(formData.get("partyId") || "") || null,
      bankId: String(formData.get("bankId") || "") || null,
      amount: Number(formData.get("amount") || 0),
      reference: String(formData.get("reference") || ""),
      notes: String(formData.get("notes") || ""),
    },
  });
  const cash = await db.account.findFirst({ where: { code: formData.get("method") === "cash" ? "1000" : "1010" } });
  const ar = await db.account.findFirst({ where: { code: "1100" } });
  const ap = await db.account.findFirst({ where: { code: "2000" } });
  if (cash && ar && ap) {
    const amount = Number(formData.get("amount") || 0);
    await db.journalEntry.create({
      data: {
        date: String(formData.get("date")),
        number: `CASH-${Date.now()}`,
        memo: String(formData.get("notes") || kind),
        source: kind,
        lines: {
          create:
            kind === "receipt"
              ? [
                  { accountId: cash.id, debit: amount, credit: 0 },
                  { accountId: ar.id, debit: 0, credit: amount },
                ]
              : [
                  { accountId: ap.id, debit: amount, credit: 0 },
                  { accountId: cash.id, debit: 0, credit: amount },
                ],
        },
      },
    });
  }
  revalidatePath("/cash/receipts");
  revalidatePath("/cash/payments");
}

export async function saveJournal(formData: FormData) {
  const { permissions } = await requireSessionPermissions();
  guardPermission("journal.journal.create" as PermissionKey, permissions);
  const debitAcc = String(formData.get("debitAccount"));
  const creditAcc = String(formData.get("creditAccount"));
  const amount = Number(formData.get("amount") || 0);
  const count = await db.journalEntry.count();
  await db.journalEntry.create({
    data: {
      date: String(formData.get("date")),
      number: `JV-${String(count + 1).padStart(4, "0")}`,
      memo: String(formData.get("memo") || ""),
      source: "manual",
      lines: {
        create: [
          { accountId: debitAcc, debit: amount, credit: 0, memo: String(formData.get("memo") || "") },
          { accountId: creditAcc, debit: 0, credit: amount, memo: String(formData.get("memo") || "") },
        ],
      },
    },
  });
  revalidatePath("/journal");
}


export async function saveAsset(kind: string, formData: FormData) {
  const { permissions } = await requireSessionPermissions();
  if (kind === "register") {
    guardPermission("assets.register.view" as PermissionKey, permissions);
    await db.asset.create({
      data: {
        name: String(formData.get("name")),
        categoryId: String(formData.get("categoryId")),
        date: String(formData.get("date")),
        cost: Number(formData.get("cost") || 0),
        method: String(formData.get("method") || "straight-line"),
      },
    });
  }
  if (kind === "depreciation") {
    guardPermission("assets.depreciation.run" as PermissionKey, permissions);
    const assets = await db.asset.findMany({ where: { status: "active" } });
    const cats = await db.assetCategory.findMany();
    const amount = assets.reduce((s, a) => {
      const life = cats.find((c) => c.id === a.categoryId)?.lifeYears || 5;
      return s + a.cost / (life * 12);
    }, 0);
    await db.depreciationRun.create({
      data: {
        period: String(formData.get("period")),
        date: String(formData.get("date")),
        amount,
      },
    });
  }
  if (kind === "disposal") {
    guardPermission("assets.disposal.view" as PermissionKey, permissions);
    const assetId = String(formData.get("assetId"));
    await db.assetDisposal.create({
      data: {
        assetId,
        date: String(formData.get("date")),
        proceeds: Number(formData.get("proceeds") || 0),
      },
    });
    await db.asset.update({ where: { id: assetId }, data: { status: "disposed" } });
  }
  revalidatePath(`/assets/${kind}`);
}
