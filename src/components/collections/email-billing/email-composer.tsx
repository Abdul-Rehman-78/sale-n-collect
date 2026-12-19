"use client";

import { useEffect, useMemo, useState } from "react";
import { Paperclip, Send } from "lucide-react";
import { toast } from "sonner";
import { getEmailBillingDefaultCc, getEmailBillingRecipientOptions, previewEmailBilling, saveEmailBillingContact, sendEmailBillingReminders } from "@/actions/email-billing";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { ITEM_CONTROL } from "@/components/items/workspace-panel";
import { ErpFormDialog, ErpFormField } from "@/components/ui/erp-form-dialog";
import { ErpAsideFooter, ErpAsideIdentity, ErpAsideProgress, ErpAsideStat, ErpAsideStatus, ErpAvatarStack } from "@/components/ui/erp-dialog-aside";
import { EmailRecipientFields } from "@/components/document-send/recipient-fields";
import { Input } from "@/components/ui/input";
import { DocumentToField } from "@/components/email/document-to-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { isValidEmail, parseRecipientList } from "@/lib/document-email/recipients";
import type { EmailBillingTemplateRecord, EmailSelectionRow } from "@/lib/collections/email-billing/types";
import { FIRST_NOTICE_TEMPLATE_NAME } from "@/lib/collections/email-billing/render";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BillingField, CONTROL, errorText, showDate } from "../whatsapp-billing/billing-ui";

type Target = { to: string; cc: string; savedEmail: string };
const BATCH = 25;

export function EmailComposer({ selected, templates, templateId: initialTemplate, onTemplate, onClose, onSent }: {
  selected: EmailSelectionRow[];
  templates: EmailBillingTemplateRecord[];
  templateId: string;
  onTemplate: (id: string) => void;
  onClose: () => void;
  onSent: () => void;
}) {
  const [targets, setTargets] = useState<Record<string, Target>>(() => Object.fromEntries(selected.map((row) => [row.id, { to: row.email, cc: "", savedEmail: row.email }])));
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [edited, setEdited] = useState(false);
  const [attachment, setAttachment] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [ccReady, setCcReady] = useState(false);
  const [defaultCc, setDefaultCc] = useState<string[]>([]);
  /** Saved emails per invoice; two or more turn that To row into a tick list. */
  const [options, setOptions] = useState<Record<string, string[]>>({});
  const [progress, setProgress] = useState(0);
  const single = selected.length === 1 ? selected[0] : null;
  // First notice is preselected, as on WhatsApp Billing; the company default is the fallback.
  const templateId = templates.some((t) => t.id === initialTemplate)
    ? initialTemplate
    : (templates.find((t) => t.name === FIRST_NOTICE_TEMPLATE_NAME) ?? templates.find((t) => t.isDefault) ?? templates[0])?.id ?? "";
  const template = templates.find((t) => t.id === templateId);

  useEffect(() => {
    if (!templateId) return;
    const first = single ?? selected[0];
    if (!first) return;
    let cancelled = false;
    setPreviewing(true);
    previewEmailBilling(first.id, templateId)
      .then((preview) => {
        if (cancelled) return;
        setAttachment(preview.attachmentName);
        if (!edited || !single) { setSubject(preview.subject); setBody(preview.body); setEdited(false); }
      })
      .catch((err) => { if (!cancelled) toast.error(errorText(err)); })
      .finally(() => { if (!cancelled) setPreviewing(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, single?.id]);

  // Offer every saved address of each client. Untouched To fields start with all of them ticked.
  useEffect(() => {
    let cancelled = false;
    getEmailBillingRecipientOptions(selected.map((row) => row.id))
      .then((found) => {
        if (cancelled) return;
        const multi = Object.fromEntries(Object.entries(found).filter(([, list]) => list.length > 1));
        setOptions(multi);
        setTargets((current) => Object.fromEntries(Object.entries(current).map(([id, t]) => [id, multi[id] && t.to === t.savedEmail ? { ...t, to: multi[id]!.join(", ") } : t])));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pre-fill the company's default CC. The sender can edit or clear it for this email only.
  useEffect(() => {
    let cancelled = false;
    getEmailBillingDefaultCc()
      .then((defaults) => {
        if (cancelled) return;
        setDefaultCc(defaults);
        const cc = defaults.join(", ");
        if (cc) setTargets((current) => Object.fromEntries(Object.entries(current).map(([id, t]) => [id, t.cc ? t : { ...t, cc }])));
      })
      .catch(() => undefined)
      .finally(() => { if (!cancelled) setCcReady(true); });
    return () => { cancelled = true; };
  }, []);

  const validCount = useMemo(() => selected.filter((row) => parseRecipientList(targets[row.id]?.to ?? "").length > 0).length, [selected, targets]);
  const invalidCc = selected.some((row) => { const cc = targets[row.id]?.cc.trim(); return cc && parseRecipientList(cc).length === 0; });
  const total = selected.reduce((sum, row) => sum + row.balance, 0);

  function patch(id: string, change: Partial<Target>) {
    setTargets((current) => ({ ...current, [id]: { ...current[id]!, ...change } }));
  }

  async function send() {
    if (!templateId || !validCount || sending) return;
    setSending(true);
    setProgress(0);
    let sent = 0, skipped = 0, failed = 0;
    const errors = new Set<string>();
    try {
      const ready = selected.filter((row) => parseRecipientList(targets[row.id]?.to ?? "").length > 0);
      for (let i = 0; i < ready.length; i += BATCH) {
        const chunk = ready.slice(i, i + BATCH);
        const result = await sendEmailBillingReminders(templateId, chunk.map((row) => ({
          receivableId: row.id,
          to: targets[row.id]!.to,
          cc: targets[row.id]!.cc,
          ...(single && edited ? { subject, body } : {}),
        })));
        sent += result.sent; skipped += result.skipped; failed += result.failed;
        result.errors.forEach((e) => errors.add(e));
        setProgress(Math.min(i + BATCH, ready.length));
      }
      // Remember emails typed for parties that had none, so the next send is one click.
      await Promise.all(ready.filter((row) => !targets[row.id]!.savedEmail && isValidEmail(parseRecipientList(targets[row.id]!.to)[0] ?? ""))
        .map((row) => saveEmailBillingContact(row.id, parseRecipientList(targets[row.id]!.to)[0]!).catch(() => undefined)));
      const detail = errors.size ? ` ${[...errors].join(" ")}` : "";
      if (sent && !failed) toast.success(`Sent ${sent} email${sent === 1 ? "" : "s"}.${skipped ? ` ${skipped} skipped.` : ""}${detail}`);
      else if (sent) toast.warning(`Sent ${sent}, ${failed} failed, ${skipped} skipped.${detail}`);
      else toast.error(`No emails were sent.${detail}`);
      if (sent) { onSent(); onClose(); }
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSending(false);
    }
  }

  const willGenerate = selected.filter((row) => !row.hasCollectionInvoice).length;
  const dropdownClass = cn(ITEM_CONTROL, "min-h-12 rounded-[14px]");
  const sendLabel = `Send ${validCount > 1 ? `${validCount.toLocaleString("en-PK")} emails` : "email"}`;
  const aside = (
    <>
      <ErpAsideIdentity
        name={single ? single.partyName : `${selected.length.toLocaleString("en-PK")} invoices`}
        sub={single ? single.invoiceNo : "Email invoices"}
        avatar={single ? undefined : <ErpAvatarStack people={selected.map((row) => ({ name: row.partyName }))} max={4} />}
        stacked={!single}
      />
      <ErpAsideStat label="Selected invoices" value={selected.length.toLocaleString("en-PK")} />
      <ErpAsideStat label="Outstanding" value={pkr(total)} />
      <ErpAsideStatus>{validCount} of {selected.length} ready · invoice PDF attached to each email</ErpAsideStatus>
      {willGenerate > 0 && !sending ? <ErpAsideStatus>{willGenerate.toLocaleString("en-PK")} invoice{willGenerate === 1 ? "" : "s"} will be generated when you send.</ErpAsideStatus> : null}
      {sending ? (
        <ErpAsideFooter>
          <ErpAsideProgress value={validCount ? (progress / validCount) * 100 : 0} label="Email progress" />
          <ErpAsideStatus tone="part">Keep this window open until the batch finishes.</ErpAsideStatus>
        </ErpAsideFooter>
      ) : null}
    </>
  );

  return <ErpFormDialog
    open
    onOpenChange={(next) => { if (!next) onClose(); }}
    title={single ? "Email invoice" : `Email ${selected.length.toLocaleString("en-PK")} invoices`}
    dir="ltr"
    size="lg"
    aside={aside}
    busy={sending}
    submitDisabled={previewing || !ccReady || !validCount || !templateId || Boolean(invalidCc) || (single !== null && (!subject.trim() || !body.trim()))}
    submitIcon={<Send className="size-[18px]" aria-hidden />}
    submitLabel={sendLabel}
    busyLabel={`Sending ${progress}/${validCount}`}
    onSubmit={() => void send()}
  >
    <div className="space-y-5">
      <ErpFormField label="Template"><ErpDropdown aria-label="Email template" value={templateId} options={templates.map((t) => ({ value: t.id, label: t.name }))} onChange={(value) => { setEdited(false); onTemplate(value); }} className={dropdownClass} matchTriggerWidth disabled={sending} /></ErpFormField>
      {single ? <div className="space-y-4">
        <EmailRecipientFields
          idPrefix="email-composer"
          to={targets[single.id]?.to ?? ""}
          onToChange={(to) => patch(single.id, { to })}
          toOptions={options[single.id] ?? []}
          cc={parseRecipientList(targets[single.id]?.cc ?? "")}
          defaultCc={defaultCc}
          ccReady={ccReady}
          onCcChange={(list) => patch(single.id, { cc: list.join(", ") })}
          disabled={sending}
        />
        {previewing && !edited ? <div className="space-y-4" role="status" aria-live="polite" aria-label="Preparing email">
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div> : <>
          <BillingField htmlFor="email-composer-subject" label="Subject"><Input id="email-composer-subject" value={subject} onChange={(e) => { setSubject(e.target.value); setEdited(true); }} className={CONTROL} disabled={sending || previewing} /></BillingField>
          <BillingField htmlFor="email-composer-body" label="Message"><Textarea id="email-composer-body" value={body} onChange={(e) => { setBody(e.target.value); setEdited(true); }} rows={10} className="min-h-48 rounded-[12px] border border-[var(--color-border-subtle)] bg-card text-sm" disabled={sending || previewing} /></BillingField>
        </>}
        {attachment ? <p className="inline-flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs"><Paperclip className="size-4" />{attachment}</p> : null}
      </div> : <div className="space-y-4">
        {template ? <div className="rounded-2xl bg-muted p-4 text-xs"><p className="font-medium">{template.subject}</p><p className="mt-2 whitespace-pre-wrap leading-relaxed text-muted-foreground">{template.body}</p></div> : null}
        <ul className="divide-y divide-[var(--color-border-subtle)] rounded-2xl border border-[var(--color-border-subtle)]">{selected.map((row) => {
          const target = targets[row.id]!;
          const ok = parseRecipientList(target.to).length > 0;
          return <li key={row.id} className="space-y-2 p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{row.partyName}</p><p className="text-xs text-muted-foreground">{row.invoiceNo} · due {showDate(row.dueDate)}{row.hasCollectionInvoice ? "" : " · invoice made on send"}</p></div><p className="shrink-0 text-sm tabular-nums">{pkr(row.balance)}</p></div>
            <div className="grid gap-2 sm:grid-cols-2">{options[row.id] ? <DocumentToField id={`email-composer-to-${row.id}`} options={options[row.id]!} value={target.to} onChange={(to) => patch(row.id, { to })} disabled={sending} /> : <Input aria-label={`To for ${row.invoiceNo}`} type="text" inputMode="email" value={target.to} onChange={(e) => patch(row.id, { to: e.target.value })} placeholder="To" className={CONTROL} disabled={sending} aria-invalid={!ok} />}
              <Input aria-label={`CC for ${row.invoiceNo}`} type="text" inputMode="email" value={target.cc} onChange={(e) => patch(row.id, { cc: e.target.value })} placeholder="CC (default pre-filled)" className={CONTROL} disabled={sending} /></div>
            {!ok ? <p className="text-xs text-[var(--color-warning-ink)]">Add an email or this invoice is skipped.</p> : null}</li>;
        })}</ul>
        <p className="text-xs text-muted-foreground">The subject and message come from the template for each party. Open a single invoice to edit the text.</p>
      </div>}
    </div>
  </ErpFormDialog>;
}
