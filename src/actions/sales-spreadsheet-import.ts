"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { importFailureMessage } from "@/lib/purchase-import/import-failure";
import {
  previewSalesSpreadsheetImport,
  readSalesSpreadsheetPreviewGrid,
  type SalesSpreadsheetGridPreviewResult,
  type SalesSpreadsheetPreviewResult,
} from "@/lib/sales-import/preview-spreadsheet-import";

async function readSalesSpreadsheetGridImpl(formData: FormData): Promise<SalesSpreadsheetGridPreviewResult> {
  try {
    return await readSalesSpreadsheetPreviewGrid(formData);
  } catch (error) {
    return { ok: false, message: importFailureMessage(error) };
  }
}

async function previewSalesSpreadsheetImpl(formData: FormData): Promise<SalesSpreadsheetPreviewResult> {
  try {
    return await previewSalesSpreadsheetImport(formData);
  } catch (error) {
    return { ok: false, message: importFailureMessage(error) };
  }
}

export async function readSalesSpreadsheetGrid(
  ...args: Parameters<typeof readSalesSpreadsheetGridImpl>
): ReturnType<typeof readSalesSpreadsheetGridImpl> {
  return meterCpu("action:sales-spreadsheet-import.readSalesSpreadsheetGrid", () =>
    readSalesSpreadsheetGridImpl(...args),
  );
}

export async function previewSalesSpreadsheet(
  ...args: Parameters<typeof previewSalesSpreadsheetImpl>
): ReturnType<typeof previewSalesSpreadsheetImpl> {
  return meterCpu("action:sales-spreadsheet-import.previewSalesSpreadsheet", () =>
    previewSalesSpreadsheetImpl(...args),
  );
}
