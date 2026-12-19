import { invoiceLabelForMember, parentSendChoice } from "@/lib/collections/parent-routing";
import { billingDocumentFileName } from "./document-filename";
import {
  BILLING_COLLECTION_LABEL,
  BILLING_STATEMENT_LABEL,
  billingNoticeType,
  fillApprovedBillingBody,
  isBillingFirstNotice,
  isBillingInvoicePdf,
} from "@/lib/collections/whatsapp-billing/render";
import type { BillingSelectionRow, BillingTemplateRecord } from "@/lib/collections/whatsapp-billing/types";
import { formatPartyDocumentDate, formatPartyDocumentMoney } from "@/lib/whatsapp/party-document-rules";
import {
  PARTY_DOCUMENT_UNAVAILABLE,
  documentPdfTemplatePreviewBody,
  WHATSAPP_PARTY_DOCUMENT_BODY,
  WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY,
  partyDocumentMessageParams,
} from "@/lib/whatsapp/templates";

function dated(iso: string | null): string {
  const formatted = formatPartyDocumentDate(iso);
  return formatted === "—" ? PARTY_DOCUMENT_UNAVAILABLE : formatted;
}

function previewFileName(invoiceNo: string, partyName: string, documentLabel: string | null | undefined): string {
  return billingDocumentFileName(documentLabel || "Collection invoice", invoiceNo, partyName);
}

/** Message preview from the invoice already on screen and the notice body already loaded. */
export function composeReminderPreview(args: {
  row: BillingSelectionRow;
  rows: BillingSelectionRow[];
  destination: "parent" | "member";
  template: BillingTemplateRecord | undefined;
  companyName: string;
  approvedBody: string;
  firstNoticeBody: string;
}):{ body: string; documentFileName: string } | null {
  const noticeType = args.template ? billingNoticeType(args.template.name) : null;
  if (!args.template || !noticeType) return null;
  const choice = parentSendChoice(args.rows);
  const toParent = args.destination === "parent" && choice.ok;
  const source = isBillingInvoicePdf(args.template.name)
    ? args.template.body.trim() || documentPdfTemplatePreviewBody()
    : isBillingFirstNotice(args.template.name)
      ? args.firstNoticeBody.trim() || WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY
      : args.approvedBody.trim() || WHATSAPP_PARTY_DOCUMENT_BODY;
  const documentLabel = toParent
    ? invoiceLabelForMember(args.row.partyName)
    : args.row.invoiceDocumentLabel || (args.row.hasCollectionInvoice ? BILLING_COLLECTION_LABEL : BILLING_STATEMENT_LABEL);
  const values = partyDocumentMessageParams({
    partyName: toParent ? choice.parentName : args.row.partyName,
    partyKind: "customer",
    noticeType,
    documentLabel,
    documentNumber: args.row.invoiceNo,
    documentDate: dated(args.row.invoiceDate),
    companyName: args.companyName,
    totalAmount: formatPartyDocumentMoney(args.row.amount),
    dueDate: dated(args.row.dueDate),
    balanceAmount: formatPartyDocumentMoney(args.row.balance),
  });
  return {
    body: fillApprovedBillingBody(source, {
      party_name: values.party,
      notice_type: values.notice,
      document_label: values.label,
      document_number: values.number,
      document_date: values.date,
      company_name: values.company,
      total_amount: values.total,
      due_date: values.due,
      balance_amount: values.balance,
    }),
    documentFileName: previewFileName(args.row.invoiceNo, args.row.partyName, documentLabel),
  };
}
