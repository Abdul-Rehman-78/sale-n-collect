"use client";

import type {
  ReviewDocumentResult,
  SaveDocumentInput,
  SaveDocumentResult,
} from "@/lib/documents/save-types";

export type ReviewKind = "sale_invoice" | "purchase_document" | "sale_document";

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Calls the dedicated `POST /api/docs/save` route handler instead of a Server Action,
 * avoiding Next.js's synchronous full-tree RSC re-render of `ErpLayout` + `/new` on save.
 */
export async function saveDocumentViaApi(input: SaveDocumentInput): Promise<SaveDocumentResult> {
  try {
    const res = await fetch("/api/docs/save", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(input),
    });
    const body = await parseJsonSafe<SaveDocumentResult>(res);
    if (body && typeof body.ok === "boolean") return body;
    return {
      ok: false,
      message:
        res.status === 401
          ? "Your session expired. Sign in again."
          : "Could not save document. Please try again.",
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Network error while saving document.",
    };
  }
}

/**
 * Calls `POST /api/docs/review` without queueing behind Next.js's single-lane Server Action pipeline.
 */
export async function reviewDocumentViaApi(
  kind: ReviewKind,
  input: SaveDocumentInput,
): Promise<ReviewDocumentResult> {
  try {
    const res = await fetch("/api/docs/review", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ kind, form: input }),
    });
    const body = await parseJsonSafe<ReviewDocumentResult>(res);
    if (body && typeof body.ok === "boolean" && Array.isArray(body.issues)) return body;
    return {
      ok: false,
      issues: [],
      message:
        res.status === 401
          ? "Your session expired. Sign in again."
          : "Could not review document.",
    };
  } catch (error) {
    return {
      ok: false,
      issues: [],
      message: error instanceof Error ? error.message : "Network error while reviewing document.",
    };
  }
}
