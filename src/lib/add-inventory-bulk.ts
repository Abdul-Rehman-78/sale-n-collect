import { z } from "zod";

export const bulkAddInventoryInputRowSchema = z.object({
  rowIndex: z.number().int().min(0),
  name: z.string().max(500),
  saleRate: z.number().finite().min(0).optional(),
  qtyPricingEnabled: z.boolean().optional(),
  qtyPricingQty: z.number().finite().min(0).optional(),
  hsCode: z.string().max(64).optional(),
  hsManual: z.boolean().optional(),
});

export type BulkAddInventoryInputRow = z.infer<typeof bulkAddInventoryInputRowSchema>;

export type BulkAddInventoryRowOutcome =
  | { rowIndex: number; name: string; status: "created"; sku: string }
  | { rowIndex: number; name: string; status: "skipped"; message: string }
  | { rowIndex: number; name: string; status: "failed"; message: string };

export function rowHasBulkInventoryContent(row: {
  name: string;
  saleRate?: number;
  hsCode?: string;
  qtyPricingEnabled?: boolean;
  qtyPricingQty?: number;
}): boolean {
  const name = row.name.trim();
  if (name.length > 0) return true;
  if ((row.saleRate ?? 0) > 0) return true;
  if ((row.hsCode ?? "").trim().length > 0) return true;
  if (row.qtyPricingEnabled && (row.qtyPricingQty ?? 0) > 0) return true;
  return false;
}

export function validateBulkAddInventoryInputRow(
  raw: unknown,
): { ok: true; row: BulkAddInventoryInputRow } | { ok: false; message: string } {
  const parsed = bulkAddInventoryInputRowSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, message: "Invalid row data." };
  }
  const row = parsed.data;
  const name = row.name.trim();
  if (!name) {
    if (rowHasBulkInventoryContent(row)) {
      return { ok: false, message: "Enter an item name." };
    }
    return { ok: false, message: "Empty row." };
  }
  return { ok: true, row: { ...row, name } };
}

export function normalizeManualHsCode(hsCode: string | undefined): string {
  return (hsCode ?? "").trim();
}

export async function resolveBulkRowHsCode(
  name: string,
  hsCode: string | undefined,
  hsManual: boolean | undefined,
  lookup: (itemName: string) => Promise<string | null>,
): Promise<string> {
  if (hsManual) return normalizeManualHsCode(hsCode);
  if (name.trim().length < 3) return "";
  const resolved = await lookup(name);
  return resolved ?? "";
}

export function buildBulkAddQtyPricingFields(row: {
  saleRate?: number;
  qtyPricingEnabled?: boolean;
  qtyPricingQty?: number;
}): {
  qtyPricingEnabled: boolean;
  qtyPricingQty: number;
  qtyPricingRate: number;
  stockError?: string;
} {
  const qtyPricingEnabled = Boolean(row.qtyPricingEnabled);
  const qtyPricingQty = qtyPricingEnabled ? (row.qtyPricingQty ?? 0) : 0;
  if (qtyPricingEnabled && qtyPricingQty <= 0) {
    return {
      qtyPricingEnabled,
      qtyPricingQty,
      qtyPricingRate: 0,
      stockError: "Enter a stock quantity.",
    };
  }
  return {
    qtyPricingEnabled,
    qtyPricingQty,
    qtyPricingRate: 0,
  };
}
