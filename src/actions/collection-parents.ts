"use server";

import { revalidatePath } from "next/cache";
import { meterCpu } from "@/lib/cpu-meter";
import { receivableIdsToLink, suggestParentGroups, type GroupingPartyType, type ParentGroupSuggestion } from "@/lib/collections/parent-grouping";
import { TAX_RETURN_MAX_BYTES, parentMembershipPlan, validateCollectionParent, type CollectionParentType } from "@/lib/collections/parent-routing";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { encodePdfBase64 } from "@/lib/purchase-import/storage";
import { adjustCompanyFileStorageBytes, assertStorageAllowance } from "@/lib/storage-quota/server";
import { requireTenantId } from "@/lib/tenant-scope";
import type { CollectionParent } from "@/types/database";

const MANAGE = "collections.manage" as PermissionKey;
const VIEW = "collections.receivables.view" as PermissionKey;

export type CollectionParentMemberRow = {
  id: string;
  parentId: string | null;
  parentName: string;
  partyName: string;
  referenceNo: string;
  contactPhone: string;
};

function refresh() {
  revalidatePath("/collections/parents");
  revalidatePath("/collections/receivables");
  revalidatePath("/collections/whatsapp");
  revalidatePath("/collections/import");
}

function missingSchema(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes("PGRST205") || text.includes("schema cache") || text.includes("42P01") || text.includes("42703");
}

async function tenant() {
  const session = await requireSessionPermissions();
  const tenantId = await requireTenantId("Collection parent");
  return { session, tenantId };
}

export async function listCollectionParents(): Promise<CollectionParent[]> {
  return meterCpu("action:collection-parents.list", listCollectionParentsImpl);
}

async function listCollectionParentsImpl(): Promise<CollectionParent[]> {
  const { session, tenantId } = await tenant();
  guardPermission(VIEW, session.permissions);
  try {
    return await db.collectionParent.findMany({ where: { tenantId }, orderBy: { name: "asc" } });
  } catch (err) {
    if (missingSchema(err)) return [];
    throw err;
  }
}

export async function listCollectionParentMembers(): Promise<CollectionParentMemberRow[]> {
  return meterCpu("action:collection-parents.members", listCollectionParentMembersImpl);
}

async function listCollectionParentMembersImpl(): Promise<CollectionParentMemberRow[]> {
  const rows = await listParentReceivables();
  return rows.filter((row) => row.parentId);
}

export async function listParentLinkCandidates(): Promise<CollectionParentMemberRow[]> {
  return meterCpu("action:collection-parents.linkCandidates", listParentReceivables);
}

async function listParentReceivables(): Promise<CollectionParentMemberRow[]> {
  const { session, tenantId } = await tenant();
  guardPermission(VIEW, session.permissions);
  try {
    const [receivables, parents] = await Promise.all([
      db.receivable.findMany({
        where: { tenantId, deletedAt: null },
        select: "id,parentId,partyName,referenceNo,contactPhone",
        orderBy: { partyName: "asc" },
      }),
      db.collectionParent.findMany({ where: { tenantId }, select: "id,name" }),
    ]);
    const names = new Map(parents.map((parent) => [parent.id, parent.name]));
    return receivables.map((row) => ({
      id: row.id,
      parentId: row.parentId ?? null,
      parentName: row.parentId ? names.get(row.parentId) ?? "" : "",
      partyName: row.partyName,
      referenceNo: row.referenceNo,
      contactPhone: row.contactPhone ?? "",
    }));
  } catch (err) {
    if (missingSchema(err)) return [];
    throw err;
  }
}

export async function setCollectionParentMembers(
  parentId: string,
  receivableIds: string[],
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { session, tenantId } = await tenant();
  guardPermission(MANAGE, session.permissions);
  const existing = await db.collectionParent.findFirst({ where: { tenantId, id: parentId } });
  if (!existing) return { ok: false, message: "Parent group was not found." };
  const receivables = await db.receivable.findMany({
    where: { tenantId, deletedAt: null },
    select: "id,parentId,deletedAt",
  });
  const plan = parentMembershipPlan({
    parentId,
    selectedIds: receivableIds,
    receivables: receivables.map((row) => ({
      id: row.id,
      parentId: row.parentId ?? null,
      deletedAt: row.deletedAt,
    })),
  });
  if (!plan.ok) return plan;
  const now = nowIso();
  await assignParent(plan.linkIds, parentId, now);
  await assignParent(plan.unlinkIds, null, now);
  refresh();
  return { ok: true };
}

export async function previewParentGroups(receivableIds?: string[]): Promise<ParentGroupSuggestion[]> {
  return meterCpu("action:collection-parents.previewGroups", () => previewParentGroupsImpl(receivableIds));
}

async function previewParentGroupsImpl(receivableIds?: string[]): Promise<ParentGroupSuggestion[]> {
  const { session, tenantId } = await tenant();
  guardPermission(MANAGE, session.permissions);
  const [receivables, parents] = await Promise.all([
    db.receivable.findMany({
      where: { tenantId, deletedAt: null },
      select: "id,partyName,partyType,taxId,parentId,referenceNo,contactPhone",
    }),
    db.collectionParent.findMany({ where: { tenantId }, select: "id,name,entityType" }),
  ]);
  const memberTaxIds = new Map<string, string[]>();
  for (const row of receivables) {
    if (!row.parentId || !row.taxId) continue;
    const list = memberTaxIds.get(row.parentId) ?? [];
    list.push(row.taxId);
    memberTaxIds.set(row.parentId, list);
  }
  return suggestParentGroups({
    receivables: receivables.map((row) => ({
      id: row.id,
      partyName: row.partyName,
      partyType: groupingPartyType(row.partyType),
      taxId: row.taxId ?? "",
      parentId: row.parentId ?? null,
      referenceNo: row.referenceNo,
      contactPhone: row.contactPhone ?? "",
    })),
    parents: parents.map((parent) => ({
      id: parent.id,
      name: parent.name,
      entityType: parent.entityType === "family" || parent.entityType === "organization" ? parent.entityType : "company",
      memberTaxIds: memberTaxIds.get(parent.id) ?? [],
    })),
    onlyIds: receivableIds,
  });
}

export async function applyParentGroups(groups: {
  parentId: string | null;
  name: string;
  entityType: "company" | "family";
  receivableIds: string[];
}[]): Promise<{ ok: true; created: number; linked: number } | { ok: false; message: string }> {
  const { session, tenantId } = await tenant();
  guardPermission(MANAGE, session.permissions);
  const requested = [...new Set(groups.flatMap((group) => group.receivableIds))];
  const rows = await loadReceivablesById(tenantId, requested);
  for (const parentId of new Set(groups.map((group) => group.parentId).filter((id): id is string => Boolean(id)))) {
    const existing = await db.collectionParent.findFirst({ where: { tenantId, id: parentId } });
    if (!existing) return { ok: false, message: "Parent group was not found." };
  }
  for (const group of groups) {
    if (group.parentId || !receivableIdsToLink(group.receivableIds, rows).length) continue;
    const checked = validateCollectionParent({
      name: group.name,
      entityType: group.entityType === "family" ? "family" : "company",
      whatsappPhone: "",
      centralizedDelivery: false,
    });
    if (!checked.ok) return checked;
  }
  let created = 0;
  let linked = 0;
  const now = nowIso();
  for (const group of groups) {
    const ids = receivableIdsToLink(group.receivableIds, rows);
    if (!ids.length) continue;
    let parentId = group.parentId;
    if (!parentId) {
      const checked = validateCollectionParent({
        name: group.name,
        entityType: group.entityType === "family" ? "family" : "company",
        whatsappPhone: "",
        centralizedDelivery: false,
      });
      if (!checked.ok) return checked;
      const parent = await db.collectionParent.create({
        data: { ...checked.value, tenantId, createdAt: now, updatedAt: now },
      });
      parentId = parent.id;
      created += 1;
    }
    await assignParent(ids, parentId, now);
    linked += ids.length;
    for (const row of rows) {
      if (ids.includes(row.id)) row.parentId = parentId;
    }
  }
  refresh();
  return { ok: true, created, linked };
}

function groupingPartyType(value: string): GroupingPartyType {
  if (value === "employee" || value === "individual") return value;
  return "company";
}

async function loadReceivablesById(tenantId: string, ids: string[]) {
  const rows: { id: string; parentId: string | null; deletedAt: string | null }[] = [];
  for (let index = 0; index < ids.length; index += 80) {
    const page = await db.receivable.findMany({
      where: { tenantId, id: { in: ids.slice(index, index + 80) } },
      select: "id,parentId,deletedAt",
    });
    rows.push(...page.map((row) => ({ id: row.id, parentId: row.parentId ?? null, deletedAt: row.deletedAt })));
  }
  return rows;
}

async function assignParent(ids: string[], parentId: string | null, updatedAt: string) {
  for (let index = 0; index < ids.length; index += 80) {
    const chunk = ids.slice(index, index + 80);
    await db.receivable.updateMany({
      where: { id: { in: chunk }, deletedAt: null },
      data: { parentId, updatedAt },
    });
  }
}

export async function saveCollectionParent(input: {
  id?: string;
  name: string;
  entityType: string;
  whatsappPhone: string;
  centralizedDelivery: boolean;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const { session, tenantId } = await tenant();
  guardPermission(MANAGE, session.permissions);
  const checked = validateCollectionParent(input);
  if (!checked.ok) return checked;
  const now = nowIso();
  const data = {
    name: checked.value.name,
    entityType: checked.value.entityType satisfies CollectionParentType,
    whatsappPhone: checked.value.whatsappPhone,
    centralizedDelivery: checked.value.centralizedDelivery,
    updatedAt: now,
  };
  if (input.id) {
    const existing = await db.collectionParent.findFirst({ where: { tenantId, id: input.id } });
    if (!existing) return { ok: false, message: "Parent group was not found." };
    await db.collectionParent.update({ where: { id: input.id }, data });
    refresh();
    return { ok: true, id: input.id };
  }
  const created = await db.collectionParent.create({
    data: { ...data, tenantId, createdAt: now },
  });
  refresh();
  return { ok: true, id: created.id };
}

export async function deleteCollectionParent(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { session, tenantId } = await tenant();
  guardPermission(MANAGE, session.permissions);
  const existing = await db.collectionParent.findFirst({ where: { tenantId, id } });
  if (!existing) return { ok: false, message: "Parent group was not found." };
  const linked = await db.receivable.count({ where: { tenantId, parentId: id, deletedAt: null } });
  if (linked > 0) return { ok: false, message: "Unlink members before deleting this parent." };
  await db.collectionParent.deleteMany({ where: { id, tenantId } });
  refresh();
  return { ok: true };
}

async function loadCollectionTaxReturnMetaImpl(receivableId: string): Promise<{ fileName: string; fileSize: number } | null> {
  const { session, tenantId } = await tenant();
  guardPermission(VIEW, session.permissions);
  try {
    const row = await db.collectionTaxReturn.findFirst({
      where: { tenantId, receivableId },
      select: "fileName,fileSize",
    });
    if (!row?.fileName) return null;
    return { fileName: row.fileName, fileSize: Number(row.fileSize) || 0 };
  } catch (err) {
    if (missingSchema(err)) return null;
    throw err;
  }
}

async function saveCollectionTaxReturnImpl(formData: FormData): Promise<{ ok: true } | { ok: false; message: string }> {
  const { session, tenantId } = await tenant();
  guardPermission(MANAGE, session.permissions);
  const receivableId = String(formData.get("receivableId") ?? "");
  const file = formData.get("file");
  if (!receivableId) return { ok: false, message: "Receivable was not found." };
  if (!(file instanceof File)) return { ok: false, message: "Choose a PDF file." };
  const namedPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
  if (!namedPdf) return { ok: false, message: "Tax return must be a PDF." };
  if (!file.size || file.size > TAX_RETURN_MAX_BYTES) {
    return { ok: false, message: "Tax return PDF must be 6 MB or smaller." };
  }
  const receivable = await db.receivable.findFirst({ where: { tenantId, id: receivableId } });
  if (!receivable || receivable.deletedAt) return { ok: false, message: "Receivable was not found." };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString("utf8") !== "%PDF-") return { ok: false, message: "Tax return must be a PDF." };
  const existing = await db.collectionTaxReturn.findFirst({ where: { tenantId, receivableId }, select: "id,fileSize" });
  const prevSize = Number(existing?.fileSize) || 0;
  const deltaBytes = bytes.length - prevSize;
  if (deltaBytes > 0) {
    const allowance = await assertStorageAllowance(tenantId, deltaBytes);
    if (!allowance.ok) return { ok: false, message: allowance.message };
  }
  const now = nowIso();
  const data = {
    fileName: file.name.slice(0, 180),
    mimeType: "application/pdf",
    fileSize: bytes.length,
    fileData: encodePdfBase64(bytes),
    updatedAt: now,
  };
  if (existing) {
    await db.collectionTaxReturn.update({ where: { id: existing.id }, data });
  } else {
    await db.collectionTaxReturn.create({ data: { ...data, tenantId, receivableId, createdAt: now } });
  }
  await adjustCompanyFileStorageBytes(tenantId, "documentUploadsBytes", deltaBytes, existing ? 0 : 1);
  refresh();
  return { ok: true };
}

async function clearCollectionTaxReturnImpl(receivableId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { session, tenantId } = await tenant();
  guardPermission(MANAGE, session.permissions);
  const receivable = await db.receivable.findFirst({ where: { tenantId, id: receivableId } });
  if (!receivable || receivable.deletedAt) return { ok: false, message: "Receivable was not found." };
  const existing = await db.collectionTaxReturn.findFirst({ where: { tenantId, receivableId }, select: "id,fileSize" });
  await db.collectionTaxReturn.deleteMany({ where: { tenantId, receivableId } });
  if (existing) {
    await adjustCompanyFileStorageBytes(tenantId, "documentUploadsBytes", -(Number(existing.fileSize) || 0), -1);
  }
  refresh();
  return { ok: true };
}

// CPU metering wrappers (audit #3): each one makes the action visible under its own label.
export async function loadCollectionTaxReturnMeta(...args: Parameters<typeof loadCollectionTaxReturnMetaImpl>): ReturnType<typeof loadCollectionTaxReturnMetaImpl> {
  return meterCpu("action:collection-parents.loadCollectionTaxReturnMeta", () => loadCollectionTaxReturnMetaImpl(...args));
}
export async function saveCollectionTaxReturn(...args: Parameters<typeof saveCollectionTaxReturnImpl>): ReturnType<typeof saveCollectionTaxReturnImpl> {
  return meterCpu("action:collection-parents.saveCollectionTaxReturn", () => saveCollectionTaxReturnImpl(...args));
}

export async function clearCollectionTaxReturn(...args: Parameters<typeof clearCollectionTaxReturnImpl>): ReturnType<typeof clearCollectionTaxReturnImpl> {
  return meterCpu("action:collection-parents.clearCollectionTaxReturn", () => clearCollectionTaxReturnImpl(...args));
}
