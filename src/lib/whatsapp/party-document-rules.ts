import { outstandingOf } from "@/lib/collections/status";
import { pkr } from "@/lib/format";
import {
  DOCUMENT_WHATSAPP_TYPE_LABELS,
  PARTY_DOCUMENT_UNAVAILABLE,
  fillPartyDocumentBody,
  type PartyDocumentMessageValues,
} from "@/lib/whatsapp/templates";

export const PARTY_DOCUMENT_SEND_LIMIT = 25;

export const CUSTOMER_PARTY_WHATSAPP_TYPES = [
  "sale_invoice",
  "sale_invoice_nontax",
  "sale_quotation",
  "sale_order",
  "delivery_challan",
] as const;

export const VENDOR_PARTY_WHATSAPP_TYPES = ["purchase_invoice", "purchase_order"] as const;

export type PartyWhatsAppKind = "customer" | "vendor";

export type PartyWhatsAppBlock = "not_approved" | "company_not_ready" | "disabled" | "unconfigured";

export type PartyWhatsAppDocumentRow = {
  id: string;
  type: string;
  label: string;
  number: string;
  dateLabel: string;
  totalLabel: string;
  fileName: string;
};

export type PartyWhatsAppSheet = {
  partyId: string;
  partyName: string;
  partyKind: PartyWhatsAppKind;
  phone: string;
  companyName: string;
  dueDate: string;
  balanceAmount: string;
  documents: PartyWhatsAppDocumentRow[];
  sendBlocked: PartyWhatsAppBlock | null;
  sendBlockedReason: string | null;
};

export function partyWhatsAppDocumentTypes(kind: PartyWhatsAppKind): readonly string[] {
  return kind === "vendor" ? VENDOR_PARTY_WHATSAPP_TYPES : CUSTOMER_PARTY_WHATSAPP_TYPES;
}

export function isPartyWhatsAppDocument(
  kind: PartyWhatsAppKind,
  document: { type: string; status: string; cancelled: boolean },
): boolean {
  if (document.cancelled || document.status !== "posted") return false;
  return partyWhatsAppDocumentTypes(kind).includes(document.type);
}

export function formatPartyDocumentDate(iso: string | null | undefined): string {
  const day = (iso ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "—";
  const date = new Date(`${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatPartyDocumentMoney(amount: number): string {
  return pkr(Number.isFinite(amount) ? amount : 0) || "PKR 0";
}

export function partyDocumentPdfName(number: string): string {
  const cleaned = number.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "document";
  return `${cleaned}.pdf`;
}

export function partyDocumentLabel(documentType: string): string {
  return DOCUMENT_WHATSAPP_TYPE_LABELS[documentType] ?? "Document";
}

export type PartyCollectionCandidate = {
  partyId: string | null;
  partyName: string;
  dueDate: string | null;
  amountTotal: number;
  amountPaid: number;
  status: string;
  deletedAt: string | null;
};

export function summarizePartyCollections(args: {
  partyId: string;
  partyName: string;
  receivables: PartyCollectionCandidate[];
}): { dueDate: string; balanceAmount: string } {
  const partyId = args.partyId.trim();
  const name = args.partyName.trim().toLowerCase();
  const matches = args.receivables.filter((row) => {
    if (row.deletedAt?.trim()) return false;
    if (row.status === "paid" || row.status === "written_off") return false;
    if (outstandingOf(row) <= 0) return false;
    const rowPartyId = row.partyId?.trim() ?? "";
    if (rowPartyId) return rowPartyId === partyId;
    return row.partyName.trim().toLowerCase() === name && name.length > 0;
  });
  if (matches.length === 0) {
    return { dueDate: PARTY_DOCUMENT_UNAVAILABLE, balanceAmount: PARTY_DOCUMENT_UNAVAILABLE };
  }
  const dueDates = matches
    .map((row) => row.dueDate?.slice(0, 10) ?? "")
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort();
  const balance = matches.reduce((sum, row) => sum + outstandingOf(row), 0);
  return {
    dueDate: dueDates[0] ? formatPartyDocumentDate(dueDates[0]) : PARTY_DOCUMENT_UNAVAILABLE,
    balanceAmount: formatPartyDocumentMoney(balance),
  };
}

export function partyDocumentPreviewBody(
  values: Omit<PartyDocumentMessageValues, "dueDate" | "balanceAmount"> & {
    dueDate: string;
    balanceAmount: string;
  },
): string {
  return fillPartyDocumentBody(values);
}

export type PartyDocumentSendStatus = "sent" | "failed" | "skipped";

export type PartyDocumentSendRowResult = {
  documentId: string;
  status: PartyDocumentSendStatus;
  message?: string;
};

export async function runPartyDocumentSends(args: {
  orderedIds: string[];
  isPosted: (documentId: string) => boolean;
  send: (
    documentId: string,
  ) => Promise<{ ok: true } | { ok: false; message: string; skipped?: boolean }>;
}): Promise<PartyDocumentSendRowResult[]> {
  const results: PartyDocumentSendRowResult[] = [];
  for (const documentId of args.orderedIds) {
    if (!args.isPosted(documentId)) {
      results.push({ documentId, status: "skipped", message: "This document is no longer posted." });
      continue;
    }
    try {
      const sent = await args.send(documentId);
      if (sent.ok) results.push({ documentId, status: "sent" });
      else if (sent.skipped) results.push({ documentId, status: "skipped", message: sent.message });
      else results.push({ documentId, status: "failed", message: sent.message });
    } catch {
      results.push({ documentId, status: "failed", message: "WhatsApp message could not be sent." });
    }
  }
  return results;
}
