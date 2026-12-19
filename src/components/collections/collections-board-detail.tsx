"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { prefetchInboxPdfBlob, type AttachmentPreviewItem } from "@/components/whatsapp/inbox/attachment-preview-utils";
import { FileText, RotateCcw, X } from "lucide-react";
import { getReceivableDetail, type ReceivableDetail, type ReceivableListRow } from "@/actions/collections";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { BoardRecordActions, type BoardActionCaps, type BoardActionHandlers } from "./collections-board-card";
import { statusConfig } from "@/lib/collections/status";
import { PartyAvatar } from "./party-avatar";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { pkr } from "@/lib/format";
import { paymentMethodLabel } from "@/lib/collections/payment-method";

const AttachmentPreviewModal = dynamic(() => import("@/components/whatsapp/inbox/attachment-preview-modal").then((m) => m.AttachmentPreviewModal));

/** Collection invoice PDF in the same viewer the WhatsApp inbox uses for attachments (blob-cached PDF, zoom, download). */
export function BoardInvoicePreview({ invoice, onClose }: { invoice: { id: string; invoiceNo: string }; onClose: () => void }) {
  const base = `/api/collections/invoices/${encodeURIComponent(invoice.id)}/pdf`;
  const items = useMemo<AttachmentPreviewItem[]>(() => [{
    id: invoice.id,
    messageId: invoice.id,
    type: "document",
    mime: "application/pdf",
    filename: `${invoice.invoiceNo}.pdf`,
    state: "ready",
    sourceUrl: `${base}?inline=1`,
    downloadUrl: base,
  }], [invoice.id, invoice.invoiceNo, base]);
  useEffect(() => { prefetchInboxPdfBlob(`${base}?inline=1`); }, [base]);
  return <AttachmentPreviewModal open items={items} activeIndex={0} dir="ltr" locale="en"
    onOpenChange={(open) => { if (!open) onClose(); }} onSelectIndex={() => undefined} />;
}

function DetailSection({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return <section className="mt-7">
    <h3 className="mb-2.5 flex items-center gap-2 text-[13px] font-semibold">{title}{count ? <span className="grid min-w-5 place-items-center rounded-full bg-[var(--color-field)] px-1.5 text-xs font-semibold tabular-nums text-muted-foreground">{count}</span> : null}</h3>
    {children}
  </section>;
}
const EMPTY = "rounded-2xl bg-[var(--color-field)] px-4 py-3.5 text-[13.5px] text-muted-foreground";
const LIST = "divide-y divide-border overflow-hidden rounded-2xl border border-border";

export function CollectionsBoardDetail({ row, revision, caps, handlers, busy, onClose }: {
  row: ReceivableListRow; revision: number; caps: BoardActionCaps; handlers: BoardActionHandlers; busy: boolean; onClose: () => void;
}) {
  const [detail, setDetail] = useState<ReceivableDetail | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const request = useRef(0);
  useEffect(() => {
    const ticket = ++request.current;
    getReceivableDetail(row.id).then((loaded) => {
      if (ticket !== request.current) return;
      if (!loaded) { setError("This receivable is no longer available."); return; }
      setDetail(loaded); setError("");
    }).catch(() => { if (ticket === request.current) setError("Could not load receivable details."); });
    return () => { request.current += 1; };
  }, [row.id, revision, retry]);
  const current = detail?.receivable ?? row;
  const cfg = statusConfig(current.status);
  const total = Number(current.amountTotal) || 0;
  const paid = Number(current.amountPaid) || 0;
  const pct = total > 0 ? Math.min(100, Math.max(0, (paid / total) * 100)) : 0;
  const fields: { label: string; value: string | null | undefined; wide?: boolean; alert?: boolean }[] = [
    { label: "Contact", value: current.contactName },
    { label: "Phone / WhatsApp", value: current.contactPhone },
    { label: "Email", value: current.contactEmail },
    { label: "Project reference", value: current.projectRef },
    { label: "Invoice date", value: current.invoiceDate },
    { label: "Due date", value: current.dueDate, alert: current.overdue },
    { label: "Service provided", value: current.description, wide: true },
    { label: "Notes", value: current.notes, wide: true },
  ];
  const asideFields = fields.filter((field) => !field.wide && field.value && ["Contact", "Phone / WhatsApp", "Email", "Invoice date", "Due date"].includes(field.label));
  const mainFields = fields.filter((field) => field.value && !asideFields.includes(field));
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent showCloseButton={false} className="flex h-[min(90dvh,780px)] max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(54rem,calc(100vw-2rem))] md:[zoom:0.95] max-md:inset-0 max-md:h-dvh max-md:max-h-dvh max-md:max-w-none max-md:translate-0 max-md:rounded-none" dir="ltr" lang="en">
      <DialogTitle className="sr-only">{row.partyName}</DialogTitle>
      <DialogDescription className="sr-only">Receivable {row.referenceNo}</DialogDescription>
      <button type="button" className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] max-md:size-11" onClick={onClose} aria-label="Close receivable details"><X className="size-[18px]" /></button>
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)_auto] md:overflow-hidden">
        <aside className="scrollbar-hide flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-14 max-md:rounded-[22px] md:col-start-1 md:row-span-2 md:row-start-1 md:gap-6 md:overflow-y-auto md:p-7">
          <div className="flex items-center gap-3">
            <PartyAvatar name={row.partyName} phone={current.contactPhone} className="size-12" />
            <div className="min-w-0 space-y-1.5">
              <p className="break-words text-lg font-semibold leading-tight">{row.partyName}</p>
              <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <span className="text-[13px] tabular-nums text-white/80">{row.referenceNo}</span>
                <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ backgroundColor: cfg.tint, color: cfg.color }}><span className="size-1.5 rounded-full" style={{ backgroundColor: cfg.color }} aria-hidden />{cfg.label}</span>
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white/10 px-4 py-4">
            <p className="text-[13px] text-white/80">Outstanding</p>
            <p className="mt-1 break-words text-[28px] font-semibold leading-none tracking-tight tabular-nums">{pkr(Number(current.outstanding))}</p>
            <div role="progressbar" aria-label="Share collected" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-[var(--color-lime-strong)]" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-xs text-white/80">{Math.round(pct)}% collected</p>
            <dl className="mt-3 flex justify-between border-t border-white/20 pt-3 text-sm">
              <div><dt className="text-xs text-white/75">Total</dt><dd className="mt-0.5 font-semibold tabular-nums">{pkr(total)}</dd></div>
              <div className="text-right"><dt className="text-xs text-white/75">Paid</dt><dd className="mt-0.5 font-semibold tabular-nums">{pkr(paid)}</dd></div>
            </dl>
          </div>

          <dl className="flex flex-col gap-3.5 text-sm md:mt-auto">
            {asideFields.map((field) => <div key={field.label} className="min-w-0">
              <dt className="text-[12.5px] text-white/70">{field.label}</dt>
              <dd className={cn("mt-0.5 break-words text-[14.5px] font-medium", field.alert && "text-[#ffb4a8]")}>{field.value}{field.alert ? " · Overdue" : ""}</dd>
            </div>)}
          </dl>
        </aside>

        <div className="scrollbar-hide min-h-0 px-5 pb-6 pt-5 md:col-start-2 md:row-start-1 md:overflow-y-auto md:px-8 md:pt-7">
          {error ? <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-[var(--color-danger-tint)] px-4 py-3 text-sm text-destructive">{error}
            <Button variant="ghost" size="sm" className="min-h-11" onClick={() => { setError(""); setRetry((n) => n + 1); }}><RotateCcw className="size-3.5" />Retry</Button>
          </div> : null}
          

          {mainFields.length ? <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            {mainFields.map((field) => <div key={field.label} className={cn("min-w-0", field.wide && "sm:col-span-2")}>
              <dt className="text-[12.5px] text-muted-foreground">{field.label}</dt>
              <dd className="mt-0.5 whitespace-pre-wrap break-words text-[14.5px] font-medium">{field.value}</dd>
            </div>)}
          </dl> : null}

        {!detail && !error ? <div role="status" aria-label="Loading receivable details" className="space-y-7 pt-1">
          {["Invoices", "Payments", "Sending history", "Status history"].map((title) => <div key={title} className="space-y-2.5">
            <CollectionsBone className="h-3.5 w-28" />
            <CollectionsBone className="h-[72px] w-full rounded-2xl" />
          </div>)}
        </div> : null}
        {detail ? <>
          <DetailSection title="Invoices" count={detail.receivable.invoices.length}>
            {detail.receivable.invoices.length ? <ul className={LIST}>{detail.receivable.invoices.map((invoice) => <li key={invoice.id}>
              <button type="button" className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[var(--color-field)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-[var(--color-forest)]" onClick={() => handlers.onInvoice({ ...current, invoices: [invoice] })}>
                <FileText className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.8} aria-hidden />
                <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{invoice.invoiceNo}</span><span className="block text-[12.5px] capitalize text-muted-foreground">{invoice.issueDate} · {invoice.status}</span></span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{pkr(invoice.total)}</span>
              </button>
            </li>)}</ul> : <p className={EMPTY}>No invoice generated.</p>}
          </DetailSection>
          <DetailSection title="Payments" count={detail.payments.length}>
            {detail.payments.length ? <ul className={LIST}>{detail.payments.map((payment) => <li key={payment.id} className="px-4 py-3">
              <p className="flex flex-wrap items-baseline justify-between gap-2"><span className="text-sm font-semibold">{paymentMethodLabel(payment.method)}</span><strong className="text-sm tabular-nums">{pkr(payment.amount)}</strong></p>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">{payment.paidOn}{payment.reference ? ` · ${payment.reference}` : ""}</p>
              {payment.notes ? <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] text-muted-foreground">{payment.notes}</p> : null}
            </li>)}</ul> : <p className={EMPTY}>No payments recorded.</p>}
          </DetailSection>
          <DetailSection title="Sending history" count={detail.dispatches.length}>
            {detail.dispatches.length ? <ul className={LIST}>{detail.dispatches.map((dispatch) => <li key={dispatch.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm font-semibold capitalize">{dispatch.channel}<span className="ms-2 text-[12.5px] font-medium text-muted-foreground">{dispatch.status}</span></span>
              <span className="text-[12.5px] tabular-nums text-muted-foreground">{dispatch.sentAt.replace("T", " ").slice(0, 16)}</span>
            </li>)}</ul> : <p className={EMPTY}>No messages sent.</p>}
          </DetailSection>
          <DetailSection title="Status history" count={detail.history.length}>
            {detail.history.length ? <ol className="ms-1 border-s-2 border-border">{detail.history.map((entry) => <li key={entry.id} className="relative pb-4 ps-5 last:pb-0">
              <span aria-hidden className="absolute -start-[7px] top-1 size-3 rounded-full border-2 border-card" style={{ backgroundColor: statusConfig(entry.toStatus).color }} />
              <p className="text-sm font-semibold">{statusConfig(entry.fromStatus).label} → {statusConfig(entry.toStatus).label}</p>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">{entry.changedByName || "System"} · {entry.changedAt.replace("T", " ").slice(0, 16)}</p>
              {entry.reason ? <p className="mt-1.5 whitespace-pre-wrap break-words rounded-xl bg-[var(--color-field)] px-3 py-2 text-[13px]">{entry.reason}</p> : null}
            </li>)}</ol> : <p className={EMPTY}>No status changes yet.</p>}
          </DetailSection>
        </> : null}
        </div>
        <div className="shrink-0 border-t border-border bg-card px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-2 md:px-6">
          <BoardRecordActions inDetail row={current} caps={caps} handlers={handlers} disabled={busy || !detail || Boolean(error)} />
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
