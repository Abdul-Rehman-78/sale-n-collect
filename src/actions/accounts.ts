"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import {
  ACCOUNT_TEMPLATES,
  isAccountType,
  isSystemAccountCode,
  validateAccountCode,
  type AccountTemplateId,
} from "@/lib/accounts";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const PATH = "/maintain/accounts";

type AccountInput = {
  name: string;
  code: string;
  type: string;
  parentId?: string | null;
};

async function checkParent(parentId: string | null | undefined, type: string, selfId?: string) {
  if (!parentId) return null;
  if (parentId === selfId) return "An account cannot sit under itself.";
  const parent = await db.account.findFirst({ where: { id: parentId } });
  if (!parent) return "That parent account no longer exists.";
  if (parent.type !== type) return "A sub-account must have the same type as its parent.";
  if (parent.parentId) return "Sub-accounts can only go one level deep.";
  return null;
}

async function codeTaken(code: string, exceptId?: string) {
  const match = await db.account.findFirst({ where: { code } });
  return Boolean(match && match.id !== exceptId);
}

export async function createAccount(input: AccountInput): Promise<Result<{ id: string }>> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.accounts.create" as PermissionKey, permissions);

  const name = input.name.trim();
  const code = input.code.trim();
  if (!name) return { ok: false, message: "Give the account a name." };
  if (name.length > 120) return { ok: false, message: "Account name must be 120 characters or fewer." };
  if (!isAccountType(input.type)) return { ok: false, message: "Choose an account type." };
  const codeError = validateAccountCode(code, input.type);
  if (codeError) return { ok: false, message: codeError };

  const [taken, parentError] = await Promise.all([
    codeTaken(code),
    checkParent(input.parentId, input.type),
  ]);
  if (taken) return { ok: false, message: `Code ${code} is already in use.` };
  if (parentError) return { ok: false, message: parentError };

  const created = await db.account.create({
    data: { code, name, type: input.type, parentId: input.parentId || null },
  });
  revalidatePath(PATH);
  return { ok: true, id: String((created as { id: string }).id) };
}

export async function updateAccount(id: string, input: AccountInput): Promise<Result> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.accounts.update" as PermissionKey, permissions);

  const existing = await db.account.findFirst({ where: { id } });
  if (!existing) return { ok: false, message: "Account not found." };
  const name = input.name.trim();
  if (!name) return { ok: false, message: "Give the account a name." };
  if (name.length > 120) return { ok: false, message: "Account name must be 120 characters or fewer." };

  if (isSystemAccountCode(existing.code)) {
    // Posting looks these up by code and type, so only the name can change.
    await db.account.update({ where: { id }, data: { name } });
    revalidatePath(PATH);
    return { ok: true };
  }

  const code = input.code.trim();
  if (!isAccountType(input.type)) return { ok: false, message: "Choose an account type." };
  const codeError = validateAccountCode(code, input.type);
  if (codeError) return { ok: false, message: codeError };

  const needsChildCheck = Boolean(input.parentId) || input.type !== existing.type;
  const [taken, parentError, children] = await Promise.all([
    codeTaken(code, id),
    checkParent(input.parentId, input.type, id),
    needsChildCheck ? db.account.count({ where: { parentId: id } }) : Promise.resolve(0),
  ]);
  if (taken) return { ok: false, message: `Code ${code} is already in use.` };
  if (parentError) return { ok: false, message: parentError };
  if (input.parentId && children > 0) {
    return { ok: false, message: "This account has sub-accounts, so it cannot go under another one." };
  }
  if (input.type !== existing.type && children > 0) {
    return { ok: false, message: "Move or delete its sub-accounts before changing the type." };
  }

  await db.account.update({
    where: { id },
    data: { code, name, type: input.type, parentId: input.parentId || null },
  });
  revalidatePath(PATH);
  return { ok: true };
}

export async function deleteAccount(id: string): Promise<Result> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.accounts.delete" as PermissionKey, permissions);

  const existing = await db.account.findFirst({ where: { id } });
  if (!existing) return { ok: false, message: "Account not found." };
  if (isSystemAccountCode(existing.code)) {
    return { ok: false, message: "System accounts are used by invoices, cash and payroll, so they cannot be deleted." };
  }

  const [childCount, journalCount, bankCount] = await Promise.all([
    db.account.count({ where: { parentId: id } }),
    db.journalLine.count({ where: { accountId: id } }),
    db.bank.count({ where: { accountId: id } }),
  ]);
  if (childCount > 0) {
    return { ok: false, message: "Delete or move this account’s sub-accounts first." };
  }
  if (journalCount > 0) {
    return { ok: false, message: "This account already has journal entries, so it cannot be deleted." };
  }
  if (bankCount > 0) {
    return { ok: false, message: "A bank account is linked to this account." };
  }

  await db.account.deleteMany({ where: { id } });
  revalidatePath(PATH);
  return { ok: true };
}

/** Adds the template's accounts that are not in the chart yet, matched by code. Existing accounts are never changed. */
export async function applyAccountTemplate(templateId: AccountTemplateId): Promise<Result<{ created: number }>> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.accounts.create" as PermissionKey, permissions);

  const template = ACCOUNT_TEMPLATES[templateId];
  if (!template) return { ok: false, message: "Unknown template." };

  const existing = await db.account.findMany({ select: "id,code" });
  const idByCode = new Map(existing.map((a) => [a.code, a.id]));

  const parentBatch: { id: string; code: string; name: string; type: string; parentId: null }[] = [];
  for (const row of template) {
    if (row.parent || idByCode.has(row.code)) continue;
    const id = crypto.randomUUID();
    idByCode.set(row.code, id);
    parentBatch.push({ id, code: row.code, name: row.name, type: row.type, parentId: null });
  }
  if (parentBatch.length) {
    await db.account.createMany({ data: parentBatch });
  }

  const childBatch: { id: string; code: string; name: string; type: string; parentId: string | null }[] = [];
  for (const row of template) {
    if (!row.parent || idByCode.has(row.code)) continue;
    const id = crypto.randomUUID();
    idByCode.set(row.code, id);
    childBatch.push({
      id,
      code: row.code,
      name: row.name,
      type: row.type,
      parentId: idByCode.get(row.parent) ?? null,
    });
  }
  if (childBatch.length) {
    await db.account.createMany({ data: childBatch });
  }

  const created = parentBatch.length + childBatch.length;
  revalidatePath(PATH);
  return { ok: true, created };
}

export type AccountImportRow = { code: string; name: string; type: string };

/** CSV import: creates rows whose code is new and valid, and reports the rest. */
export async function importAccounts(
  rows: AccountImportRow[],
): Promise<Result<{ created: number; skipped: { line: number; reason: string }[] }>> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("maintain.accounts.create" as PermissionKey, permissions);
  if (rows.length === 0) return { ok: false, message: "Nothing to import." };
  if (rows.length > 1000) return { ok: false, message: "Import up to 1,000 accounts at a time." };

  const existing = await db.account.findMany({ select: "code" });
  const taken = new Set(existing.map((a) => a.code));
  const skipped: { line: number; reason: string }[] = [];
  const toCreate: { code: string; name: string; type: string; parentId: null }[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const line = i + 2;
    const row = rows[i]!;
    const code = String(row.code ?? "").trim();
    const name = String(row.name ?? "").trim();
    const type = String(row.type ?? "").trim().toLowerCase();
    if (!name) {
      skipped.push({ line, reason: "Missing name" });
      continue;
    }
    if (name.length > 120) {
      skipped.push({ line, reason: "Name exceeds 120 characters" });
      continue;
    }
    if (!isAccountType(type)) {
      skipped.push({ line, reason: `Unknown type “${row.type}”` });
      continue;
    }
    const codeError = validateAccountCode(code, type);
    if (codeError) {
      skipped.push({ line, reason: codeError });
      continue;
    }
    if (taken.has(code)) {
      skipped.push({ line, reason: `Code ${code} already exists` });
      continue;
    }
    taken.add(code);
    toCreate.push({ code, name, type, parentId: null });
  }

  if (toCreate.length) {
    await db.account.createMany({ data: toCreate });
  }

  revalidatePath(PATH);
  return { ok: true, created: toCreate.length, skipped };
}
