"use server";

import { requireSession } from "@/lib/auth/session";
import { requireTenantId } from "@/lib/tenant-scope";
import {
  loadPartyWhatsAppSheet,
  sendPartyWhatsAppDocuments,
  type PartyWhatsAppSheet,
} from "@/lib/whatsapp/party-document-send";
import type { PartyDocumentSendRowResult } from "@/lib/whatsapp/party-document-rules";
import type { PartyWhatsAppBlock } from "@/lib/whatsapp/party-document-send";

export async function loadPartyWhatsAppSheetAction(
  partyId: string,
): Promise<PartyWhatsAppSheet | { ok: false; message: string }> {
  await requireSession();
  const tenantId = await requireTenantId();
  return loadPartyWhatsAppSheet(tenantId, partyId.trim());
}

export async function sendPartyWhatsAppDocumentsAction(input: {
  partyId: string;
  phone: string;
  documentIds: string[];
}): Promise<
  { ok: true; results: PartyDocumentSendRowResult[] } | { ok: false; message: string; code?: PartyWhatsAppBlock }
> {
  const session = await requireSession();
  const tenantId = await requireTenantId();
  return sendPartyWhatsAppDocuments({
    actor: session.name || session.email || undefined,
    createdBy: session.id,
    tenantId,
    partyId: input.partyId.trim(),
    phone: input.phone,
    documentIds: input.documentIds,
  });
}
