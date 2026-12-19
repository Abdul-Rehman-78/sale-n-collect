import "server-only";

import { normalizeToList } from "@/lib/document-email/recipients";
import { mergeAddressLists } from "@/lib/email-center/company-mail-defaults";
import { partyEmailList } from "@/lib/party-emails";
import { loadCollectionInvoicePdf } from "@/lib/collections/pdf";
import {
  loadCollectionsSettings,
  renderCollectionsPlaceholders,
} from "@/lib/collections/settings";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { db } from "@/lib/db";
import { escapeHtml } from "@/lib/document-email/escape";
import { sendCompanyEmail } from "@/lib/email-center/send";
import { toEmailAttachments } from "@/lib/email/company-mail";
import { loadCompanyMailDefaults, withSignatureText } from "@/lib/email-center/company-defaults";
import { wrapEmailHtml } from "@/lib/email/layout";
import { parsePkMobile } from "@/lib/phone-pk";
import { formatPartyDocumentDate, formatPartyDocumentMoney } from "@/lib/whatsapp/party-document-rules";
import {
  sendPartyPdfWithTemplate,
  type PartyDocumentTemplateChoice,
} from "@/lib/whatsapp/party-document-send";
import { billingBillLabel } from "@/lib/collections/whatsapp-billing/render";
import { liveBillPayableByReceivable } from "@/lib/collections/whatsapp-billing/source-bill-label";
import { sendDocumentWhatsAppWithFixturePdf } from "@/lib/whatsapp/send-document";
import type { CollectionInvoice, Receivable } from "@/types/database";

export type CollectionsDispatchResult = { ok: boolean; message: string };

function fmt(n: number): string {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(Number(n) || 0);
}

function placeholderVars(args: {
  invoice: CollectionInvoice;
  receivable: Receivable;
  companyName: string;
  /** The amount to show: the live payable total for bills, else the invoice total. */
  total?: number;
}): Record<string, string> {
  const dueDate = args.invoice.dueDate ?? args.receivable.dueDate ?? "";
  const amount = fmt(args.total ?? args.invoice.total);
  const contactName = args.receivable.contactName?.trim() || args.receivable.partyName;
  return {
    party_name: args.receivable.partyName,
    partyName: args.receivable.partyName,
    contact_name: contactName,
    contactName,
    amount,
    invoice_no: args.invoice.invoiceNo,
    invoiceNo: args.invoice.invoiceNo,
    due_date: dueDate,
    dueDate,
    company_name: args.companyName,
    companyName: args.companyName,
    reference: args.receivable.referenceNo,
    referenceNo: args.receivable.referenceNo,
    description: args.receivable.description,
  };
}

async function logDispatch(args: {
  tenantId: string;
  invoiceId: string | null;
  receivableId: string;
  channel: "whatsapp" | "email";
  recipient: string;
  messageSnapshot: string;
  ok: boolean;
  providerResponse: string;
  error: string;
  sentBy: string;
  retryOf?: string | null;
  /** Ledger id (EmailMessage.id) for email dispatches. */
  emailMessageId?: string;
}): Promise<void> {
  await db.collectionDispatchLog.create({
    data: {
      tenantId: args.tenantId,
      invoiceId: args.invoiceId,
      receivableId: args.receivableId,
      channel: args.channel,
      recipient: args.recipient,
      messageSnapshot: args.messageSnapshot,
      status: args.ok ? "sent" : "failed",
      providerResponse: args.providerResponse,
      error: args.error,
      sentBy: args.sentBy,
      sentAt: new Date().toISOString(),
      retryOf: args.retryOf ?? null,
      emailMessageId: args.emailMessageId ?? "",
    },
  });
}

/** Auto-advance pending/invoiced → sent after a successful dispatch; never regress. */
async function advanceStatusAfterSend(receivable: Receivable, userId: string, userName: string) {
  if (receivable.status !== "pending" && receivable.status !== "invoiced") return;
  await db.receivable.update({
    where: { id: receivable.id },
    data: { status: "sent", updatedAt: new Date().toISOString() },
  });
  await db.receivableStatusHistory.create({
    data: {
      tenantId: receivable.tenantId,
      receivableId: receivable.id,
      fromStatus: receivable.status,
      toStatus: "sent",
      changedBy: userId,
      changedByName: userName,
      changedAt: new Date().toISOString(),
      reason: "Auto-advanced after dispatch",
      via: "system",
    },
  });
}

/**
 * Collections dispatch wraps the ERP's existing Resend email and Meta WhatsApp
 * senders — different copy and PDF than sale-invoice sends, same providers.
 */
export async function dispatchCollectionInvoice(args: {
  invoiceId: string;
  channel: "whatsapp" | "email";
  recipientOverride?: string;
  /** Email only. CC chosen in the send dialog. When set (even empty) it is final: default CC is not re-added. */
  cc?: string[];
  messageOverride?: string;
  /** Optional WhatsApp party-document template choice (e.g. recurring invoice template). */
  whatsappTemplate?: PartyDocumentTemplateChoice;
  sentBy: { id: string; name: string };
  retryOf?: string | null;
  /** Email quota lane. A user's click is manual; the recurring scheduler passes automation. */
  lane?: "manual" | "automation";
  /** A user explicitly re-sends an invoice that was merged into a statement (one invoice at a time). */
  allowMerged?: boolean;
}): Promise<CollectionsDispatchResult> {
  const invoice = await db.collectionInvoice.findFirst({ where: { id: args.invoiceId } });
  if (!invoice) return { ok: false, message: "Invoice not found." };
  if (invoice.status === "void") return { ok: false, message: "Cannot send a void invoice." };
  if (invoice.mergedIntoId && !args.allowMerged) {
    return { ok: false, message: "This invoice was merged into another invoice. Send that invoice instead." };
  }
  if (!invoice.receivableId) return { ok: false, message: "Invoice has no linked receivable." };

  const receivable = await db.receivable.findFirst({ where: { id: invoice.receivableId } });
  if (!receivable) return { ok: false, message: "Receivable not found." };

  const settings = await loadCollectionsSettings();
  const company = await resolveCompanyForTenant(invoice.tenantId);
  const companyName = company?.name ?? "";
  // Backup / rental bills: the live payable total, the same amount their sales invoice PDF prints.
  const liveTotal = (await liveBillPayableByReceivable(invoice.tenantId, [receivable.id])).get(receivable.id);
  const total = liveTotal ?? invoice.total;
  const vars = placeholderVars({ invoice, receivable, companyName, total });

  if (args.channel === "email") {
    // The override may list several addresses (the party's saved emails), comma separated.
    // With no override, the invoice goes to the receivable's contact plus the client's other saved emails.
    let toRaw = args.recipientOverride?.trim() ?? "";
    if (!toRaw) {
      const party = receivable.partyId ? await db.party.findFirst({ where: { id: receivable.partyId } }) : null;
      toRaw = mergeAddressLists([receivable.contactEmail ?? ""], partyEmailList(party)).join(", ");
    }
    if (!toRaw) return { ok: false, message: "No email address for this party — add one first." };
    const toChecked = normalizeToList(toRaw);
    if (!toChecked.ok) return { ok: false, message: toChecked.message };
    const to = toChecked.to;

    const pdf = await loadCollectionInvoicePdf(invoice.id, invoice.invoiceNo, receivable.partyName, { tenantId: invoice.tenantId });
    if (!pdf) return { ok: false, message: "Could not generate the invoice PDF." };

    const subject = renderCollectionsPlaceholders(settings.emailSubjectTemplate, vars);
    const defaults = await loadCompanyMailDefaults(invoice.tenantId);
    // No due date on the invoice: drop the empty clause instead of printing "due )".
    const renderedBody = renderCollectionsPlaceholders(settings.emailBodyTemplate, vars).replace(/,\s*due\s*\)/, ")");
    const bodyText = args.messageOverride?.trim() ? args.messageOverride : renderedBody;
    // Phone-only signature lines (the company's phone number) are left out of collection emails.
    const signature = (defaults?.signature ?? "")
      .split("\n")
      .filter((line) => !/^[\s+()\d-]{7,}$/.test(line))
      .join("\n")
      .trim();
    const signedText = withSignatureText(bodyText, signature);
    const bodyHtml = wrapEmailHtml({
      variant: "standard",
      eyebrow: "Payment request",
      headline: subject,
      bodyHtml: `<p style="margin:0;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;line-height:22px;">${escapeHtml(signedText).replace(/\n/g, "<br/>")}</p>`,
    });

    // Manual lane unless the caller is the scheduler. The gateway applies the company identity and quota.
    const result = await sendCompanyEmail({
      tenantId: invoice.tenantId,
      lane: args.lane ?? "manual",
      purpose: "collection_invoice",
      to,
      ...(args.cc
        ? { cc: args.cc.filter((a) => !to.some((t) => t.toLowerCase() === a.toLowerCase())), ccMode: "explicit" as const }
        : {}),
      subject,
      text: signedText,
      html: bodyHtml,
      attachments: toEmailAttachments([pdf]),
      domain: { domainType: "receivable", domainId: receivable.id },
      sentByUserId: args.sentBy.id,
    });

    await logDispatch({
      tenantId: invoice.tenantId,
      invoiceId: invoice.id,
      receivableId: receivable.id,
      channel: "email",
      recipient: to.join(", "),
      messageSnapshot: `${subject}\n\n${signedText}`,
      ok: result.ok,
      providerResponse: result.ok ? result.providerMessageId || "sent" : "",
      error: result.ok ? "" : result.message,
      sentBy: args.sentBy.id,
      retryOf: args.retryOf,
      emailMessageId: result.messageId ?? undefined,
    });

    // Mirror into Email Billing's Delivery history (empty cycleKey: never collides with reminder cycles).
    try {
      const nowIso = new Date().toISOString();
      await db.emailBillingMessage.create({
        data: {
          tenantId: invoice.tenantId, receivableId: receivable.id, email: to.join(", "), cc: (args.cc ?? []).join(", "),
          subject, providerMessageId: result.ok ? result.providerMessageId || "" : "",
          status: result.ok ? "sent" : "failed", error: result.ok ? "" : result.message || "Email send failed.",
          cycleKey: "", trigger: "invoice", triggeredBy: args.sentBy.name ?? "", createdBy: args.sentBy.id,
          partyName: receivable.partyName, invoiceNo: invoice.invoiceNo,
          balanceAmount: Math.max(Number(receivable.amountTotal ?? 0) - Number(receivable.amountPaid ?? 0), 0),
          sentAt: result.ok ? nowIso : null, createdAt: nowIso,
          ...(result.messageId ? { emailMessageId: result.messageId } : {}),
        },
      });
    } catch (err) {
      console.error("collection invoice history mirror failed", err);
    }

    if (!result.ok) return { ok: false, message: result.message || "Email send failed." };
    await advanceCoveredReceivables(invoice, args.sentBy.id, args.sentBy.name);
    return { ok: true, message: `Emailed to ${to.join(", ")}.` };
  }

  // WhatsApp
  const phoneRaw = (args.recipientOverride ?? receivable.contactPhone).trim();
  const parsed = parsePkMobile(phoneRaw);
  if (!parsed.ok || parsed.blank) {
    return { ok: false, message: "No valid WhatsApp number for this party — add one with its country code first." };
  }

  const pdf = await loadCollectionInvoicePdf(invoice.id, invoice.invoiceNo, receivable.partyName, { tenantId: invoice.tenantId });
  if (!pdf) return { ok: false, message: "Could not generate the invoice PDF." };

  // Sales bills name themselves ("Electricity bill", "Rental bill"); other invoices keep the reminder/request wording.
  const label = billingBillLabel(invoice.type) ?? (invoice.type === "reminder" ? "Payment Reminder" : "Payment Request");
  const snapshot = args.messageOverride?.trim()
    ? args.messageOverride
    : renderCollectionsPlaceholders(settings.whatsappBodyTemplate, vars);

  const balance = Math.max(0, (liveTotal ?? Number(receivable.amountTotal)) - Number(receivable.amountPaid));
  const result = args.whatsappTemplate
    ? await sendPartyPdfWithTemplate({
        tenantId: invoice.tenantId,
        toE164: parsed.e164,
        documentId: invoice.id,
        pdf: pdf.content,
        filename: pdf.filename,
        template: args.whatsappTemplate,
        values: {
          partyName: receivable.partyName,
          partyKind: "customer",
          noticeType: args.whatsappTemplate.noticeType,
          documentLabel: label,
          documentNumber: invoice.invoiceNo,
          documentDate: formatPartyDocumentDate(invoice.issueDate),
          companyName,
          totalAmount: formatPartyDocumentMoney(total),
          dueDate: vars.due_date ? formatPartyDocumentDate(vars.due_date) : "",
          balanceAmount: formatPartyDocumentMoney(balance),
        },
      })
    : await sendDocumentWhatsAppWithFixturePdf({
        phone: phoneRaw,
        pdf: pdf.content,
        filename: pdf.filename,
        label,
        documentNumber: invoice.invoiceNo,
        companyName,
        totalFormatted: `PKR ${fmt(total)}`,
        tenantId: invoice.tenantId,
      });

  await logDispatch({
    tenantId: invoice.tenantId,
    invoiceId: invoice.id,
    receivableId: receivable.id,
    channel: "whatsapp",
    recipient: parsed.e164,
    messageSnapshot: snapshot,
    ok: result.ok,
    providerResponse: result.ok ? (("wamid" in result && typeof result.wamid === "string" && result.wamid) || "sent") : "",
    error: result.ok ? "" : result.message,
    sentBy: args.sentBy.id,
    retryOf: args.retryOf,
  });

  if (!result.ok) return { ok: false, message: result.message };
  await advanceCoveredReceivables(invoice, args.sentBy.id, args.sentBy.name);
  return { ok: true, message: `WhatsApp sent to ${parsed.e164}.` };
}

/** Move every receivable covered by this invoice (including a merged statement) to Sent. */
async function advanceCoveredReceivables(invoice: CollectionInvoice, userId: string, userName: string) {
  const lines = await db.collectionInvoiceLine.findMany({
    where: { invoiceId: invoice.id },
    select: "receivableId",
  });
  const ids = new Set<string>();
  if (invoice.receivableId) ids.add(invoice.receivableId);
  for (const line of lines) {
    if (line.receivableId) ids.add(line.receivableId);
  }
  for (const id of ids) {
    const row = await db.receivable.findFirst({ where: { id } });
    if (row && !row.deletedAt) await advanceStatusAfterSend(row, userId, userName);
  }
}
