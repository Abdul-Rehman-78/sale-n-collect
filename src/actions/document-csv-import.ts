"use server";

import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { saveDocument } from "@/actions/documents";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import {
  assertCsvImportTokenPayload,
  csvImportBatchSettingKey,
  hashDocumentCsvCommitPayload,
  parseDocumentCsvImport,
  summarizeDocumentCsvReady,
  type CsvImportTokenPayload,
  type DocumentCsvReadySummary,
  type DocumentCsvCommitRow,
  type DocumentCsvImportType,
  DOCUMENT_CSV_IMPORT_TYPES,
} from "@/lib/document-csv/import";
import { documentEditorLookups } from "@/lib/lookups";
import { documentActionKey, documentViewKey } from "@/lib/permissions/document-actions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

const TOKEN_TTL_MS = 15 * 60_000;

function batchPayloadKey(batchId: string) {
  return `${csvImportBatchSettingKey(batchId)}_payload`;
}

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Could not import this CSV. Please try again.";

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("Session signing is not configured.");
  return value;
}

function signTokenBody(body: string) {
  return createHmac("sha256", secret()).update(`document-csv-import:${body}`).digest("base64url");
}

function encodeToken(payload: CsvImportTokenPayload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signTokenBody(body)}`;
}

function decodeToken(token: string): CsvImportTokenPayload {
  const [body, provided, extra] = token.split(".");
  if (!body || !provided || extra) throw new Error("Invalid import preview.");
  const expected = signTokenBody(body);
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error("Invalid import preview.");
  return JSON.parse(Buffer.from(body, "base64url").toString()) as CsvImportTokenPayload;
}

export type { DocumentCsvReadySummary };

export type DocumentCsvPreviewResult =
  | {
      ok: true;
      readyCount: number;
      skipCount: number;
      ready: DocumentCsvReadySummary[];
      skipped: { groupKey: string; reason: string; message?: string }[];
      token: string;
    }
  | { ok: false; message: string };

export type DocumentCsvCommitResult =
  | {
      ok: true;
      replay: boolean;
      created: number;
      failed: number;
      results: {
        groupKey: string;
        status: "created" | "failed";
        number?: string;
        id?: string;
        message?: string;
      }[];
    }
  | { ok: false; message: string };

function isImportType(type: string): type is DocumentCsvImportType {
  return (DOCUMENT_CSV_IMPORT_TYPES as readonly string[]).includes(type);
}

async function loadImportContext() {
  const { parties, items } = await documentEditorLookups();
  return {
    parties,
    items: items.map((item) => ({ id: item.id, sku: item.sku, name: item.name })),
  };
}

export async function previewDocumentCsvImport(
  type: string,
  csvText: string,
): Promise<DocumentCsvPreviewResult> {
  try {
    if (!isImportType(type)) return { ok: false, message: "This document type cannot be imported from CSV." };
    const { permissions, user } = await requireSessionPermissions();
    guardPermission(documentViewKey(type), permissions);
    const context = await loadImportContext();
    const preview = parseDocumentCsvImport(type, csvText, context);
    if (!preview.ok) return { ok: false, message: preview.message };
    const skipped = preview.skipped.map((row) => ({
      groupKey: row.groupKey,
      reason: row.reason,
      message: row.message,
    }));
    const ready = summarizeDocumentCsvReady(preview.ready, context);

    if (!preview.readyCount) {
      if (!preview.skipCount) return { ok: false, message: "Nothing to import." };
      return {
        ok: true,
        readyCount: 0,
        skipCount: preview.skipCount,
        ready,
        skipped,
        token: "",
      };
    }

    const tenantId = await requireTenantId("Document");
    const batchId = crypto.randomUUID();
    const sha256 = hashDocumentCsvCommitPayload(preview.canonical);
    const payload: CsvImportTokenPayload = {
      v: 1,
      kind: type,
      batchId,
      tenantId,
      userId: user.id,
      sha256,
      expiresAt: Date.now() + TOKEN_TTL_MS,
    };

    await setAppSetting(batchPayloadKey(batchId), JSON.stringify(preview.ready as DocumentCsvCommitRow[]));

    return {
      ok: true,
      readyCount: preview.readyCount,
      skipCount: preview.skipCount,
      ready,
      skipped,
      token: encodeToken(payload),
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

type StoredBatchResult = {
  created: number;
  failed: number;
  results: {
    groupKey: string;
    status: "created" | "failed";
    number?: string;
    id?: string;
    message?: string;
  }[];
};

export async function commitDocumentCsvImport(
  type: string,
  token: string,
): Promise<DocumentCsvCommitResult> {
  try {
    if (!isImportType(type)) return { ok: false, message: "This document type cannot be imported from CSV." };
    const { permissions, user } = await requireSessionPermissions();
    guardPermission(documentViewKey(type), permissions);
    guardPermission(documentActionKey(type, "draft-create"), permissions);

    const payload = decodeToken(token);
    const tenantId = await requireTenantId("Document");
    assertCsvImportTokenPayload(payload, {
      kind: type,
      tenantId,
      userId: user.id,
      sha256: payload.sha256,
    });

    const batchKey = csvImportBatchSettingKey(payload.batchId);
    const existing = await getAppSetting(batchKey);
    if (existing) {
      const stored = JSON.parse(existing) as StoredBatchResult;
      return { ok: true, replay: true, ...stored };
    }

    const readyRaw = await getAppSetting(batchPayloadKey(payload.batchId));
    if (!readyRaw) {
      return { ok: false, message: "Import preview expired. Upload the file again." };
    }
    const ready = JSON.parse(readyRaw) as DocumentCsvCommitRow[];
    const sha256 = hashDocumentCsvCommitPayload(ready.map((row) => row.input));
    assertCsvImportTokenPayload(payload, {
      kind: type,
      tenantId,
      userId: user.id,
      sha256,
    });

    const results: StoredBatchResult["results"] = [];
    let created = 0;
    let failed = 0;

    for (const row of ready) {
      try {
        const saved = await saveDocument({
          ...row.input,
          action: "draft",
          skipRevalidate: true,
        });
        if (!saved.ok) {
          failed += 1;
          results.push({ groupKey: row.groupKey, status: "failed", message: saved.message });
          continue;
        }
        created += 1;
        results.push({
          groupKey: row.groupKey,
          status: "created",
          id: saved.id,
          number: saved.number,
        });
      } catch (error) {
        failed += 1;
        results.push({ groupKey: row.groupKey, status: "failed", message: errorMessage(error) });
      }
    }

    const summary: StoredBatchResult = { created, failed, results };
    await setAppSetting(batchKey, JSON.stringify(summary));

    revalidatePath(`/docs/${type}`);
    revalidatePath("/");

    return { ok: true, replay: false, ...summary };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}
