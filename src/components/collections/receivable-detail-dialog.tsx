"use client";

import { Phone as PhoneIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { Building2, CalendarDays, ChevronDown, Copy, Download, Eye, FileText, IdCard, LoaderCircle, Mail, Pencil, Printer, Repeat, Wallet } from "lucide-react";
import type { ReceivableDetail, ReceivableListRow } from "@/actions/collections";
import type { TemplateOption } from "@/actions/collections-invoices";
import { pkr } from "@/lib/format";
import { groupBillsByType } from "@/lib/collections/receivable-party-groups";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";

function billTypeIdOf(receivable: { sourceInvoiceTemplateId?: string | null }) {
  return receivable.sourceInvoiceTemplateId ?? STANDARD_INVOICE_TEMPLATE_ID;
}
import { paymentMethodLabel } from "@/lib/collections/payment-method";
import { formatDisplayPhone } from "@/lib/phone";
import type { SendChannelMode } from "@/components/document-send/send-channel";
import { daysOverdue, statusConfig } from "@/lib/collections/status";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SlidingTabsList, SlidingTabsTrigger, Tabs, TabsContent } from "@/components/ui/tabs";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { WhatsAppMonoIcon } from "@/components/ui/whatsapp-mono-icon";
import {
  ErpAsideDivider,
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideProgress,
  ErpAsideRow,
  ErpAsideSection,
  ErpAsideStat,
  ErpAsideStatus,
} from "@/components/ui/erp-dialog-aside";
import { ReceivableDetailBodyBones } from "./receivable-detail-skeleton";
import { RECEIVABLE_WORKSPACE_ACTION_BTN, ERP_FOREST_DROPDOWN } from "./receivable-row-actions";
import { receivableDisplayDate } from "./receivable-list-view";

/** Icon tile used by every detail row. Kept as a node so monochrome brand glyphs fit too. */
const ICON_TILE = "grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--color-field)] text-muted-foreground";

/** Frame and layout, shared with `ReceivableDetailSkeleton` so the loading state and the loaded dialog occupy the same space. */
export const RECEIVABLE_DETAIL_CLOSE_CLASS = "size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4";
export const RECEIVABLE_DETAIL_CONTENT_CLASS = cn(
  "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(47.5rem,calc(100vw-2rem))] md:h-[min(46rem,calc(100dvh-2rem))]",
  "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
);
export const RECEIVABLE_DETAIL_GRID_CLASS = "grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden";
export const RECEIVABLE_DETAIL_HEADER_CLASS = "flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5";
export const RECEIVABLE_DETAIL_ASIDE_CLASS = "flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:min-h-0 md:gap-6 md:overflow-y-auto md:p-7 scrollbar-hide";
export const RECEIVABLE_DETAIL_BODY_CLASS = "flex min-h-0 flex-col px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-hidden md:px-8 md:pb-3 md:pt-6";
export const RECEIVABLE_DETAIL_FOOTER_CLASS = "flex shrink-0 flex-col gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6";

/**
 * One labelled detail on a single line: icon, label over value, optional trailing control.
 * An empty value shows "Not provided" and, when the user can edit, an inline Add action.
 */
function DetailRow({ icon, label, value, empty = false, onAdd, addLabel, trailing }: {
  icon: ReactNode; label: string; value?: ReactNode; empty?: boolean; onAdd?: () => void; addLabel?: string; trailing?: ReactNode;
}) {
  return (
    <div className="flex min-h-14 items-center gap-3 py-2.5">
      <span className={ICON_TILE} aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-xs leading-4 text-muted-foreground">{label}</p>
        {empty ? (
          <p className="mt-0.5 text-sm text-muted-foreground">Not provided</p>
        ) : (
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm font-medium">{value}</div>
        )}
      </div>
      {empty && onAdd ? (
        <button type="button" onClick={onAdd} className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-[#115c3a] hover:bg-[var(--color-field)] dark:text-[#cdebd6]">
          Add {addLabel ?? label.toLowerCase()}
        </button>
      ) : !empty && trailing ? <div className="shrink-0">{trailing}</div> : null}
    </div>
  );
}

/** Titled card of detail rows, separated by hairlines. */
function DetailSection({ title, ariaLabel, aside, children }: { title: string; ariaLabel: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={ariaLabel} className="rounded-2xl border border-border px-4">
      <div className="flex items-center justify-between gap-3 pt-3.5">
        <h3 className="text-[13px] font-semibold">{title}</h3>
        {aside}
      </div>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

/** Prints the invoice from a hidden frame, so no tab opens and the page stays put. */
function printInvoice(invoiceId: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.src = `/api/collections/invoices/${encodeURIComponent(invoiceId)}/print`;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) { frame.remove(); return; }
    win.addEventListener("afterprint", () => frame.remove(), { once: true });
    win.focus();
    win.print();
    // Some browsers skip afterprint. Remove the frame later regardless.
    window.setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}

function InvoicePreview({ invoiceId }: { invoiceId: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(794);
  const [height, setHeight] = useState(1123);
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setHtml(null);
    setError(false);
    void fetch(`/api/collections/invoices/${encodeURIComponent(invoiceId)}/print`, { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Preview unavailable");
        const content = await response.text();
        if (!controller.signal.aborted) setHtml(content);
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [invoiceId, attempt]);
  useEffect(() => {
    const element = wrapper.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);
  const scale = Math.min(1, width / 794);
  return <div ref={wrapper} className="min-w-0 overflow-hidden rounded-xl border border-border bg-[var(--color-field)]">
    {error ? <div role="alert" className="space-y-3 p-6 text-center text-sm"><p>Invoice preview could not be loaded.</p><Button variant="outline" className="min-h-11" onClick={() => setAttempt((value) => value + 1)}>Retry preview</Button></div>
      : html ? <div className="relative mx-auto bg-white" style={{ width: 794 * scale, height: height * scale }}><iframe title="Collection invoice preview" srcDoc={html} sandbox="allow-same-origin" scrolling="no" onLoad={(event) => setHeight(Math.max(1123, event.currentTarget.contentDocument?.documentElement.scrollHeight ?? 1123))} className="absolute top-0 left-0 block origin-top-left border-0 bg-white" style={{ width: 794, height, transform: `scale(${scale})` }} /></div>
      : <div role="status" className="flex min-h-56 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden />Loading invoice preview…</div>}
  </div>;
}

/** Primary footer button: 48px tall, 14px radius, same as Record payment. */
const FOOTER_BTN = "h-12 gap-2 rounded-[14px] px-5 text-[15px] font-semibold";
/** Secondary actions share one row; the row is about 336px wide, so each button flexes equally. */
const SECONDARY_BTN = "h-11 min-w-0 flex-1 gap-1.5 rounded-[14px] px-2 text-[13px] font-semibold";
/** Square icon action in the invoice toolbar. */
const TOOL_BTN = "size-11 rounded-xl p-0";

type Props = {
  returnFocus: RefObject<HTMLElement | null>; detail: ReceivableDetail; requestedInvoiceId: string | null; onClose: () => void;
  canGenerate: boolean; canManage: boolean; canSend: boolean; canRemind: boolean; canConfirmPayment: boolean; canViewClients?: boolean;
  templates: TemplateOption[]; templatesLoading: boolean; templateId: string; onTemplate: (id: string) => void;
  generating: boolean; onGenerate: () => void; /** Opens the shared send dialog; with no invoice yet it is generated when Send is pressed. */
  onSend: (invoiceId: string | null, channel?: SendChannelMode) => void;
  onPayment: (row: ReceivableListRow) => void; onEdit: (row: ReceivableListRow) => void;
  /** Every bill of this client on the list (one line in Pending Cash). Lets the dialog switch between them. */
  clientBills?: ReceivableListRow[];
  onOpenBill?: (receivableId: string) => void;
  /** The bill the user picked. Differs from `detail` while that bill's detail is still loading. */
  selectedBillId?: string | null;
  /** True when the company has more than one invoice type selected: bills then group under their type. */
  groupByType?: boolean;
};

export function ReceivableDetailDialog({ returnFocus, detail, requestedInvoiceId, onClose, canGenerate, canManage, canSend, canRemind, canConfirmPayment, canViewClients = false, templates, templatesLoading, templateId, onTemplate, generating, onGenerate, onSend, onPayment, onEdit, clientBills = [], onOpenBill, selectedBillId = null, groupByType = false }: Props) {
  // One invoice-type group of the client's bill list is open at a time. It starts on the group of this bill.
  // The type comes from the list row: the detail record does not carry the invoice template.
  // The picked bill leads: the pill moves at once and the right pane shows bones until its detail arrives.
  const selectedId = selectedBillId ?? detail.receivable.id;
  const loadingBill = selectedId !== detail.receivable.id;
  const currentTypeId = billTypeIdOf(clientBills.find((bill) => bill.id === selectedId) ?? detail.receivable);
  const [openType, setOpenType] = useState<string | null>(() => currentTypeId);
  // Switching bills opens the group of the new bill, so its highlight is visible.
  const [trackedBillId, setTrackedBillId] = useState(selectedId);
  if (trackedBillId !== selectedId) {
    setTrackedBillId(selectedId);
    setOpenType(currentTypeId);
  }
  // One highlight pill slides to the selected bill. Groups animate their height, so the position
  // is re-measured every frame for a moment after each change and always ends on the right row.
  const billButtons = useRef(new Map<string, HTMLButtonElement>());
  const billListRef = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const list = billListRef.current;
    if (!list) return;
    let frame = 0;
    const started = performance.now();
    const measure = () => {
      const el = billButtons.current.get(selectedId);
      if (el) {
        // offsetTop ignores transforms (dialog open zoom, press scale), unlike getBoundingClientRect.
        let top = 0;
        let node: HTMLElement | null = el;
        while (node && node !== list) { top += node.offsetTop; node = node.offsetParent as HTMLElement | null; }
        const next = { top, height: el.offsetHeight };
        setHighlight((prev) => (prev && prev.top === next.top && prev.height === next.height ? prev : next));
      }
      if (performance.now() - started < 900) frame = requestAnimationFrame(measure);
    };
    const settle = () => { cancelAnimationFrame(frame); measure(); };
    measure();
    window.addEventListener("resize", settle);
    // Layout can shift later (bill detail loads, content above resizes): re-measure then too.
    const observer = new ResizeObserver(() => { cancelAnimationFrame(frame); measure(); });
    observer.observe(list);
    const aside = list.closest("aside");
    if (aside) observer.observe(aside);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", settle); observer.disconnect(); };
  }, [selectedId, openType, clientBills]);
  const heading = useRef<HTMLHeadingElement>(null);
  // The bill the dialog opened on; only later bill switches play the in-card slide.
  const [openedBillId] = useState(detail.receivable.id);
  const [tab, setTab] = useState(requestedInvoiceId ? "invoice" : "summary");
  const [invoiceId, setInvoiceId] = useState(requestedInvoiceId ?? "");
  useEffect(() => {
    if (requestedInvoiceId) { setInvoiceId(requestedInvoiceId); setTab("invoice"); }
  }, [requestedInvoiceId]);
  const row = detail.receivable;
  const collectedPct = row.amountTotal > 0 ? Math.min(100, Math.round((row.amountPaid / row.amountTotal) * 100)) : 0;
  const canPay = canConfirmPayment && row.outstanding > 0;
  const discountGiven = detail.payments.filter((payment) => payment.kind === "discount").reduce((sum, payment) => sum + Number(payment.amount), 0);
  const waivedAmount = detail.payments.filter((payment) => payment.kind === "waiver").reduce((sum, payment) => sum + Number(payment.amount), 0);
  const cashReceived = detail.payments.filter((payment) => (payment.kind ?? "payment") === "payment").reduce((sum, payment) => sum + Number(payment.amount), 0);
  const editable = canManage ? () => onEdit(row) : undefined;
  const invoices = detail.invoices.filter((invoice) => invoice.status !== "void" && !invoice.mergedIntoId);
  const invoice = invoices.find((item) => item.id === invoiceId) ?? invoices[0];
  const canSendNow = canSend && row.outstanding > 0 && Boolean(invoice || canGenerate);
  const events = [
    ...detail.payments.map((payment) => {
      const kind = payment.kind ?? "payment";
      const label = kind === "discount" ? `${pkr(Number(payment.amount))} discount given` : kind === "waiver" ? `${pkr(Number(payment.amount))} waived` : `${pkr(Number(payment.amount))} received`;
      const methodText = kind === "payment" ? paymentMethodLabel(payment.method) : "";
      return { id: `payment-${payment.id}`, date: payment.paidOn, label, description: [methodText, payment.reference, payment.approvalStatus.replaceAll("_", " "), payment.notes].filter(Boolean).join(" · ") };
    }),
    ...detail.dispatches.map((dispatch) => ({ id: `dispatch-${dispatch.id}`, date: dispatch.sentAt, label: `${dispatch.channel === "email" ? "Email" : "WhatsApp"} · ${dispatch.status}`, description: [dispatch.recipient, dispatch.error].filter(Boolean).join(" · ") })),
    ...detail.history.map((event) => ({ id: `status-${event.id}`, date: event.changedAt, label: `${statusConfig(event.fromStatus).label} → ${statusConfig(event.toStatus).label}`, description: [event.changedByName, event.reason].filter(Boolean).join(" · ") })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent
      initialFocus={heading}
      finalFocus={returnFocus}
      dir="ltr"
      lang="en"
      closeButtonClassName={RECEIVABLE_DETAIL_CLOSE_CLASS}
      className={RECEIVABLE_DETAIL_CONTENT_CLASS}
    >
      <div className={RECEIVABLE_DETAIL_GRID_CLASS}>
        <header className={RECEIVABLE_DETAIL_HEADER_CLASS}>
          <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
          <DialogTitle ref={heading} tabIndex={-1} className="text-[22px] font-semibold leading-tight tracking-tight outline-none">Receivable</DialogTitle>
          <DialogDescription className="sr-only">Receivable summary, invoice and activity for {row.partyName}.</DialogDescription>
        </header>

        <aside className={RECEIVABLE_DETAIL_ASIDE_CLASS}>
          <div>
            <ErpAsideIdentity name={row.partyName} phone={row.contactPhone} sub={row.referenceNo} />
          </div>
          {canViewClients && row.partyId ? (
            <Link
              href={`/maintain/clients?id=${encodeURIComponent(row.partyId)}`}
              className="-mt-3 inline-flex w-fit items-center text-[13px] font-semibold text-white underline underline-offset-4 hover:no-underline"
            >
              View client
            </Link>
          ) : null}

          <ErpAsideStat label="Outstanding" value={pkr(row.outstanding)} />

          <ErpAsideSection>
            <ErpAsideProgress value={collectedPct} label="Share of balance collected" />
            <div className="mt-2.5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-[13px] text-white/80">
              <span>{collectedPct}% collected</span>
              <span className="tabular-nums">{pkr(row.amountPaid)} of {pkr(row.amountTotal)}</span>
            </div>
          </ErpAsideSection>

          {discountGiven > 0 || waivedAmount > 0 ? <ErpAsideSection>
            <dl className="space-y-1.5 text-[13px] text-white/80">
              <div className="flex justify-between gap-3"><dt>Cash received</dt><dd className="tabular-nums">{pkr(cashReceived)}</dd></div>
              {discountGiven > 0 ? <div className="flex justify-between gap-3"><dt>Discount given</dt><dd className="tabular-nums">{pkr(discountGiven)}</dd></div> : null}
              {waivedAmount > 0 ? <div className="flex justify-between gap-3"><dt>Waived</dt><dd className="tabular-nums">{pkr(waivedAmount)}</dd></div> : null}
            </dl>
          </ErpAsideSection> : null}

          {clientBills.length > 1 ? <ErpAsideSection>
            <p className="text-[13px] font-medium text-white/80">All bills for this client ({clientBills.length})</p>
            <div ref={billListRef} className="relative isolate mt-2 space-y-2">
              {highlight ? <div
                aria-hidden
                className={cn(
                  "pointer-events-none absolute inset-x-0 -z-10 rounded-lg bg-white/15 transition-[top,height,opacity] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                  groupByType && openType !== currentTypeId && "opacity-0",
                )}
                style={{ top: highlight.top, height: highlight.height }}
              /> : null}
              {(groupByType ? groupBillsByType(clientBills) : [{ id: "all", label: "", bills: clientBills }]).map((section) => <div key={section.id}>
                {groupByType ? <button
                  type="button"
                  aria-expanded={openType === section.id}
                  onClick={() => setOpenType((current) => (current === section.id ? null : section.id))}
                  className="mb-0.5 flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-2 text-[11px] font-medium uppercase tracking-wide text-white/70 hover:bg-white/10 hover:text-white"
                >
                  <span className="min-w-0 truncate">{section.label}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="tabular-nums">{section.bills.length}</span>
                    <ChevronDown aria-hidden className={cn("size-3.5 transition-transform duration-200", openType === section.id && "rotate-180")} />
                  </span>
                </button> : null}
                {/* Height animates from 0 to the list's natural height; closed groups stay mounted but out of the tab order. */}
                <div
                  inert={groupByType && openType !== section.id}
                  className={cn(
                    "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    groupByType && openType !== section.id ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
                  )}
                >
                <div className="min-h-0 overflow-hidden">
                <ul className={cn("space-y-0.5 pt-0.5")}>
                  {section.bills.map((bill) => {
                    const current = bill.id === selectedId;
                    return <li key={bill.id}>
                      <button
                        type="button"
                        disabled={current || !onOpenBill}
                        aria-current={current ? "true" : undefined}
                        ref={(node) => { if (node) billButtons.current.set(bill.id, node); else billButtons.current.delete(bill.id); }}
                        onClick={() => onOpenBill?.(bill.id)}
                        className={cn(
                          "relative flex w-full min-h-9 items-center justify-between gap-3 rounded-lg px-2 text-left text-[13px] text-white/85 transition-[background-color,color,transform] duration-200 ease-out hover:bg-white/10 active:scale-[0.98] disabled:cursor-default",
                          // The sliding pill marks the selected bill; the row itself just turns bold and white.
                          current && "font-semibold text-white hover:bg-transparent",
                        )}
                      >
                        <span className="min-w-0 truncate">{bill.description || bill.referenceNo}</span>
                        <span className="shrink-0 tabular-nums">{pkr(bill.outstanding)}</span>
                      </button>
                    </li>;
                  })}
                </ul>
                </div>
                </div>
              </div>)}
            </div>
          </ErpAsideSection> : null}

          <ErpAsideFooter>
            <ErpAsideStatus tone={row.overdue ? "bad" : "idle"}>
              {row.overdue ? `${daysOverdue(row.dueDate)} days overdue` : `Due ${receivableDisplayDate(row.dueDate)}`}
            </ErpAsideStatus>
            <ErpAsideDivider>
              <ErpAsideRow label="Status" value={statusConfig(row.status).label} />
            </ErpAsideDivider>
          </ErpAsideFooter>
        </aside>

        {/* Only the body is keyed by bill: switching bills re-renders its content in place, with a short fade and no dialog or header re-mount. */}
        {loadingBill ? <div aria-busy="true" aria-label="Loading bill" className={cn(RECEIVABLE_DETAIL_BODY_CLASS, "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150")}><ReceivableDetailBodyBones /></div> : <div key={row.id} className={cn(RECEIVABLE_DETAIL_BODY_CLASS, row.id !== openedBillId && "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-8 motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]",
          // Cards inside the new bill rise in one after another.
          row.id !== openedBillId && "[&_[role=tabpanel]>*]:motion-safe:animate-in [&_[role=tabpanel]>*]:motion-safe:fade-in [&_[role=tabpanel]>*]:motion-safe:slide-in-from-bottom-3 [&_[role=tabpanel]>*]:motion-safe:duration-300 [&_[role=tabpanel]>*]:motion-safe:fill-mode-backwards [&_[role=tabpanel]>*:nth-child(2)]:[animation-delay:70ms] [&_[role=tabpanel]>*:nth-child(3)]:[animation-delay:140ms] [&_[role=tabpanel]>*:nth-child(4)]:[animation-delay:210ms]")}>
          <Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="flex min-h-0 flex-1 flex-col gap-0">
            <SlidingTabsList value={tab} aria-label="Receivable sections" className="grid h-12 w-full shrink-0 grid-cols-3 rounded-2xl bg-[var(--color-field)] p-1" indicatorClassName="bg-card ring-1 ring-black/5">
              {[{ value: "summary", label: "Summary" }, { value: "invoice", label: "Invoice" }, { value: "activity", label: "Activity" }].map((item) => <SlidingTabsTrigger key={item.value} value={item.value} className="h-10 min-h-10 font-semibold">{item.label}</SlidingTabsTrigger>)}
            </SlidingTabsList>

            <div className="scrollbar-hide mt-4 min-h-0 flex-1 overflow-y-auto">
              <TabsContent value="summary" className="space-y-3">
                <DetailSection title="Client" ariaLabel="Client">
                  <DetailRow icon={<Building2 className="size-4" />} label="Party type" value={<span className="capitalize">{row.partyType}</span>} />
                  <DetailRow
                    icon={<IdCard className="size-4" />}
                    label="CNIC or NTN"
                    empty={!row.taxId}
                    onAdd={editable}
                    addLabel="CNIC or NTN"
                    value={<span className="tabular-nums">{row.taxId}</span>}
                    trailing={row.taxId ? (
                      <button type="button" aria-label="Copy CNIC or NTN" onClick={() => void navigator.clipboard?.writeText(row.taxId ?? "")} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--color-field)] hover:text-foreground">
                        <Copy className="size-3.5" aria-hidden />
                      </button>
                    ) : null}
                  />
                  <DetailRow
                    icon={<Mail className="size-4" />}
                    label="Email"
                    empty={!row.contactEmail}
                    onAdd={editable}
                    addLabel="email"
                    value={row.contactEmail ? <a href={`mailto:${row.contactEmail}`} className="min-w-0 truncate underline-offset-4 hover:underline">{row.contactEmail}</a> : null}
                  />
                  <DetailRow
                    icon={<PhoneIcon className="size-4" />}
                    label="Phone"
                    empty={!row.contactPhone}
                    onAdd={editable}
                    addLabel="phone"
                    value={<span className="tabular-nums">{row.contactPhone ? formatDisplayPhone(row.contactPhone) : null}</span>}
                  />
                </DetailSection>

                <DetailSection title="Schedule" ariaLabel="Schedule">
                  <DetailRow icon={<Repeat className="size-4" />} label="Billing" value={row.cadence === "monthly" ? "Monthly" : "One time"} />
                  <DetailRow
                    icon={<CalendarDays className="size-4" />}
                    label="Invoice date"
                    empty={!row.invoiceDate}
                    onAdd={editable}
                    addLabel="invoice date"
                    value={row.invoiceDate ? receivableDisplayDate(row.invoiceDate) : null}
                  />
                  <DetailRow
                    icon={<CalendarDays className="size-4" />}
                    label="Due date"
                    value={<span className={row.overdue ? "text-destructive" : undefined}>{receivableDisplayDate(row.dueDate)}</span>}
                    trailing={row.overdue ? (
                      <span className="inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-400">
                        {daysOverdue(row.dueDate)} days overdue
                      </span>
                    ) : null}
                  />
                </DetailSection>

                <section aria-label="Service provided" className="rounded-2xl border border-border px-4 py-3.5">
                  <h3 className="text-[13px] font-semibold">Service provided</h3>
                  <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-[var(--color-field)] px-3 py-2.5 text-sm leading-6">{row.description || "No service description"}</p>
                </section>

                <section aria-label="Invoices" className="rounded-2xl border border-border px-4 py-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[13px] font-semibold">Invoices</h3>
                    <span className="rounded-full bg-[var(--color-field)] px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{invoices.length}</span>
                  </div>
                  {invoices.length ? (
                    <ul className="mt-1 divide-y divide-border">
                      {invoices.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => { setInvoiceId(item.id); setTab("invoice"); }}
                            className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-[var(--color-field)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className={ICON_TILE} aria-hidden><FileText className="size-4" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">{item.invoiceNo}</span>
                              <span className="block truncate text-xs capitalize text-muted-foreground">{receivableDisplayDate(item.issueDate || item.createdAt.slice(0, 10))} · {item.status}</span>
                            </span>
                            <span className="shrink-0 text-sm font-medium tabular-nums">{pkr(Number(item.total))}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-muted-foreground">No invoice generated yet.</p>}
                </section>
              </TabsContent>

              <TabsContent value="invoice" className="space-y-3">
                {invoice ? <>
                  <div className="flex items-center gap-2">
                    <ErpDropdown
                      value={invoice.id}
                      options={invoices.map((item) => ({ value: item.id, label: `${item.invoiceNo} · ${pkr(Number(item.total))}` }))}
                      onChange={setInvoiceId}
                      className={cn(ERP_FOREST_DROPDOWN, "h-11 min-w-0 flex-1 rounded-xl")}
                      matchTriggerWidth
                      aria-label="Select invoice to preview"
                    />
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button variant="outline" className={TOOL_BTN} aria-label="Open invoice PDF" title="Open PDF" nativeButton={false} render={<a href={`/api/collections/invoices/${encodeURIComponent(invoice.id)}/pdf?inline=1`} target="_blank" rel="noreferrer" />}><Eye className="size-4" aria-hidden /></Button>
                      <Button variant="outline" className={TOOL_BTN} aria-label="Download invoice PDF" title="Download" nativeButton={false} render={<a href={`/api/collections/invoices/${encodeURIComponent(invoice.id)}/pdf`} download />}><Download className="size-4" aria-hidden /></Button>
                      <Button variant="outline" className={TOOL_BTN} aria-label="Print invoice" title="Print" onClick={() => printInvoice(invoice.id)}><Printer className="size-4" aria-hidden /></Button>
                    </div>
                  </div>
                  <dl className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
                    <div className="flex gap-1.5"><dt>Issued</dt><dd className="font-medium text-foreground">{receivableDisplayDate(invoice.issueDate || invoice.createdAt.slice(0, 10))}</dd></div>
                    <div className="flex gap-1.5"><dt>Status</dt><dd className="font-medium capitalize text-foreground">{invoice.status}</dd></div>
                    <div className="flex gap-1.5"><dt>Total</dt><dd className="font-medium tabular-nums text-foreground">{pkr(Number(invoice.total))}</dd></div>
                  </dl>
                  {tab === "invoice" ? <InvoicePreview key={invoice.id} invoiceId={invoice.id} /> : null}
                </> : (
                  <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border px-6 py-10 text-center">
                    <span className={cn(ICON_TILE, "size-11")} aria-hidden><FileText className="size-5" strokeWidth={1.6} /></span>
                    <p className="text-sm font-medium">No invoice generated yet</p>
                    {canGenerate ? (
                      <div className="flex w-full max-w-[280px] flex-col gap-3">
                        <label className="flex flex-col gap-1.5 text-left text-xs font-medium text-muted-foreground">
                          Invoice structure
                          <ErpDropdown value={templateId} options={templates.map((item) => ({ value: item.id, label: item.name }))} onChange={onTemplate} loading={templatesLoading} disabled={generating} matchTriggerWidth aria-label="Invoice structure" className={cn(ERP_FOREST_DROPDOWN, "h-11 w-full rounded-xl")} />
                        </label>
                        <Button disabled={generating || templatesLoading || !templateId} onClick={onGenerate} className={cn(RECEIVABLE_WORKSPACE_ACTION_BTN, "h-11 w-full rounded-xl")}>{generating ? "Generating…" : "Generate invoice"}</Button>
                      </div>
                    ) : null}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="activity">
                {events.length ? (
                  <ol className="px-1">
                    {events.map((event, index) => (
                      <li key={event.id} className="flex gap-3">
                        <div className="flex flex-col items-center" aria-hidden>
                          <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-[var(--color-forest)] ring-4 ring-[color-mix(in_oklab,var(--color-forest)_14%,transparent)] dark:bg-[var(--color-lime)]" />
                          {index < events.length - 1 ? <span className="my-1 w-px flex-1 bg-border" /> : null}
                        </div>
                        <div className={cn("min-w-0 flex-1", index < events.length - 1 && "pb-4")}>
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                            <p className="text-sm font-medium">{event.label}</p>
                            <time className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {receivableDisplayDate(event.date.slice(0, 10))}{event.date.includes("T") ? ` · ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" }).format(new Date(event.date))}` : ""}
                            </time>
                          </div>
                          {event.description ? <p className="mt-0.5 break-words text-xs leading-5 text-muted-foreground">{event.description}</p> : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="py-10 text-center text-sm text-muted-foreground">No activity recorded yet.</p>}
              </TabsContent>
            </div>
          </Tabs>
        </div>}

        <footer className={RECEIVABLE_DETAIL_FOOTER_CLASS}>
          {canManage || canSendNow ? (
            <div className="flex gap-2.5">
              {canManage ? <Button variant="outline" className={SECONDARY_BTN} onClick={() => onEdit(row)}><Pencil className="size-4 shrink-0" aria-hidden /><span className="truncate">Edit</span></Button> : null}
              {canSendNow ? (
                <Button variant={canPay ? "outline" : undefined} className={cn(SECONDARY_BTN, !canPay && RECEIVABLE_WORKSPACE_ACTION_BTN)} aria-label="Send invoice" onClick={() => onSend(invoice?.id ?? null)}>
                  <Mail className="size-4 shrink-0" aria-hidden /><span className="truncate">Send</span>
                </Button>
              ) : null}
            </div>
          ) : null}
          {canPay ? <Button className={cn(FOOTER_BTN, RECEIVABLE_WORKSPACE_ACTION_BTN, "w-full")} onClick={() => onPayment(row)}><Wallet className="size-4" aria-hidden />Record payment</Button> : null}
          {!invoice && canGenerate && tab !== "invoice" ? <Button className={cn(FOOTER_BTN, RECEIVABLE_WORKSPACE_ACTION_BTN, "w-full")} onClick={() => setTab("invoice")}>Generate invoice</Button> : null}
        </footer>
      </div>
    </DialogContent>
  </Dialog>;
}
