"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { invalidateCollectionsCaches } from "@/lib/collections/cache-invalidation";
import { syncUpdatedPartyToOpenReceivables } from "@/lib/collections/party-sync";
import { clearBillingQueueCache } from "@/lib/collections/whatsapp-billing/service";
import { db } from "@/lib/db";
import { normalizeNtn } from "@/lib/format";
import { partySchema } from "@/lib/validations/party";
import { canMutatePartyFromDocument } from "@/lib/permissions/catalog-mutate";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import {
  isPermissionDenied,
  PERMISSION_DENIED_MESSAGE,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { partyRecordFromRow, type PartyRecord } from "@/lib/party-record";
import { isPartyBillFieldsGranted } from "@/lib/party-bill-fields";
import { PLATFORM_TENANT, requireTenantId, TenantScopeError } from "@/lib/tenant-scope";
import { mergeAddressLists } from "@/lib/email-center/company-mail-defaults";
import type { Party } from "@/types/database";

export type { PartyRecord };

/** Monthly rent is stored only for customers of companies with the Monthly Rental Bill template. */
async function canWriteMonthlyRent(kind: string, tenantId: string): Promise<boolean> {
  if (kind !== "customer" || !tenantId || tenantId === PLATFORM_TENANT) return false;
  return isPartyBillFieldsGranted(tenantId);
}

/** Live PRAL check used by the add-customer dialog. Null means FBR could not be reached. */
async function checkPartyFbrRegistrationImpl(
  registrationNo: string,
): Promise<{ type: "Registered" | "Unregistered" | null }> {
  try {
    await requireSessionPermissions();
    const { lookupBuyerRegistrationType } = await import("@/lib/fbr-refdata");
    return { type: await lookupBuyerRegistrationType(registrationNo) };
  } catch {
    return { type: null };
  }
}

export type CreatePartyInput = {
  kind: "customer" | "vendor";
  name: string;
  nameUr?: string;
  /** Contact person to address on invoices ("Attention: ..."). */
  contactName?: string;
  ntn: string;
  strn: string;
  phone: string;
  email?: string;
  /** Extra addresses after the primary `email`. Omit to leave the saved list unchanged on update. */
  additionalEmails?: string[];
  address: string;
  registrationType?: string;
  cnic?: string;
  province?: string;
  /** Property / house number for utility and monthly rental bills. */
  houseNo?: string;
  /** Electricity meter No. / Type as one value. Omit to leave the saved value unchanged on update. */
  meterNo?: string;
  /** Default monthly rent for monthly rental bills. Null clears the saved amount. */
  monthlyRent?: number | string | null;
  requireFbr?: boolean;
  /** When set, users who can create/update this document may add a party inline. */
  document?: { type: string; id?: string };
  /** Batch import: skip route revalidation until the batch finishes. */
  skipRevalidate?: boolean;
};

export type CreatePartyResult =
  | { ok: true; party: PartyRecord }
  | { ok: false; message: string };

/** Extras without the primary address or duplicates of each other. */
function dedupeExtraEmails(primary: string, extras: readonly string[]): string[] {
  const merged = mergeAddressLists([primary], extras);
  return primary.trim() ? merged.slice(1) : merged;
}

function createPartyErrorMessage(error: unknown): string {
  if (error instanceof TenantScopeError) return error.message;
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Could not save party. Please try again.";
}

async function createPartyImpl(input: CreatePartyInput): Promise<CreatePartyResult> {
  try {
    const { permissions } = await requireSessionPermissions();
    if (!canMutatePartyFromDocument(permissions, input.kind, input.document)) {
      return { ok: false, message: PERMISSION_DENIED_MESSAGE };
    }

    const parsed = partySchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message || "Invalid party details.",
      };
    }

    const {
      name,
      nameUr = "",
      contactName = "",
      ntn,
      strn,
      phone,
      email = "",
      additionalEmails = [],
      address,
      registrationType,
      cnic = "",
      province = "",
      houseNo,
      meterNo,
      monthlyRent,
      kind,
    } = parsed.data;

    const rentAllowed = await canWriteMonthlyRent(kind, await requireTenantId("Party"));
    const party = await db.party.create({
      data: {
        kind,
        name,
        nameUr,
        contactName,
        ntn: ntn ? normalizeNtn(ntn) : "",
        strn,
        phone,
        email,
        additionalEmails: dedupeExtraEmails(email, additionalEmails),
        address,
        registrationType,
        cnic,
        province,
        ...(input.houseNo !== undefined ? { houseNo: houseNo ?? "" } : {}),
        ...(input.meterNo !== undefined ? { meterNo: meterNo ?? "" } : {}),
        ...(input.monthlyRent !== undefined && rentAllowed ? { monthlyRent: monthlyRent ?? null } : {}),
      },
    });

    if (!input.skipRevalidate) {
      revalidatePath(partyMaintainPath(kind));
      revalidatePath("/");
    }
    return { ok: true, party: partyRecordFromRow(party as Party) };
  } catch (error) {
    if (isPermissionDenied(error)) {
      return { ok: false, message: createPartyErrorMessage(error) };
    }
    return { ok: false, message: createPartyErrorMessage(error) };
  }
}

export type UpdatePartyResult =
  | { ok: true; party: PartyRecord }
  | { ok: false; message: string };

/** Edits an existing customer or vendor. Requires the matching maintain.*.update permission. */
export async function updateParty(
  id: string,
  input: Omit<CreatePartyInput, "document" | "skipRevalidate" | "requireFbr"> & { requireFbr?: boolean },
): Promise<UpdatePartyResult> {
  try {
    const { permissions } = await requireSessionPermissions();
    const tenantId = await requireTenantId("Party");
    const updateKey = (input.kind === "customer" ? "maintain.customers.update" : "maintain.vendors.update") as PermissionKey;
    if (!hasPermission(updateKey, permissions)) {
      return { ok: false, message: PERMISSION_DENIED_MESSAGE };
    }

    const existing = await db.party.findFirst({ where: { id, tenantId, kind: input.kind } });
    if (!existing) return { ok: false, message: "Record not found." };

    const parsed = partySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message || "Invalid party details." };
    }

    const {
      name,
      nameUr = "",
      contactName = "",
      ntn,
      strn,
      phone,
      email = "",
      additionalEmails = [],
      address,
      registrationType,
      cnic = "",
      province = "",
      houseNo,
      meterNo,
      monthlyRent,
      kind,
    } = parsed.data;
    const rentAllowed = await canWriteMonthlyRent(kind, tenantId);
    const party = await db.party.update({
      where: { id: existing.id },
      data: {
        kind,
        name,
        nameUr,
        // Callers that do not send a contact person must not blank the saved one.
        ...(input.contactName !== undefined ? { contactName } : {}),
        ntn: ntn ? normalizeNtn(ntn) : "",
        strn,
        phone,
        email,
        // Callers that do not send the extras (CSV, collections) must not blank the saved ones.
        ...(input.additionalEmails !== undefined ? { additionalEmails: dedupeExtraEmails(email, additionalEmails) } : {}),
        address,
        registrationType,
        cnic,
        province,
        ...(input.houseNo !== undefined ? { houseNo: houseNo ?? "" } : {}),
        ...(input.meterNo !== undefined ? { meterNo: meterNo ?? "" } : {}),
        ...(input.monthlyRent !== undefined && rentAllowed ? { monthlyRent: monthlyRent ?? null } : {}),
      },
    });

    if (kind === "customer") {
      const synced = await syncUpdatedPartyToOpenReceivables(tenantId, existing, party as Party);
      if (synced > 0) {
        invalidateCollectionsCaches();
        clearBillingQueueCache(tenantId);
        revalidatePath("/collections/receivables");
        revalidatePath("/collections/board");
        revalidatePath("/collections/quotations");
        revalidatePath("/collections/whatsapp");
        revalidatePath("/collections/email");
      }
    }

    revalidatePath(partyMaintainPath(kind));
    revalidatePath("/");
    return { ok: true, party: partyRecordFromRow(party as Party) };
  } catch (error) {
    return { ok: false, message: createPartyErrorMessage(error) };
  }
}

export type DeletePartyResult = { ok: true } | { ok: false; message: string };

export type BulkDeletePartiesResult =
  | {
      ok: true;
      deletedIds: string[];
      failed: { id: string; message: string }[];
    }
  | { ok: false; message: string };

function partyMaintainPath(kind: "customer" | "vendor") {
  return kind === "customer" ? "/maintain/clients" : "/maintain/vendors";
}

/**
 * Deletes a customer or vendor. Requires maintain.<kind>s.delete. A party that already appears on a
 * document is kept, so invoice history stays readable.
 */
export async function deleteParty(id: string, kind: "customer" | "vendor"): Promise<DeletePartyResult> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    const tenantId = await requireTenantId("Party");
    const deleteKey = (kind === "customer" ? "maintain.customers.delete" : "maintain.vendors.delete") as PermissionKey;
    if (!hasPermission(deleteKey, permissions)) {
      return { ok: false, message: PERMISSION_DENIED_MESSAGE };
    }
    if (kind === "customer" && user.role === "staff") {
      return { ok: false, message: "Only an admin can delete clients." };
    }

    const existing = await db.party.findFirst({ where: { id, tenantId, kind } });
    if (!existing) return { ok: false, message: "Record not found." };

    const used = await db.document.findFirst({ where: { tenantId, partyId: existing.id } });
    if (used) {
      return {
        ok: false,
        message: "This record is used on a document, so it cannot be deleted. Keep it or remove the documents first.",
      };
    }

    if (kind === "customer") {
      const [usedRec, usedColInvoice, usedBankTxn] = await Promise.all([
        db.receivable.findFirst({ where: { tenantId, partyId: existing.id, deletedAt: null }, select: "id" }),
        db.collectionInvoice.findFirst({
          where: { tenantId, partyId: existing.id, status: { not: "void" } },
          select: "id",
        }).catch(() => null),
        db.bankStatementTransaction.findFirst({ where: { tenantId, partyId: existing.id }, select: "id" }).catch(() => null),
      ]);
      if (usedRec || usedColInvoice || usedBankTxn) {
        return {
          ok: false,
          message: "This client is linked to Collections records, so it cannot be deleted.",
        };
      }
    }

    await db.party.deleteMany({ where: { id: existing.id, tenantId } });
    revalidatePath(partyMaintainPath(kind));
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    return { ok: false, message: createPartyErrorMessage(error) };
  }
}

/**
 * Deletes many customers or vendors in one batched request. Parties referenced by any document
 * are kept intact and reported in `failed`.
 */
export async function deleteParties(
  ids: string[],
  kind: "customer" | "vendor",
): Promise<BulkDeletePartiesResult> {
  try {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { ok: true, deletedIds: [], failed: [] };
    }

    const { user, permissions } = await requireSessionPermissions();
    const tenantId = await requireTenantId("Party");
    const deleteKey = (kind === "customer" ? "maintain.customers.delete" : "maintain.vendors.delete") as PermissionKey;
    if (!hasPermission(deleteKey, permissions)) {
      return { ok: false, message: PERMISSION_DENIED_MESSAGE };
    }
    if (kind === "customer" && user.role === "staff") {
      return { ok: false, message: "Only an admin can delete clients." };
    }

    const [foundParties, usedDocs, usedRecs, usedColInvoices, usedBankTxns] = await Promise.all([
      db.party.findMany({
        where: { id: { in: uniqueIds }, tenantId, kind },
        select: "id",
      }),
      db.document.findMany({
        where: { tenantId, partyId: { in: uniqueIds } },
        select: "partyId",
      }),
      kind === "customer"
        ? db.receivable.findMany({
            where: { tenantId, partyId: { in: uniqueIds }, deletedAt: null },
            select: "partyId",
          })
        : Promise.resolve([]),
      kind === "customer"
        ? db.collectionInvoice
            .findMany({
              where: { tenantId, partyId: { in: uniqueIds }, status: { not: "void" } },
              select: "partyId",
            })
            .catch(() => [])
        : Promise.resolve([]),
      kind === "customer"
        ? db.bankStatementTransaction
            .findMany({
              where: { tenantId, partyId: { in: uniqueIds } },
              select: "partyId",
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const foundSet = new Set(foundParties.map((p) => String(p.id)));
    const usedSet = new Set(usedDocs.map((d) => String(d.partyId ?? "")));
    const usedCollectionSet = new Set(
      [...usedRecs, ...usedColInvoices, ...usedBankTxns].map((r) => String(r.partyId ?? "")),
    );

    const deletableIds: string[] = [];
    const failed: { id: string; message: string }[] = [];

    for (const id of uniqueIds) {
      if (!foundSet.has(id)) {
        failed.push({ id, message: "Record not found." });
      } else if (usedSet.has(id)) {
        failed.push({
          id,
          message:
            "This record is used on a document, so it cannot be deleted. Keep it or remove the documents first.",
        });
      } else if (usedCollectionSet.has(id)) {
        failed.push({
          id,
          message: "This client is linked to Collections records, so it cannot be deleted.",
        });
      } else {
        deletableIds.push(id);
      }
    }

    if (deletableIds.length > 0) {
      await db.party.deleteMany({ where: { id: { in: deletableIds }, tenantId } });
      revalidatePath(partyMaintainPath(kind));
      revalidatePath("/");
    }

    return { ok: true, deletedIds: deletableIds, failed };
  } catch (error) {
    return { ok: false, message: createPartyErrorMessage(error) };
  }
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function checkPartyFbrRegistration(...args: Parameters<typeof checkPartyFbrRegistrationImpl>): ReturnType<typeof checkPartyFbrRegistrationImpl> {
  return meterCpu("action:parties.checkPartyFbrRegistration", () => checkPartyFbrRegistrationImpl(...args));
}

export async function createParty(...args: Parameters<typeof createPartyImpl>): ReturnType<typeof createPartyImpl> {
  return meterCpu("action:parties.createParty", () => createPartyImpl(...args));
}
