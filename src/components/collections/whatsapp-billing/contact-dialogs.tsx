"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { sendWhatsAppBillingTest, updateWhatsAppBillingPhone } from "@/actions/whatsapp-billing";
import { WhatsAppChatPreview } from "@/components/superadmin/templates/whatsapp-chat-preview";
import { Input } from "@/components/ui/input";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";
import { INVALID_MOBILE_MESSAGE } from "@/lib/phone-pk";
import { billingNoticeType, fillApprovedBillingBody, isBillingFirstNotice, isBillingInvoicePdf } from "@/lib/collections/whatsapp-billing/render";
import { formatPartyDocumentDate, formatPartyDocumentMoney } from "@/lib/whatsapp/party-document-rules";
import { documentPdfTemplatePreviewBody, partyDocumentMessageParams, WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY } from "@/lib/whatsapp/templates";
import type { BillingRow, BillingTemplateRecord } from "@/lib/collections/whatsapp-billing/types";
import { BillingButton, BillingDrawer, BillingField, CONTROL, errorText } from "./billing-ui";

export function ContactDialog({ row, onClose, onSaved }: { row: BillingRow; onClose: () => void; onSaved: () => void }) {
  const [phone, setPhone] = useState(row.phone);
  const [optOut, setOptOut] = useState(row.doNotMessage);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function save() {
    if ((!phone.trim() && !optOut) || (phone.trim() && !billingPhone(phone).ok)) { setError(INVALID_MOBILE_MESSAGE); return; }
    setSaving(true); setError("");
    try { await updateWhatsAppBillingPhone(row.id, phone, optOut); toast.success("Contact updated."); onSaved(); }
    catch (err) { setError(errorText(err)); } finally { setSaving(false); }
  }
  return <BillingDrawer open onClose={onClose} title="Edit contact" description={`${row.partyName} · ${row.invoiceNo}`} busy={saving} footer={<div className="flex justify-end gap-2"><BillingButton disabled={saving} onClick={onClose}>Cancel</BillingButton><BillingButton primary disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save contact"}</BillingButton></div>}>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }} className="space-y-5">
      <BillingField label="WhatsApp mobile"><Input aria-label="WhatsApp mobile" aria-invalid={Boolean(error)} aria-describedby={error ? "contact-error" : undefined} autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0300 1234567 or +971 50 123 4567" className={CONTROL} /></BillingField>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={optOut} onChange={(event) => setOptOut(event.target.checked)} className="size-4 accent-[var(--color-forest)]" />Do not message this party</label>
      <p className="text-xs leading-relaxed text-muted-foreground">Opted-out invoices cannot receive reminders or be selected for an automation.</p>
      {error ? <p id="contact-error" role="alert" className="text-sm text-destructive">{error}</p> : null}
      <button type="submit" hidden disabled={saving}>Save contact</button>
    </form>
  </BillingDrawer>;
}

export function TestMessageDialog({ templates, initialTemplateId, approvedBody, firstNoticeBody, companyName, onClose }: { templates: BillingTemplateRecord[]; initialTemplateId: string; approvedBody: string; firstNoticeBody: string; companyName: string; onClose: () => void }) {
  const [phone, setPhone] = useState("");
  const [templateId, setTemplateId] = useState(initialTemplateId || templates[0]?.id || "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const template = templates.find((item) => item.id === templateId);
  const noticeType = template ? billingNoticeType(template.name) : null;
  const firstNotice = Boolean(template && isBillingFirstNotice(template.name));
  const invoicePdf = Boolean(template && isBillingInvoicePdf(template.name));
  const previewSource = invoicePdf
    ? (template?.body.trim() || documentPdfTemplatePreviewBody())
    : firstNotice ? (firstNoticeBody.trim() || WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY) : approvedBody;
  const sampleValues = partyDocumentMessageParams({
    partyName: "Al-Noor Traders", partyKind: "customer", noticeType: noticeType ?? "Friendly reminder",
    documentLabel: "Collection invoice", documentNumber: "RCV-2026-0001",
    documentDate: formatPartyDocumentDate("2026-10-22"), companyName,
    totalAmount: formatPartyDocumentMoney(150_000), dueDate: formatPartyDocumentDate("2026-10-22"),
    balanceAmount: formatPartyDocumentMoney(150_000),
  });
  const previewBody = fillApprovedBillingBody(previewSource, {
    party_name: sampleValues.party, notice_type: sampleValues.notice, document_label: sampleValues.label,
    document_number: sampleValues.number, document_date: sampleValues.date, company_name: sampleValues.company,
    total_amount: sampleValues.total, due_date: sampleValues.due, balance_amount: sampleValues.balance,
  });
  async function send() {
    if (!billingPhone(phone).ok) { setError(INVALID_MOBILE_MESSAGE); return; }
    if (!templateId) { setError("Choose a notice first."); return; }
    setSending(true); setError("");
    try { const result = await sendWhatsAppBillingTest(templateId, phone); if (result.status !== "sent") { setError(result.error || "The test could not be sent."); return; } toast.success("Test message sent."); onClose(); }
    catch (err) { setError(errorText(err)); } finally { setSending(false); }
  }
  return <BillingDrawer open onClose={onClose} title="Send a test message" description="Preview the reminder on your own WhatsApp number." narrow busy={sending} footer={<div className="flex justify-end gap-2"><BillingButton disabled={sending} onClick={onClose}>Cancel</BillingButton><BillingButton primary disabled={sending || !templateId} onClick={() => void send()}><Send className="size-4" />{sending ? "Sending…" : "Send test"}</BillingButton></div>}>
    <form onSubmit={(event) => { event.preventDefault(); void send(); }} className="space-y-5">
      <BillingField label="Notice"><ErpDropdown aria-label="Test notice" value={templateId} options={templates.map((row) => ({ value: row.id, label: row.name }))} onChange={setTemplateId} className={CONTROL} /></BillingField>
      <BillingField label="Your WhatsApp number"><Input aria-label="Your WhatsApp number" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0300 1234567 or +971 50 123 4567" aria-invalid={Boolean(error)} className={CONTROL} /></BillingField>
      <div className="rounded-2xl bg-muted p-4 text-xs leading-relaxed text-muted-foreground">This test uses sample invoice details. It does not remind a customer or count against their reminder cycle.</div>
      <section aria-label="Template preview" className="space-y-3"><div><h3 className="text-sm font-medium">Template preview</h3><p className="mt-1 text-xs text-muted-foreground">Sample invoice · {template?.name ?? "Notice"}</p></div><div className="mx-auto w-full max-w-sm"><WhatsAppChatPreview bodyText={previewBody} buttons={[]} businessName={companyName || "Amekit Sales and Collect"} documentFileName="RCV-2026-0001_sample.pdf" /></div></section>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <button type="submit" hidden disabled={sending}>Send test</button>
    </form>
  </BillingDrawer>;
}
