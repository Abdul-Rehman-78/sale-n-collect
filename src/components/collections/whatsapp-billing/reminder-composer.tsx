"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, CircleAlert, FileText, Send, TestTube2 } from "lucide-react";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { Button } from "@/components/ui/button";
import { ERP_FORM_OUTLINE_BTN, ERP_FORM_PRIMARY_BTN, ErpFormDialog } from "@/components/ui/erp-form-dialog";
import {
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideProgress,
  ErpAsideStat,
  ErpAsideStatus,
  ErpAvatarStack,
} from "@/components/ui/erp-dialog-aside";
import { loadWhatsAppBillingComposerBoot, loadWhatsAppBillingSelection, sendWhatsAppBillingBatch } from "@/actions/whatsapp-billing";
import { billingNoticeType } from "@/lib/collections/whatsapp-billing/render";
import { WhatsAppChatPreview } from "@/components/superadmin/templates/whatsapp-chat-preview";
import { useInvoiceNavigationGuard } from "@/components/sale-invoice/use-invoice-navigation-guard";
import { DestinationChoice } from "@/components/collections/whatsapp-billing/destination-choice";
import { composeReminderPreview } from "@/lib/collections/whatsapp-billing/compose-preview";
import { parentSendChoice } from "@/lib/collections/parent-routing";
import type { BillingSelectionRow, BillingSendResult, BillingTemplateRecord } from "@/lib/collections/whatsapp-billing/types";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BillingButton, BillingState, errorText } from "./billing-ui";

import { RecipientNumbers } from "./recipient-numbers";

type Outcome = { row: BillingSelectionRow; result: BillingSendResult };

/** Animated placeholder shaped like the WhatsApp bubble, shown while the message preview is being prepared. */
function PreviewLoading() {
  return (
    <div role="status" aria-live="polite" className="billing-preview">
      <span className="sr-only">Preparing message preview</span>
      <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-2xl bg-[#e5ddd5]/70 p-4 dark:bg-card">
        <div className="space-y-2.5 rounded-xl bg-white p-3.5 shadow-sm dark:bg-background">
          <div className="h-3 w-3/4 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
          <div className="h-3 w-full animate-pulse rounded-full bg-muted [animation-delay:150ms] motion-reduce:animate-none" />
          <div className="h-3 w-5/6 animate-pulse rounded-full bg-muted [animation-delay:300ms] motion-reduce:animate-none" />
          <div className="mt-1 h-9 w-full animate-pulse rounded-lg bg-muted/70 [animation-delay:450ms] motion-reduce:animate-none" />
          <div className="h-3 w-1/2 animate-pulse rounded-full bg-muted [animation-delay:600ms] motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}

export function ReminderComposer({ selected, sendRoute, templates, templateId, companyName, approvedBody, firstNoticeBody, onClose, onRefreshed, onSent, onBusy, onHistory, onTest }: {
  selected: BillingSelectionRow[];
  sendRoute: { destination: "parent" | "member"; expectedParentId: string | null };
  templates: BillingTemplateRecord[]; templateId: string; companyName: string;
  approvedBody: string; firstNoticeBody: string;
  onClose: () => void; onRefreshed: (rows: BillingSelectionRow[]) => void;
  onSent: () => void; onBusy: (busy: boolean) => void; onHistory: (failed: boolean) => void; onTest: () => void;
}) {
  const [initial] = useState(() => selected);
  const [rows, setRows] = useState<BillingSelectionRow[]>(() => selected);
  const [phase, setPhase] = useState<"review" | "sending" | "done">("review");
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const sendLock = useRef(false);
  const [contactsReady, setContactsReady] = useState(false);
  const [reload, setReload] = useState(0);
  const [destination, setDestination] = useState<"parent" | "member">(sendRoute.destination);
  useEffect(() => {
    if (rows.length && !parentSendChoice(rows).ok) setDestination("member");
  }, [rows]);
  const [localTemplates, setLocalTemplates] = useState<BillingTemplateRecord[]>(templates);
  const [localApprovedBody, setLocalApprovedBody] = useState(approvedBody);
  const [localFirstNoticeBody, setLocalFirstNoticeBody] = useState(firstNoticeBody);
  useInvoiceNavigationGuard(phase === "sending", "Reminders are still sending. Leaving may interrupt the remaining invoices. Leave this page?");
  useEffect(() => {
    let live = true;
    setChecking(true);
    if (reload > 0) {
      void loadWhatsAppBillingSelection(initial.map((row) => row.id)).then((fresh) => {
        if (!live) return;
        setRows(fresh);
        onRefreshed(fresh);
        setError("");
      }).catch((err) => {
        if (live) setError(errorText(err));
      }).finally(() => {
        if (live) setChecking(false);
      });
      return () => { live = false; };
    }
    void loadWhatsAppBillingComposerBoot(initial.map((row) => row.id)).then((boot) => {
      if (!live) return;
      setRows(boot.rows);
      onRefreshed(boot.rows);
      const filteredTemplates = boot.templates.filter((item) => billingNoticeType(item.name));
      if (filteredTemplates.length) setLocalTemplates(filteredTemplates);
      if (boot.approved?.body) setLocalApprovedBody(boot.approved.body);
      if (boot.firstNotice?.body) setLocalFirstNoticeBody(boot.firstNotice.body);
      setError("");
    }).catch((err) => {
      if (!live) return;
      setError(errorText(err));
    }).finally(() => {
      if (live) setChecking(false);
    });
    return () => { live = false; };
  }, [initial, onRefreshed, reload]);
  const activeTemplates = templates.length ? templates : localTemplates;
  const activeApprovedBody = approvedBody || localApprovedBody;
  const activeFirstNoticeBody = firstNoticeBody || localFirstNoticeBody;
  const template = activeTemplates.find((row) => row.id === templateId) ?? activeTemplates[0];
  const effectiveTemplateId = template?.id ?? templateId;
  const preview = useMemo(() => {
    const row = rows[0];
    if (!row) return null;
    return composeReminderPreview({
      row, rows, destination, template, companyName, approvedBody: activeApprovedBody, firstNoticeBody: activeFirstNoticeBody,
    });
  }, [rows, destination, template, companyName, activeApprovedBody, activeFirstNoticeBody]);

  async function send() {
    if (!contactsReady || sendLock.current || !rows.length || !effectiveTemplateId || !preview || error) return;
    sendLock.current = true; setPhase("sending"); onBusy(true);
    const next: Outcome[] = [];
    const CHUNK_SIZE = 4;
    const choice = parentSendChoice(rows);
    const sendDestination = choice.ok && destination === "parent" ? "parent" : "member";
    const expectedParentId = sendDestination === "parent" && choice.ok ? choice.parentId : null;
    try {
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        const chunk = rows.slice(i, i + CHUNK_SIZE);
        try {
          const batchResults = await sendWhatsAppBillingBatch(
            chunk.map((row) => ({
              receivableId: row.id,
              templateId: effectiveTemplateId,
              destination: sendDestination,
              expectedParentId,
            })),
          );
          const byId = new Map(batchResults.map((entry) => [entry.receivableId, entry.result]));
          for (const row of chunk) {
            next.push({ row, result: byId.get(row.id) ?? { status: "failed", error: "No result returned." } });
          }
        } catch (err) {
          const message = errorText(err);
          for (const row of chunk) next.push({ row, result: { status: "failed", error: message } });
        }
        setOutcomes([...next]);
      }
    } finally { setPhase("done"); onBusy(false); onSent(); sendLock.current = false; }
  }
  const busy = phase === "sending";
  const total = rows.reduce((sum, row) => sum + row.balance, 0);
  const removed = initial.length - rows.length;
  const sending = busy ? rows[outcomes.length] : undefined;
  const sent = outcomes.filter((item) => item.result.status === "sent").length;
  const failed = outcomes.filter((item) => item.result.status === "failed").length;
  const skipped = outcomes.filter((item) => item.result.status === "skipped").length;
  const title = phase === "done" ? "Reminder results" : busy ? "Sending reminders" : "Send messages";
  const first = rows[0];

  const aside = (
    <>
      <ErpAsideIdentity
        name={rows.length > 1 ? `${rows.length.toLocaleString("en-PK")} invoices` : first?.partyName ?? "Reminders"}
        phone={rows.length === 1 ? first?.phone : undefined}
        sub={rows.length > 1 ? "WhatsApp reminders" : first?.invoiceNo}
        avatar={rows.length > 1 ? <ErpAvatarStack people={rows.map((row) => ({ name: row.partyName, phone: row.phone }))} max={4} /> : undefined}
        stacked={rows.length > 1}
      />
      <ErpAsideStat label={phase === "done" ? "Processed" : "Selected invoices"} value={rows.length.toLocaleString("en-PK")} />
      <ErpAsideStat label="Outstanding" value={pkr(total)} />
      {checking ? <ErpAsideStatus>Checking selected invoices…</ErpAsideStatus> : null}
      {phase !== "done" && rows.some((row) => !row.hasCollectionInvoice) ? <ErpAsideStatus>{rows.filter((row) => !row.hasCollectionInvoice).length.toLocaleString("en-PK")} invoice{rows.filter((row) => !row.hasCollectionInvoice).length === 1 ? "" : "s"} will be generated when you send.</ErpAsideStatus> : null}
      {removed > 0 && phase !== "done" ? <ErpAsideStatus tone="part">{removed} invoice{removed === 1 ? " is" : "s are"} no longer eligible and {removed === 1 ? "was" : "were"} removed. The count and balance are updated.</ErpAsideStatus> : null}
      {busy || phase === "done" ? (
        <ErpAsideFooter>
          <ErpAsideProgress value={rows.length ? (outcomes.length / rows.length) * 100 : 0} label="Reminder progress" />
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/10 py-2.5"><p className="text-lg font-semibold tabular-nums">{sent}</p><p className="text-xs text-white/80">Sent</p></div>
            <div className="rounded-xl bg-white/10 py-2.5"><p className="text-lg font-semibold tabular-nums">{skipped}</p><p className="text-xs text-white/80">Skipped</p></div>
            <div className="rounded-xl bg-white/10 py-2.5"><p className={cn("text-lg font-semibold tabular-nums", failed > 0 && "text-[#ffb4a8]")}>{failed}</p><p className="text-xs text-white/80">Failed</p></div>
          </div>
          {busy ? <ErpAsideStatus tone="part">Keep this page open until the batch finishes.</ErpAsideStatus> : null}
        </ErpAsideFooter>
      ) : null}
    </>
  );

  return <ErpFormDialog
    open
    onOpenChange={(next) => { if (!next) onClose(); }}
    title={title}
    dir="ltr"
    size="lg"
    aside={aside}
    busy={busy}
    submitDisabled={!contactsReady || !rows.length || !preview || Boolean(error)}
    submitIcon={<Send className="size-[18px]" aria-hidden />}
    submitLabel={`Send ${rows.length.toLocaleString("en-PK")} reminder${rows.length === 1 ? "" : "s"}`}
    busyLabel={`Sending ${outcomes.length}/${rows.length}`}
    onSubmit={() => void send()}
    footer={phase === "done" ? <>
      <Button variant="outline" className={ERP_FORM_OUTLINE_BTN} onClick={onClose}>Done</Button>
      <Button className={ERP_FORM_PRIMARY_BTN} onClick={() => onHistory(failed > 0)}>{failed ? "Review failed messages" : "View delivery history"}<ArrowRight className="size-[18px]" aria-hidden /></Button>
    </> : undefined}
  >
    {error ? <div role="alert" className="space-y-3 rounded-2xl bg-destructive/5 p-4 text-sm text-destructive"><p>{error}</p><BillingButton onClick={() => setReload((value) => value + 1)}>Try again</BillingButton></div> : null}
    {busy || phase === "done" ? <ul className="divide-y divide-border" aria-live="polite">
      {sending ? <li className="flex items-center gap-3 py-3"><PartyAvatar name={sending.partyName} phone={sending.phone} className="size-10" /><div className="min-w-0"><p className="break-words text-sm font-semibold">{sending.partyName}</p><p className="mt-0.5 text-xs text-muted-foreground">{sending.invoiceNo} · Sending</p></div></li> : null}
      {outcomes.map(({ row, result }) => <li key={row.id} className="flex items-start gap-3 py-3">
        <PartyAvatar name={row.partyName} phone={row.phone} className="size-10" />
        <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{row.partyName}</p><p className="mt-0.5 text-xs text-muted-foreground">{row.invoiceNo} · {result.status}</p>{result.error ? <p className="mt-1 text-xs text-destructive">{result.error}</p> : null}</div>
        {result.status === "sent" ? <Check className="mt-1 size-4 shrink-0 text-[var(--color-success-ink)]" /> : <CircleAlert className="mt-1 size-4 shrink-0 text-[var(--color-warning-ink)]" />}
      </li>)}
    </ul> : rows.length ? <>
      <RecipientNumbers key={rows.map(row => `${row.id}:${row.phone}`).join("|")} rows={rows} onReady={setContactsReady} />
      <DestinationChoice name="compose-destination" rows={rows} destination={destination} onChange={setDestination} />
      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="min-w-0 text-[13px] font-semibold">Message preview <span className="ms-1 font-medium text-muted-foreground">· {rows[0].partyName} · {rows[0].invoiceNo}</span></p>
          <BillingButton icon title="Send test to my number" aria-label="Send test to my number" onClick={onTest} className="rounded-full"><TestTube2 className="size-4" /></BillingButton>
        </div>
        {preview ? <><div className="billing-preview"><WhatsAppChatPreview bodyText={preview.body} buttons={[]} businessName={companyName || "Amekit Sales and Collect"} documentFileName={preview.documentFileName} /></div><p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"><FileText className="mt-0.5 size-4 shrink-0" />Each recipient receives their own PDF in the selected invoice template, with their outstanding balance. Already-reminded invoices are skipped for this cycle.</p></> : !error ? <PreviewLoading /> : null}
      </div>
    </> : !error ? <BillingState title="No eligible invoices remain" detail="Return to the queue to update contacts or select other invoices." /> : null}
  </ErpFormDialog>;
}
