"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { blankUrdu } from "@/lib/document-line-urdu";
import { getCachedUrduPhrase } from "@/lib/llm/urdu-phrase-cache";
import { documentHref } from "@/lib/document-routes";
import { resolveDisplayUrdu } from "@/lib/llm/resolve-display-urdu";
import {
  documentActionKey,
  saveDocumentPermissionKey,
} from "@/lib/permissions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import type { DocumentLine, DocumentWithRelations, Party } from "@/types/database";

export type EnsurePrintedLineUrduResult = {
  lineUrduById: Record<string, string>;
  buyerDisplayUrdu?: string;
};

export type TranslateInvoiceUrduResult =
  | {
      ok: true;
      linesFilled: number;
      partyFilled: boolean;
      warning?: { message: string; code: "NO_LLM" | "LIMIT" | "PROVIDER_ERROR" };
    }
  | {
      ok: false;
      error: string;
      code: "NOT_FOUND" | "INVALID";
      linesFilled?: number;
      partyFilled?: boolean;
    };

function lineEnglishDescription(line: DocumentLine): string {
  let description = line.description?.trim() || "";
  if (!line.itemCode && description.includes(" · ")) {
    const [, ...rest] = description.split(" · ");
    description = rest.join(" · ").trim();
  }
  return description;
}

async function loadOwnedDocument(documentId: string): Promise<{
  tenantId: string;
  doc: DocumentWithRelations;
  party: Party | null;
} | null> {
  const tenantId = await requireTenantId("Document");
  const doc = (await db.document.findUnique({
    where: { id: documentId },
    include: { lines: true },
  })) as DocumentWithRelations | null;
  if (!doc || doc.tenantId !== tenantId) return null;
  const party = doc.partyId
    ? await db.party.findFirst({ where: { id: doc.partyId, tenantId } })
    : null;
  return { tenantId, doc, party };
}

async function persistLineUrdu(
  lineId: string,
  urdu: string,
  lineUrduById: Record<string, string>,
): Promise<void> {
  try {
    await db.documentLine.update({
      where: { id: lineId },
      data: { descriptionUr: urdu },
    });
    lineUrduById[lineId] = urdu;
  } catch (err) {
    console.warn("[invoice-urdu] failed to persist line descriptionUr:", err);
  }
}

async function fillBlankLineUrdu(
  tenantId: string,
  lines: DocumentLine[],
): Promise<{ lineUrduById: Record<string, string>; hitLimit: boolean; hitNoLlm: boolean }> {
  const lineUrduById: Record<string, string> = {};
  let hitLimit = false;
  let hitNoLlm = false;
  /** After quota/config/provider chain failure, only use cache for remaining lines. */
  let skipLlm = false;

  for (const line of lines) {
    if (blankUrdu(line.descriptionUr)) continue;
    const english = lineEnglishDescription(line);
    if (!english) continue;

    try {
      if (skipLlm) {
        const cached = await getCachedUrduPhrase(tenantId, english);
        if (cached) {
          await persistLineUrdu(line.id, cached, lineUrduById);
        }
        continue;
      }

      const resolved = await resolveDisplayUrdu(tenantId, english, "item");
      if (!resolved.text) {
        if (resolved.code === "LIMIT") {
          hitLimit = true;
          skipLlm = true;
        }
        if (resolved.code === "NO_LLM") {
          hitNoLlm = true;
          skipLlm = true;
        }
        if (resolved.code === "PROVIDER_ERROR") {
          skipLlm = true;
        }
        continue;
      }

      await persistLineUrdu(line.id, resolved.text, lineUrduById);
    } catch (err) {
      console.warn("[invoice-urdu] line Urdu fill skipped:", err);
      skipLlm = true;
    }
  }

  return { lineUrduById, hitLimit, hitNoLlm };
}

async function resolveBuyerDisplayUrdu(
  tenantId: string,
  party: Party | null,
): Promise<{ buyerDisplayUrdu?: string; hitLimit: boolean; hitNoLlm: boolean }> {
  if (!party || blankUrdu(party.nameUr)) {
    return { hitLimit: false, hitNoLlm: false };
  }
  const english = party.name?.trim() || "";
  if (!english) return { hitLimit: false, hitNoLlm: false };

  try {
    const resolved = await resolveDisplayUrdu(tenantId, english, "party");
    if (!resolved.text) {
      return {
        hitLimit: resolved.code === "LIMIT",
        hitNoLlm: resolved.code === "NO_LLM",
      };
    }
    return { buyerDisplayUrdu: resolved.text, hitLimit: false, hitNoLlm: false };
  } catch (err) {
    console.warn("[invoice-urdu] buyer Urdu resolve skipped:", err);
    return { hitLimit: false, hitNoLlm: false };
  }
}

function warningFromFlags(hitLimit: boolean, hitNoLlm: boolean) {
  if (hitLimit) {
    return {
      message: "Daily name translation limit reached. Remaining names stay in English.",
      code: "LIMIT" as const,
    };
  }
  if (hitNoLlm) {
    return {
      message: "Name translation is not configured. Remaining names stay in English.",
      code: "NO_LLM" as const,
    };
  }
  return undefined;
}

/** Print / PDF: persist blank line Urdu; buyer Urdu is display-only. */
export async function ensurePrintedLineUrdu(documentId: string): Promise<EnsurePrintedLineUrduResult> {
  const { permissions } = await requireSessionPermissions();
  const loaded = await loadOwnedDocument(documentId);
  if (!loaded) return { lineUrduById: {} };

  guardPermission(documentActionKey(loaded.doc.type, "print"), permissions);

  const { lineUrduById } = await fillBlankLineUrdu(loaded.tenantId, loaded.doc.lines);
  const buyer = await resolveBuyerDisplayUrdu(loaded.tenantId, loaded.party);

  return {
    lineUrduById,
    ...(buyer.buyerDisplayUrdu ? { buyerDisplayUrdu: buyer.buyerDisplayUrdu } : {}),
  };
}

/** Toolbar action: persist line Urdu and customer/vendor nameUr when blank. */
export async function translateInvoiceUrdu(documentId: string): Promise<TranslateInvoiceUrduResult> {
  const { permissions } = await requireSessionPermissions();
  const loaded = await loadOwnedDocument(documentId);
  if (!loaded) {
    return { ok: false, error: "Document not found.", code: "NOT_FOUND" };
  }

  const permAction = loaded.doc.status === "draft" ? "draft" : "update";
  guardPermission(saveDocumentPermissionKey(loaded.doc.type, permAction, loaded.doc.id), permissions);

  const { lineUrduById, hitLimit: lineLimit, hitNoLlm: lineNoLlm } = await fillBlankLineUrdu(
    loaded.tenantId,
    loaded.doc.lines,
  );
  let partyFilled = false;
  let partyLimit = false;
  let partyNoLlm = false;

  if (loaded.party && !blankUrdu(loaded.party.nameUr)) {
    const english = loaded.party.name?.trim() || "";
    if (english) {
      const resolved = await resolveDisplayUrdu(loaded.tenantId, english, "party");
      if (resolved.text) {
        await db.party.update({
          where: { id: loaded.party.id },
          data: { nameUr: resolved.text },
        });
        partyFilled = true;
      } else {
        if (resolved.code === "LIMIT") partyLimit = true;
        if (resolved.code === "NO_LLM") partyNoLlm = true;
      }
    }
  }

  revalidatePath(documentHref(loaded.doc.type, loaded.doc));

  const linesFilled = Object.keys(lineUrduById).length;
  const warning = warningFromFlags(lineLimit || partyLimit, lineNoLlm || partyNoLlm);

  if (!linesFilled && !partyFilled && warning) {
    return {
      ok: false,
      error: warning.message,
      code: "INVALID",
      linesFilled: 0,
      partyFilled: false,
    };
  }

  return {
    ok: true,
    linesFilled,
    partyFilled,
    ...(warning ? { warning } : {}),
  };
}
