"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { deleteEmailBillingTemplate, saveEmailBillingTemplate } from "@/actions/email-billing";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EMAIL_TEMPLATE_PLACEHOLDERS, SAMPLE_EMAIL_VARS, renderEmailTemplate } from "@/lib/collections/email-billing/render";
import type { EmailBillingTemplateRecord, SalesBillEmailTemplateRecord } from "@/lib/collections/email-billing/types";
import { BillingButton, BillingDrawer, BillingField, BillingRowMenu, BillingState, CONTROL, errorText } from "../whatsapp-billing/billing-ui";

type Draft = { id?: string; name: string; subject: string; body: string; isDefault: boolean };
const EMPTY: Draft = { name: "", subject: "", body: "", isDefault: false };

export function EmailTemplatesPanel({ templates, salesTemplates = [], loading, error, canManage, canSend, onChanged, onUse }: {
  templates: EmailBillingTemplateRecord[];
  salesTemplates?: SalesBillEmailTemplateRecord[];
  loading: boolean;
  error: string;
  canManage: boolean;
  canSend: boolean;
  onChanged: () => void;
  onUse: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!draft) return;
    setSaving(true);
    try { await saveEmailBillingTemplate(draft); toast.success("Template saved."); setDraft(null); onChanged(); }
    catch (err) { toast.error(errorText(err)); }
    finally { setSaving(false); }
  }
  async function remove(template: EmailBillingTemplateRecord) {
    try { await deleteEmailBillingTemplate(template.id); toast.success("Template deleted."); onChanged(); }
    catch (err) { toast.error(errorText(err)); }
  }
  const preview = draft ? { subject: renderEmailTemplate(draft.subject, SAMPLE_EMAIL_VARS), body: renderEmailTemplate(draft.body, SAMPLE_EMAIL_VARS) } : null;

  return <section className="overflow-hidden rounded-3xl bg-card" aria-label="Email message templates">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] p-4 md:px-5">
      <div><h2 className="cursor-default text-sm font-medium select-none">Message templates</h2><p className="mt-1 text-xs text-muted-foreground">Subject and body used for payment reminder emails.</p></div>
      {canManage ? <BillingButton primary onClick={() => setDraft(EMPTY)}><Plus className="size-4" />New template</BillingButton> : null}
    </div>
    {error ? <BillingState error title="Could not load templates" detail={error} onRetry={onChanged} />
      : loading && !templates.length ? <BillingState loading title="Loading templates" />
      : !templates.length ? <BillingState title="No templates yet" detail="Create a template to start sending reminders." />
      : <ul className="divide-y divide-[var(--color-border-subtle)]">{templates.map((template) => <li key={template.id} className="flex items-start justify-between gap-3 p-4 md:px-5">
        <div className="min-w-0"><p className="text-sm font-medium">{template.name}{template.isDefault ? <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">Default</span> : null}</p>
          <p className="mt-1 text-xs font-medium">{template.subject}</p>
          <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{template.body}</p></div>
        <div className="flex shrink-0 items-center gap-1">
          {canSend ? <BillingButton onClick={() => onUse(template.id)}>Use</BillingButton> : null}
          {canManage ? <BillingRowMenu label={`Actions for ${template.name}`} actions={[{ label: "Edit", onClick: () => setDraft({ id: template.id, name: template.name, subject: template.subject, body: template.body, isDefault: template.isDefault }) }, { label: "Delete", destructive: true, onClick: () => void remove(template) }]} /> : null}
        </div></li>)}</ul>}
    {salesTemplates.length ? <div className="border-t border-[var(--color-border-subtle)]">
      <div className="px-4 pt-4 md:px-5"><h3 className="text-sm font-medium">Bill emails from Sales</h3><p className="mt-1 text-xs text-muted-foreground">Set by the platform for this company. Sent with the bill PDF, not used for reminders.</p></div>
      <ul className="divide-y divide-[var(--color-border-subtle)]">{salesTemplates.map((template) => <li key={template.id} className="p-4 md:px-5">
        <p className="text-sm font-medium">{template.name}<span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">Set by platform</span></p>
        <p className="mt-1 text-xs font-medium">{template.subject}</p>
        <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{template.body}</p>
      </li>)}</ul>
    </div> : null}
    {draft ? <BillingDrawer open onClose={() => { if (!saving) setDraft(null); }} busy={saving} title={draft.id ? "Edit template" : "New template"}
      description={`Placeholders: ${EMAIL_TEMPLATE_PLACEHOLDERS.map((key) => `{${key}}`).join(" ")}`}
      footer={<div className="flex justify-end gap-2"><BillingButton disabled={saving} onClick={() => setDraft(null)}>Cancel</BillingButton><BillingButton primary disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save template"}</BillingButton></div>}>
      <div className="space-y-5">
        <BillingField htmlFor="email-tpl-name" label="Name"><Input id="email-tpl-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={CONTROL} maxLength={80} /></BillingField>
        <BillingField htmlFor="email-tpl-subject" label="Subject"><Input id="email-tpl-subject" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className={CONTROL} maxLength={200} /></BillingField>
        <BillingField htmlFor="email-tpl-body" label="Body"><Textarea id="email-tpl-body" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={10} className="min-h-48 rounded-[12px] border border-[var(--color-border-subtle)] bg-card text-sm" maxLength={5000} /></BillingField>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={draft.isDefault} onChange={(e) => setDraft({ ...draft, isDefault: e.target.checked })} className="size-4 accent-[var(--color-forest)]" />Use as the default template</label>
        {preview && (draft.subject || draft.body) ? <div className="rounded-2xl bg-muted p-4 text-xs"><p className="mb-2 text-muted-foreground">Preview with sample data</p><p className="font-medium">{preview.subject}</p><p className="mt-2 whitespace-pre-wrap leading-relaxed">{preview.body}</p></div> : null}
      </div>
    </BillingDrawer> : null}
  </section>;
}
