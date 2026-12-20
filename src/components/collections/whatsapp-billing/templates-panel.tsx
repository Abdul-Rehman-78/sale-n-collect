"use client";

import { useState } from "react";
import { ArrowRight, Check, FileText, TestTube2 } from "lucide-react";
import { WhatsAppChatPreview } from "@/components/superadmin/templates/whatsapp-chat-preview";
import { BILLING_AI_HANDOFF_NAME, billingNoticeType, fillApprovedBillingBody, isBillingFirstNotice, isBillingInvoicePdf } from "@/lib/collections/whatsapp-billing/render";
import type { BillingTemplateRecord } from "@/lib/collections/whatsapp-billing/types";
import { formatPartyDocumentMoney } from "@/lib/whatsapp/party-document-rules";
import { aiHandoffTemplatePreviewBody, documentPdfCompanyParam, documentPdfTemplatePreviewBody, WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY } from "@/lib/whatsapp/templates";
import { cn } from "@/lib/utils";
import { BillingButton, BillingState } from "./billing-ui";

const DOCUMENT_PDF = "erp_document_pdf";
/** Team alert sent when the ERP AI assistant hands a customer chat to a person. Read-only here. */
const AI_HANDOFF = "erp_ai_handoff";

const NOTICE_DETAIL: Record<string, string> = {
  "Friendly reminder": "A polite reminder about an outstanding invoice.",
  "Overdue notice": "A follow-up for an invoice past its due date.",
  "First Notice": "The first reminder after the income tax return is filed.",
  "Invoice PDF": "The invoice PDF uses this approved WhatsApp template.",
};

export function TemplatesPanel({ templates, grants, body, templateName, firstNoticeBody, firstNoticeTemplateName, documentPdfBody, documentPdfTemplateName, companyName, canSend, canUse, loading, error, onRetry, onUse, onTest }: {
  templates: BillingTemplateRecord[]; grants: Record<string, boolean> | null | undefined; body: string; templateName: string; firstNoticeBody: string; firstNoticeTemplateName: string;
  documentPdfBody: string; documentPdfTemplateName: string;
  companyName: string; canSend: boolean; canUse: boolean;
  loading: boolean; error: string; onRetry: () => void; onUse: (id: string) => void; onTest: (id: string) => void;
}) {
  const [chosen, setChosen] = useState("");
  // Only messages the superadmin granted to this company are listed. Until the grants load, nothing is listed.
  const enabledTemplates = templates.filter((item) => Boolean(grants?.[billingNoticeType(item.name) ?? ""]));
  const handoffEnabled = Boolean(grants?.[BILLING_AI_HANDOFF_NAME]);
  const template = enabledTemplates.find((item) => item.id === chosen) ?? enabledTemplates.find((item) => item.isDefault) ?? enabledTemplates[0];
  const showingHandoff = handoffEnabled && (chosen === AI_HANDOFF || !template);
  const showingDocumentPdf = !showingHandoff && Boolean(template && isBillingInvoicePdf(template.name));
  const company = companyName || "Amekit Sales and Collect";
  const firstNotice = Boolean(template && isBillingFirstNotice(template.name));
  const noticeSource = firstNotice ? (firstNoticeBody.trim() || WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY) : body;
  const noticePreview = fillApprovedBillingBody(noticeSource, {
    party_name: "Al-Noor Traders", notice_type: template?.name ?? "Friendly reminder", document_label: "Collection invoice",
    document_number: "COL-0011", document_date: "22 Oct 2026", company_name: company,
    total_amount: formatPartyDocumentMoney(150000), due_date: "29 Oct 2026", balance_amount: formatPartyDocumentMoney(150000),
  });
  const pdfName = documentPdfTemplateName || DOCUMENT_PDF;
  const pdfPreview = fillApprovedBillingBody(documentPdfBody.trim() || documentPdfTemplatePreviewBody(), {
    document_label: "Collection invoice",
    document_number: "COL-0011",
    company_name: documentPdfCompanyParam(company),
    total_amount: formatPartyDocumentMoney(150000),
  });
  const handoffPreview = aiHandoffTemplatePreviewBody({ customerName: "Al-Noor Traders", reason: "The customer asked to speak to a person." });
  const preview = showingHandoff ? handoffPreview : showingDocumentPdf ? pdfPreview : noticePreview;
  const activeTemplateName = showingHandoff ? AI_HANDOFF : showingDocumentPdf ? pdfName : firstNotice ? (firstNoticeTemplateName || "erp_party_document_first_notice") : templateName;
  const noticeHelper = showingDocumentPdf
    ? "Invoice PDF sends the invoice total with the attached PDF."
    : firstNotice && !showingHandoff
      ? "First Notice uses its own WhatsApp message."
      : "The notice changes; the document message stays consistent.";
  return <section className="space-y-4" aria-label="Message templates">
    {loading ? <div className="rounded-3xl bg-card"><BillingState loading title="Loading message templates" /></div> : error ? <div className="rounded-3xl bg-card"><BillingState error title="Could not load templates" detail={error} onRetry={onRetry} /></div> : !template && !handoffEnabled ? <div className="rounded-3xl bg-card"><BillingState title="No notices available" detail="Try refreshing after the WhatsApp billing setup is complete." onRetry={onRetry} /></div> : <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
      <div className="min-w-0 self-start overflow-hidden rounded-3xl bg-card"><div className="border-b border-[var(--color-border-subtle)] px-5 py-4"><p className="text-sm font-medium">Reminder notices</p><p className="mt-1 text-xs text-muted-foreground">{noticeHelper}</p></div><div className="space-y-2 p-3">{enabledTemplates.map((row) => { const pressed = !showingHandoff && template?.id === row.id; return <button type="button" key={row.id} onClick={() => setChosen(row.id)} aria-pressed={pressed} className={cn("flex min-h-11 w-full cursor-pointer items-start gap-3 rounded-2xl p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring", pressed ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" : "hover:bg-muted")}><span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border", pressed ? "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]" : "border-[var(--color-border)]")}>{pressed ? <Check className="size-3" /> : null}</span><span className="min-w-0"><span className="block text-sm font-medium">{row.name}</span><span className="mt-1 block text-xs leading-relaxed opacity-70">{NOTICE_DETAIL[row.name]}</span></span></button>; })}{handoffEnabled ? <button type="button" onClick={() => setChosen(AI_HANDOFF)} aria-pressed={showingHandoff} className={cn("flex min-h-11 w-full cursor-pointer items-start gap-3 rounded-2xl p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring", showingHandoff ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" : "hover:bg-muted")}><span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border", showingHandoff ? "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]" : "border-[var(--color-border)]")}>{showingHandoff ? <Check className="size-3" /> : null}</span><span className="min-w-0"><span className="block text-sm font-medium">{AI_HANDOFF}</span><span className="mt-1 block text-xs leading-relaxed opacity-70">The alert your team gets when the AI assistant hands a customer chat to a person.</span></span></button> : null}</div><div className="border-t border-[var(--color-border-subtle)] px-5 py-4"><p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"><FileText className="mt-0.5 size-4 shrink-0" />{showingHandoff ? "Sent to your team from your company WhatsApp account. It is not a customer reminder, so it has no Send test or Use notice." : "Every reminder includes the recipient’s collection invoice or payment request PDF."}</p></div></div>
      <div className="min-w-0 rounded-3xl bg-card p-4 md:p-5"><div className="mb-4 flex items-center justify-between gap-3"><h3 className="text-sm font-medium">Message preview</h3><span className="rounded-lg bg-muted px-2 py-1 text-[11px] text-muted-foreground">Sample invoice</span></div><div className="billing-preview"><WhatsAppChatPreview bodyText={preview} buttons={showingHandoff ? [{ kind: "url", label: "Open inbox", value: "https://erp.salesandcollect.com/whatsapp/inbox" }] : []} businessName={company} documentFileName={showingHandoff ? undefined : "COL-0011_Al-Noor_Traders.pdf"} /></div><p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">{activeTemplateName} · Read-only message preview</p>{showingHandoff || !template ? null : <div className="mt-4 flex flex-wrap gap-2">{canSend ? <BillingButton onClick={() => onTest(template.id)}><TestTube2 className="size-4" />Send test</BillingButton> : null}{canUse ? <BillingButton primary onClick={() => onUse(template.id)} className="flex-1">Use notice<ArrowRight className="size-4" /></BillingButton> : null}</div>}</div>
    </div>}
  </section>;
}
