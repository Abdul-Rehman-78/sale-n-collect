"use server";

import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { persistCatalogItem } from "@/lib/catalog-item-save";
import { reserveCatalogSkuRange } from "@/lib/catalog-sku-batch";
import { withCatalogWriteLock } from "@/lib/catalog-write-lock";
import { db } from "@/lib/db";
import { blankUrdu } from "@/lib/document-line-urdu";
import {
  buildItemCsvTokenPayload,
  hashItemCsvWrites,
  parseItemCsvText,
  type ItemCsvCommitResult,
  type ItemCsvSource,
  type ItemCsvTokenPayload,
  type ItemCsvWrite,
} from "@/lib/item-csv";
import { resolveHsCodeForItemName } from "@/lib/fbr-hs-lookup";
import { loadFbrHsReferenceRows } from "@/lib/fbr-hs-reference";
import { resolveItemsWorkspaceAccess, validateItemInput, type ItemInput } from "@/lib/items-workspace";
import { hasPermission } from "@/lib/permissions/require";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { listTenantRecords } from "@/lib/tenant-records";
import { requireTenantId } from "@/lib/tenant-scope";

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

const tokenPayloadSchema = z.object({
  v: z.literal(1),
  kind: z.literal("items"),
  batchId: z.string().min(1),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  sha256: z.string().min(1),
  expiresAt: z.number().finite(),
  source: z.literal("inventory").optional(),
  writes: z.array(
    z.object({
      row: z.number().int().positive(),
      action: z.enum(["create", "update"]),
      id: z.string().optional(),
      input: z.object({
        itemType: z.enum(["product", "service"]).default("product"),
        name: z.string(),
        nameUr: z.string().default(""),
        sku: z.string(),
        barcode: z.string(),
        hsCode: z.string(),
        uomId: z.string(),
        taxRate: z.number(),
        saleRate: z.number(),
        purchaseRate: z.number(),
        reorderLevel: z.number(),
        locationId: z.string().nullable(),
        qtyPricingEnabled: z.boolean().default(false),
        qtyPricingQty: z.number().default(0),
        qtyPricingRate: z.number().default(0),
      }),
    }),
  ),
});

function batchResultKey(batchId: string) {
  return `csv_import_batch_${batchId}`;
}

export type ItemCsvPreview = {
  token: string;
  createCount: number;
  updateCount: number;
  skipCount: number;
  rows: Array<
    | { row: number; status: "ready"; action: "create" | "update"; name: string; sku: string }
    | { row: number; status: "skipped"; name: string; reason: string; sku: string }
  >;
};

export async function previewItemCsv(
  csvText: string,
  options?: { source?: ItemCsvSource },
): Promise<{ ok: true; data: ItemCsvPreview } | { ok: false; message: string }> {
  const { user, permissions } = await requireSessionPermissions();
  const inventorySource = options?.source === "inventory";

  try {
    if (inventorySource) {
      guardPermission("inventory.csv_import.view" as PermissionKey, permissions);
      guardPermission("inventory.add.create" as PermissionKey, permissions);
    } else {
      guardPermission("maintain.items.view" as PermissionKey, permissions);
    }

    const [items, units] = await Promise.all([
      listTenantRecords("Item"),
      listTenantRecords("Uom"),
    ]);
    const locations: Awaited<ReturnType<typeof listTenantRecords<"Location">>> = [];
    const maintainAccess = resolveItemsWorkspaceAccess(permissions);
    const csvAccess = inventorySource
      ? {
          canCreate: hasPermission("inventory.add.create" as PermissionKey, permissions),
          canUpdate: false,
        }
      : {
          canCreate: maintainAccess.itemCreate,
          canUpdate: maintainAccess.itemUpdate,
        };
    const parseOptions = inventorySource
      ? { createOnly: true, inventoryCreate: true }
      : {};
    const parsed = parseItemCsvText(csvText, { items, units, locations }, csvAccess, parseOptions);
    if (!parsed.ok) return { ok: false, message: parsed.message };

    const tenantId = await requireTenantId("Item");
    const batchId = crypto.randomUUID();
    const payload = buildItemCsvTokenPayload(
      parsed.writes,
      tenantId,
      user.id,
      batchId,
      inventorySource ? "inventory" : undefined,
    );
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

function parseToken(token: string): ItemCsvTokenPayload {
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
  if (payload.sha256 !== hashItemCsvWrites(payload.writes)) {
    throw new Error("Invalid preview. Import the file again.");
  }
  return payload;
}

function normalizeCreatePayload(
  input: ItemInput,
  sku: string,
): ItemInput & { sku: string } {
  return {
    ...input,
    ...(input.itemType === "service"
      ? { qtyPricingEnabled: false, qtyPricingQty: 0, qtyPricingRate: 0 }
      : {}),
    sku,
    nameUr: blankUrdu(input.nameUr),
  };
}

async function commitCreatesBatch(
  creates: ItemCsvWrite[],
  inventorySource: boolean,
): Promise<{
  created: number;
  failed: number;
  rows: Array<{ order: number; row: ItemCsvCommitResult["rows"][number] }>;
}> {
  const repo = db.item as unknown as {
    createMany: (opts: { data: Array<ItemInput & { sku: string }> }) => Promise<unknown>;
    create: (opts: { data: ItemInput & { sku: string } }) => Promise<{ sku: string }>;
  };

  return withCatalogWriteLock(async (checkpoint) => {
    const needsLocationCheck = creates.some((write) => Boolean(write.input.locationId));
    const [items, units, locations] = await Promise.all([
      listTenantRecords("Item"),
      listTenantRecords("Uom"),
      needsLocationCheck ? listTenantRecords("Location") : Promise.resolve([]),
      inventorySource ? loadFbrHsReferenceRows().catch(() => []) : Promise.resolve([]),
    ]);

    const uomIds = new Set(units.map((unit) => unit.id));
    const locationIds = new Set(locations.map((loc) => loc.id));
    const existingSkus = new Set(items.map((item) => item.sku.trim().toLowerCase()).filter(Boolean));
    const existingNames = new Set(
      items
        .filter((item) => item.sku.trim().toLowerCase() !== "misc")
        .map((item) => item.name.trim().toLowerCase()),
    );

    const outRows: Array<{ order: number; row: ItemCsvCommitResult["rows"][number] }> = [];
    const validCreates: Array<{ order: number; write: ItemCsvWrite; values: ItemInput }> = [];

    for (let order = 0; order < creates.length; order += 1) {
      const write = creates[order]!;
      const parsed = validateItemInput(write.input);
      if (!parsed.ok) {
        outRows.push({
          order,
          row: {
            row: write.row,
            status: "failed",
            name: write.input.name,
            message: Object.values(parsed.fields)[0] ?? "Check the highlighted fields.",
          },
        });
        continue;
      }

      const values = parsed.values;
      if (
        inventorySource &&
        !values.sku.trim() &&
        existingNames.has(values.name.trim().toLowerCase())
      ) {
        outRows.push({
          order,
          row: {
            row: write.row,
            status: "failed",
            name: write.input.name,
            message: "An item with this name already exists in the catalog.",
          },
        });
        continue;
      }

      const skuKey = values.sku.trim().toLowerCase();
      if (skuKey && existingSkus.has(skuKey)) {
        outRows.push({
          order,
          row: {
            row: write.row,
            status: "failed",
            name: write.input.name,
            message: "Choose a different SKU or leave it blank to generate one.",
          },
        });
        continue;
      }

      if (!uomIds.has(values.uomId)) {
        outRows.push({
          order,
          row: {
            row: write.row,
            status: "failed",
            name: write.input.name,
            message: "Choose an available unit of measure.",
          },
        });
        continue;
      }

      if (values.locationId && !locationIds.has(values.locationId)) {
        outRows.push({
          order,
          row: {
            row: write.row,
            status: "failed",
            name: write.input.name,
            message: "Choose an available location.",
          },
        });
        continue;
      }

      if (skuKey) existingSkus.add(skuKey);
      if (inventorySource) existingNames.add(values.name.trim().toLowerCase());
      validCreates.push({ order, write, values });
    }

    if (validCreates.length === 0) {
      return { created: 0, failed: outRows.length, rows: outRows };
    }

    const resolvedHs = inventorySource
      ? await Promise.all(
          validCreates.map((entry) =>
            entry.values.hsCode.trim()
              ? Promise.resolve(entry.values.hsCode)
              : resolveHsCodeForItemName(entry.values.name).then((hs) => hs ?? ""),
          ),
        )
      : validCreates.map((entry) => entry.values.hsCode);

    const blankIndices: number[] = [];
    for (let i = 0; i < validCreates.length; i += 1) {
      if (!validCreates[i]!.values.sku.trim()) blankIndices.push(i);
    }
    const reservedSkus = await reserveCatalogSkuRange(blankIndices.length, items);
    const skuByIndex = new Map<number, string>();
    blankIndices.forEach((idx, pos) => skuByIndex.set(idx, reservedSkus[pos]!));

    await checkpoint();

    const batchEntries = validCreates.map((entry, idx) => ({
      order: entry.order,
      row: entry.write.row,
      name: entry.write.input.name,
      payload: normalizeCreatePayload(
        { ...entry.values, hsCode: resolvedHs[idx] ?? "" },
        entry.values.sku.trim() || skuByIndex.get(idx)!,
      ),
    }));

    let created = 0;
    let failed = outRows.length;

    const insertOneByOne = async (slice: typeof batchEntries) => {
      for (const entry of slice) {
        try {
          await repo.create({ data: entry.payload });
          created += 1;
          outRows.push({
            order: entry.order,
            row: { row: entry.row, status: "created", name: entry.name },
          });
        } catch (error) {
          failed += 1;
          outRows.push({
            order: entry.order,
            row: {
              row: entry.row,
              status: "failed",
              name: entry.name,
              message: errorMessage(error),
            },
          });
        }
      }
    };

    for (let offset = 0; offset < batchEntries.length; offset += 100) {
      const chunk = batchEntries.slice(offset, offset + 100);
      try {
        await repo.createMany({ data: chunk.map((entry) => entry.payload) });
        created += chunk.length;
        for (const entry of chunk) {
          outRows.push({
            order: entry.order,
            row: { row: entry.row, status: "created", name: entry.name },
          });
        }
      } catch {
        await insertOneByOne(chunk);
      }
    }

    return { created, failed, rows: outRows };
  });
}

export async function commitItemCsv(
  token: string,
): Promise<{ ok: true; data: ItemCsvCommitResult } | { ok: false; message: string }> {
  const { user, permissions } = await requireSessionPermissions();

  try {
    const payload = parseToken(token);
    const inventorySource = payload.source === "inventory";
    if (inventorySource) {
      guardPermission("inventory.csv_import.view" as PermissionKey, permissions);
      guardPermission("inventory.add.create" as PermissionKey, permissions);
    } else {
      guardPermission("maintain.items.view" as PermissionKey, permissions);
    }
    const access = inventorySource
      ? {
          itemCreate: hasPermission("inventory.add.create" as PermissionKey, permissions),
          itemUpdate: false,
        }
      : resolveItemsWorkspaceAccess(permissions);
    const tenantId = await requireTenantId("Item");
    if (payload.tenantId !== tenantId || payload.userId !== user.id) {
      throw new Error("Invalid preview. Import the file again.");
    }
    if (payload.expiresAt < Date.now()) {
      throw new Error("This preview expired. Import the file again.");
    }

    const cached = await getAppSetting(batchResultKey(payload.batchId));
    if (cached) {
      return { ok: true, data: JSON.parse(cached) as ItemCsvCommitResult };
    }

    const hasBatchInsert =
      typeof (db.item as unknown as { createMany?: unknown }).createMany === "function";

    if (
      hasBatchInsert &&
      access.itemCreate &&
      payload.writes.length > 0 &&
      payload.writes.every((write) => write.action === "create")
    ) {
      const batch = await commitCreatesBatch(payload.writes, inventorySource);
      batch.rows.sort((a, b) => a.order - b.order);
      const data: ItemCsvCommitResult = {
        created: batch.created,
        updated: 0,
        failed: batch.failed,
        skipped: 0,
        rows: batch.rows.map((entry) => entry.row),
      };
      await setAppSetting(batchResultKey(payload.batchId), JSON.stringify(data));
      if (batch.created > 0) {
        revalidatePath("/maintain/items");
        revalidatePath("/add-inventory");
        revalidatePath("/add-inventory/view");
      }
      return { ok: true, data };
    }

    const rows: ItemCsvCommitResult["rows"] = [];
    let created = 0;
    let updated = 0;
    let failed = 0;
    let anyWritten = false;

    for (const write of payload.writes) {
      if (write.action === "create" && !access.itemCreate) {
        failed += 1;
        rows.push({
          row: write.row,
          status: "failed",
          name: write.input.name,
          message: "permission_denied",
        });
        continue;
      }
      if (write.action === "update" && !access.itemUpdate) {
        failed += 1;
        rows.push({
          row: write.row,
          status: "failed",
          name: write.input.name,
          message: "permission_denied",
        });
        continue;
      }

      let input = write.input;
      if (
        inventorySource &&
        write.action === "create" &&
        !input.hsCode.trim()
      ) {
        input = {
          ...input,
          hsCode: (await resolveHsCodeForItemName(input.name)) ?? "",
        };
      }

      let result: Awaited<ReturnType<typeof persistCatalogItem>>;
      try {
        result = await persistCatalogItem(
          input,
          write.action === "create" ? undefined : write.id,
          undefined,
          inventorySource && write.action === "create" ? { rejectDuplicateName: true } : undefined,
        );
      } catch (error) {
        failed += 1;
        rows.push({
          row: write.row,
          status: "failed",
          name: write.input.name,
          message: errorMessage(error),
        });
        continue;
      }
      if (!result.ok) {
        failed += 1;
        rows.push({
          row: write.row,
          status: "failed",
          name: write.input.name,
          message: Object.values(result.fields ?? {})[0] ?? result.message,
        });
        continue;
      }

      anyWritten = true;
      if (write.action === "create") {
        created += 1;
        rows.push({ row: write.row, status: "created", name: write.input.name });
      } else {
        updated += 1;
        rows.push({ row: write.row, status: "updated", name: write.input.name });
      }
    }

    const data: ItemCsvCommitResult = {
      created,
      updated,
      failed,
      skipped: 0,
      rows,
    };

    await setAppSetting(batchResultKey(payload.batchId), JSON.stringify(data));
    if (anyWritten) {
      revalidatePath("/maintain/items");
      revalidatePath("/add-inventory");
      revalidatePath("/add-inventory/view");
    }
    return { ok: true, data };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}
