"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { listMaster } from "@/lib/lookups";
import {
  buildPartyCsvWrite,
  partyCsvCreatePermission,
  partyCsvDbWriteFields,
  partyCsvRevalidatePath,
  partyCsvViewPermission,
  type PartyCsvExisting,
  type PartyCsvKind,
} from "@/lib/party-csv";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { isPartyBillFieldsGranted } from "@/lib/party-bill-fields";
import { PLATFORM_TENANT, requireTenantId } from "@/lib/tenant-scope";
import type { Party } from "@/types/database";

export type BulkPartyRowInput = {
  name: string;
  nameUr: string;
  /** Optional contact person ("Attention: ..."). Older callers omit it. */
  contactName?: string;
  /** Optional property number for Monthly Rental Bill enabled companies. */
  houseNo?: string;
  /** Optional monthly rent for Monthly Rental Bill enabled companies. */
  monthlyRent?: string;
  /** Optional contact email. */
  email?: string;
  /** Optional meter number, saved for customers only. */
  meterNo?: string;
  ntn: string;
  cnic: string;
  strn: string;
  registrationType: string;
  province: string;
  phone: string;
  address: string;
};

export type BulkPartyRowResult = {
  /** Position of the row in the submitted array. */
  index: number;
  status: "created" | "skipped" | "failed";
  message: string;
};

export type BulkPartySaveResult =
  | { ok: true; created: number; results: BulkPartyRowResult[] }
  | { ok: false; message: string };

const MAX_ROWS_PER_SAVE = 200;

const REASON_MESSAGES: Record<string, string> = {
  missing_name: "Name is required",
  duplicate_ntn: "Same NTN and name repeats in this list",
  duplicate_cnic: "Same CNIC and name repeats in this list",
  duplicate_name: "Name repeats in this list",
  invalid_registration: "Registration must be Registered or Unregistered",
  sandbox_fixture: "Reserved FBR sandbox buyer name",
  permission_denied: "You do not have permission to add records",
};

function reasonMessage(reason: string) {
  return REASON_MESSAGES[reason] ?? reason;
}

function toExisting(party: Party): PartyCsvExisting {
  return {
    id: party.id,
    kind: party.kind,
    name: party.name,
    ntn: party.ntn,
    cnic: party.cnic,
    strn: party.strn,
    phone: party.phone,
    address: party.address,
    registrationType: party.registrationType,
    province: party.province,
    email: party.email,
  };
}

/**
 * Saves many customers or vendors from the entry grid in one request.
 * Each row goes through the same validation and duplicate checks as CSV import.
 * Rows that match an existing record are skipped, never overwritten.
 */
export async function bulkSavePartyRows(
  kind: PartyCsvKind,
  rows: BulkPartyRowInput[],
): Promise<BulkPartySaveResult> {
  try {
    const { permissions } = await requireSessionPermissions();
    guardPermission(partyCsvViewPermission(kind), permissions);
    if (!permissions.keys.has(partyCsvCreatePermission(kind))) {
      return { ok: false, message: "You do not have permission to add records." };
    }
    if (rows.length === 0) return { ok: false, message: "Nothing to save." };
    if (rows.length > MAX_ROWS_PER_SAVE) {
      return { ok: false, message: `Save up to ${MAX_ROWS_PER_SAVE} rows at a time.` };
    }

    const tenantId = await requireTenantId("Party");
    const entity = kind === "customer" ? "customers" : "vendors";
    const [existingRows, rentalBillEnabled] = await Promise.all([
      listMaster(entity),
      kind === "customer" && tenantId !== PLATFORM_TENANT
        ? isPartyBillFieldsGranted(tenantId)
        : Promise.resolve(false),
    ]);
    const existing = (existingRows as Party[]).map(toExisting);
    const access = { canCreate: true, canUpdate: true };

    const resultsByIndex = new Map<number, BulkPartyRowResult>();
    const pendingCreates: {
      index: number;
      payload: Record<string, unknown>;
    }[] = [];

    for (let index = 0; index < rows.length; index += 1) {
      const input = rows[index]!;
      const cells = [
        input.name,
        input.ntn,
        input.cnic,
        input.strn,
        input.registrationType,
        input.province,
        input.phone,
        input.address,
        ...(rentalBillEnabled ? [input.houseNo ?? "", input.monthlyRent ?? ""] : []),
      ];
      if (cells.every((cell) => !cell.trim()) && !input.nameUr.trim() && !(input.contactName ?? "").trim()) continue;

      const built = buildPartyCsvWrite(cells, kind, existing, access, {
        hasRentalColumns: rentalBillEnabled,
        email: input.email ?? "",
        meterNo: kind === "customer" ? (input.meterNo ?? "") : "",
      });
      if (!built.ok) {
        resultsByIndex.set(index, { index, status: "skipped", message: reasonMessage(built.reason) });
        continue;
      }
      if (built.write.action === "update") {
        resultsByIndex.set(index, { index, status: "skipped", message: "Already exists" });
        continue;
      }

      const data = built.write.data;
      const tempId = crypto.randomUUID();
      pendingCreates.push({
        index,
        payload: {
          id: tempId,
          tenantId,
          kind: data.kind,
          ...partyCsvDbWriteFields(data),
          nameUr: input.nameUr.trim(),
          contactName: (input.contactName ?? "").trim().slice(0, 150),
        },
      });
      // Later rows in this batch are checked against rows queued earlier in the same batch.
      existing.push({
        id: tempId,
        kind: data.kind,
        name: data.name,
        ntn: data.ntn,
        cnic: data.cnic,
        strn: data.strn,
        phone: data.phone,
        address: data.address,
        registrationType: data.registrationType,
        province: data.province,
      });
    }

    let created = 0;
    if (pendingCreates.length > 0) {
      try {
        await db.party.createMany({ data: pendingCreates.map((entry) => entry.payload) });
        for (const entry of pendingCreates) {
          created += 1;
          resultsByIndex.set(entry.index, { index: entry.index, status: "created", message: "Saved" });
        }
      } catch {
        // Fallback per-row insert so one bad row never discards valid neighbors.
        for (const entry of pendingCreates) {
          try {
            await db.party.create({ data: entry.payload });
            created += 1;
            resultsByIndex.set(entry.index, { index: entry.index, status: "created", message: "Saved" });
          } catch {
            resultsByIndex.set(entry.index, {
              index: entry.index,
              status: "failed",
              message: "Could not save this row",
            });
          }
        }
      }
    }

    const results = Array.from(resultsByIndex.values()).sort((a, b) => a.index - b.index);

    if (created > 0) {
      revalidatePath(partyCsvRevalidatePath(kind));
      revalidatePath("/maintain/[entity]", "page");
    }
    return { ok: true, created, results };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not save these records.",
    };
  }
}
