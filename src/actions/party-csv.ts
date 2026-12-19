"use server";

import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAppSetting } from "@/lib/app-settings";
import { listAllTenantParties, listMaster } from "@/lib/lookups";
import { getSupabase } from "@/lib/supabase/server";
import {
  buildPartyCsvTokenPayload,
  hashPartyCsvWrites,
  parsePartyCsvText,
  partyCsvCreatePermission,
  partyCsvDbWriteFields,
  partyCsvFilename,
  partyCsvRevalidatePath,
  partyCsvUpdatePermission,
  partyCsvViewPermission,
  serializePartyCsv,
  type PartyCsvCommitResult,
  type PartyCsvKind,
  type PartyCsvTokenPayload,
} from "@/lib/party-csv";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { db } from "@/lib/db";
import { isPartyBillFieldsGranted } from "@/lib/party-bill-fields";
import { PLATFORM_TENANT, requireTenantId } from "@/lib/tenant-scope";

export type { PartyCsvKind } from "@/lib/party-csv";
import type { Party } from "@/types/database";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Could not import this file. Please try again.";

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("Session signing is not configured.");
  return value;
}

function signature(body: string) {
  return createHmac("sha256", secret()).update(`csv-import:${body}`).digest("base64url");
}

const writeDataSchema = z.object({
  kind: z.enum(["customer", "vendor"]),
  name: z.string(),
  ntn: z.string(),
  cnic: z.string(),
  strn: z.string(),
  phone: z.string(),
  address: z.string(),
  registrationType: z.enum(["Registered", "Unregistered"]),
  province: z.string(),
  houseNo: z.string().optional(),
  monthlyRent: z.number().nullable().optional(),
});

const tokenPayloadSchema = z.object({
  v: z.literal(1),
  kind: z.enum(["customer", "vendor"]),
  batchId: z.string().min(1),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  sha256: z.string().min(1),
  expiresAt: z.number().finite(),
  writes: z.array(
    z.object({
      row: z.number().int().positive(),
      action: z.enum(["create", "update"]),
      id: z.string().optional(),
      data: writeDataSchema,
    }),
  ),
});

function batchResultKey(batchId: string) {
  return `csv_import_batch_${batchId}`;
}

function toExisting(party: Party) {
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
    houseNo: party.houseNo ?? "",
    monthlyRent: party.monthlyRent ?? null,
  };
}

async function isRentalBillEnabledForPartyCsv(kind: PartyCsvKind, tenantId: string): Promise<boolean> {
  if (kind !== "customer" || !tenantId || tenantId === PLATFORM_TENANT) return false;
  return isPartyBillFieldsGranted(tenantId);
}

function resolvePartyAccess(kind: PartyCsvKind, permissions: { keys: ReadonlySet<PermissionKey> }) {
  return {
    canCreate: permissions.keys.has(partyCsvCreatePermission(kind)),
    canUpdate: permissions.keys.has(partyCsvUpdatePermission(kind)),
  };
}

export type PartyCsvExport = {
  csv: string;
  filename: string;
  rowCount: number;
};

export async function exportPartyCsv(
  kind: PartyCsvKind,
): Promise<{ ok: true; data: PartyCsvExport } | { ok: false; message: string }> {
  try {
    const { permissions } = await requireSessionPermissions();
    guardPermission(partyCsvViewPermission(kind), permissions);

    const tenantId = await requireTenantId("Party");
    const includeRental = await isRentalBillEnabledForPartyCsv(kind, tenantId);
    const entity = kind === "customer" ? "customers" : "vendors";
    const rows = await listMaster(entity, { includeRentalFields: includeRental });
    const csv = serializePartyCsv(
      rows.map((row) => toExisting(row as Party)),
      { includeRental },
    );

    return {
      ok: true,
      data: {
        csv,
        filename: partyCsvFilename(kind),
        rowCount: rows.length,
      },
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

export type PartyCsvPreview = {
  token: string;
  createCount: number;
  updateCount: number;
  skipCount: number;
  rows: Array<
    | { row: number; status: "ready"; action: "create" | "update"; name: string }
    | { row: number; status: "skipped"; name: string; reason: string }
  >;
};

export async function previewPartyCsv(
  kind: PartyCsvKind,
  csvText: string,
): Promise<{ ok: true; data: PartyCsvPreview } | { ok: false; message: string }> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    guardPermission(partyCsvViewPermission(kind), permissions);

    const tenantId = await requireTenantId("Party");
    // Query raw tenant parties without deduping so DB duplicate detection and sandbox checks see every record.
    const [existingRows, allowRental] = await Promise.all([
      listAllTenantParties({
        kind,
        select: "id,kind,name,ntn,cnic,strn,phone,email,address,registrationType,province,houseNo,monthlyRent",
      }),
      isRentalBillEnabledForPartyCsv(kind, tenantId),
    ]);
    const existing = existingRows.map((row) => toExisting(row as Party));
    const access = resolvePartyAccess(kind, permissions);

    const parsed = parsePartyCsvText(csvText, kind, existing, access, { allowRental });
    if (!parsed.ok) return { ok: false, message: parsed.message };

    const batchId = crypto.randomUUID();
    const payload = buildPartyCsvTokenPayload(kind, parsed.writes, tenantId, user.id, batchId);
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");

    return {
      ok: true,
      data: {
        token: `${body}.${signature(body)}`,
        createCount: parsed.createCount,
        updateCount: parsed.updateCount,
        skipCount: parsed.skipCount,
        rows: parsed.previewRows,
      },
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

function parseToken(token: string): PartyCsvTokenPayload {
  if (typeof token !== "string") throw new Error("Invalid preview. Import the file again.");
  const [body, provided, extra] = token.split(".");
  if (!body || !provided || extra) throw new Error("Invalid preview. Import the file again.");
  const expected = signature(body);
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("Invalid preview. Import the file again.");
  }
  const payload = tokenPayloadSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString()));
  if (payload.sha256 !== hashPartyCsvWrites(payload.writes)) {
    throw new Error("Invalid preview. Import the file again.");
  }
  return payload;
}

export async function commitPartyCsv(
  kind: PartyCsvKind,
  token: string,
): Promise<{ ok: true; data: PartyCsvCommitResult } | { ok: false; message: string }> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    guardPermission(partyCsvViewPermission(kind), permissions);
    const access = resolvePartyAccess(kind, permissions);

    const payload = parseToken(token);
    if (payload.kind !== kind) throw new Error("Invalid preview. Import the file again.");

    const tenantId = await requireTenantId("Party");
    if (payload.tenantId !== tenantId || payload.userId !== user.id) {
      throw new Error("Invalid preview. Import the file again.");
    }
    if (payload.expiresAt < Date.now()) {
      throw new Error("This preview expired. Import the file again.");
    }

    const cached = await getAppSetting(batchResultKey(payload.batchId));
    if (cached) {
      return { ok: true, data: JSON.parse(cached) as PartyCsvCommitResult };
    }

    const rowResults = new Map<number, PartyCsvCommitResult["rows"][number]>();
    let created = 0;
    let updated = 0;
    let failed = 0;
    let anyWritten = false;
    const pendingCreates: {
      row: number;
      name: string;
      payload: Record<string, unknown>;
    }[] = [];
    const pendingUpdates: {
      row: number;
      id: string;
      name: string;
      fields: ReturnType<typeof partyCsvDbWriteFields>;
    }[] = [];

    for (const write of payload.writes) {
      if (write.action === "create" && !access.canCreate) {
        failed += 1;
        rowResults.set(write.row, {
          row: write.row,
          status: "failed",
          name: write.data.name,
          message: "permission_denied",
        });
        continue;
      }
      if (write.action === "update" && !access.canUpdate) {
        failed += 1;
        rowResults.set(write.row, {
          row: write.row,
          status: "failed",
          name: write.data.name,
          message: "permission_denied",
        });
        continue;
      }

      const fields = partyCsvDbWriteFields(write.data);

      if (write.action === "create") {
        pendingCreates.push({
          row: write.row,
          name: write.data.name,
          payload: {
            tenantId,
            kind: write.data.kind,
            ...fields,
          },
        });
      } else {
        pendingUpdates.push({
          row: write.row,
          id: write.id!,
          name: write.data.name,
          fields,
        });
      }
    }

    const UPDATE_CONCURRENCY = 50;

    async function runCreates() {
      if (pendingCreates.length === 0) return;
      try {
        await db.party.createMany({ data: pendingCreates.map((entry) => entry.payload) });
        created += pendingCreates.length;
        anyWritten = true;
        for (const entry of pendingCreates) {
          rowResults.set(entry.row, { row: entry.row, status: "created", name: entry.name });
        }
      } catch {
        for (const entry of pendingCreates) {
          try {
            await db.party.create({ data: entry.payload });
            created += 1;
            anyWritten = true;
            rowResults.set(entry.row, { row: entry.row, status: "created", name: entry.name });
          } catch {
            failed += 1;
            rowResults.set(entry.row, {
              row: entry.row,
              status: "failed",
              name: entry.name,
              message: "write_failed",
            });
          }
        }
      }
    }

    async function runUpdates() {
      const sb = getSupabase();
      for (let i = 0; i < pendingUpdates.length; i += UPDATE_CONCURRENCY) {
        const chunk = pendingUpdates.slice(i, i + UPDATE_CONCURRENCY);
        await Promise.all(
          chunk.map(async (entry) => {
            try {
              const { error } = await sb
                .from("Party")
                .update(entry.fields)
                .eq("id", entry.id)
                .eq("tenantId", tenantId)
                .select("id")
                .single();
              if (error) throw error;
              updated += 1;
              anyWritten = true;
              rowResults.set(entry.row, { row: entry.row, status: "updated", name: entry.name });
            } catch {
              failed += 1;
              rowResults.set(entry.row, {
                row: entry.row,
                status: "failed",
                name: entry.name,
                message: "write_failed",
              });
            }
          }),
        );
      }
    }

    await Promise.all([runCreates(), runUpdates()]);

    const rows = Array.from(rowResults.values()).sort((a, b) => a.row - b.row);

    const data: PartyCsvCommitResult = {
      created,
      updated,
      skipped: failed,
      rows,
    };

    await db.appSetting.create({
      data: { tenantId, key: batchResultKey(payload.batchId), value: JSON.stringify(data) },
    });
    if (anyWritten) revalidatePath(partyCsvRevalidatePath(kind));
    return { ok: true, data };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}
