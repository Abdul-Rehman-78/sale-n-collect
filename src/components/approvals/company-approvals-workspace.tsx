"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useMemo, useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { ArrowRight, Clock3, FileCheck2, Plus } from "lucide-react";
import { toast } from "sonner";
import { submitCompanyApprovalRequest } from "@/actions/platform";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_BTN,
  COLLECTIONS_TOOLBAR_DIVIDER,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  CollectionsTablePagination,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  collectionsTableRowClass,
  type CollectionsStatusTone,
} from "@/components/collections/collections-table";
import { approvalMeta, COMPANY_APPROVAL_TYPES, validateCompanyApprovalRequest, type ApprovalRequest, type CompanyApprovalType } from "@/lib/approval-types";
import { ERP_SEGMENT_STRIP, erpSegmentButtonClass } from "@/lib/erp-pill-styles";
import { cn } from "@/lib/utils";

const STATUS: Record<ApprovalRequest["status"], { label: string; tone: CollectionsStatusTone }> = {
  pending: { label: "Pending review", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
};

function submittedDate(value: string, detail = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Not recorded";
  return new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", ...(detail ? { timeStyle: "short" as const } : {}), timeZone: "Asia/Riyadh" }).format(date);
}
function RequestStatus({ status }: { status: ApprovalRequest["status"] }) {
  return <CollectionsStatusPill {...STATUS[status]} />;
}

export function CompanyApprovalsWorkspace({ requests, canSubmit, canViewFbr }: { requests: ApprovalRequest[]; canSubmit: boolean; canViewFbr: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [pageSize, setPageSize] = useState("25");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ApprovalRequest | null>(null);
  const [composer, setComposer] = useState<{ type: CompanyApprovalType; note: string } | null>(null);
  const composerInitial = useRef(composer);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [discardComposer, setDiscardComposer] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const filtered = useMemo(() => {
    const needle = query.toLowerCase().trim();
    return requests.filter((request) => (status === "all" || request.status === status) && (!needle || [approvalMeta(request.type)?.title, request.note, request.reviewNote, request.initiatedBy].join(" ").toLowerCase().includes(needle)));
  }, [requests, status, query]);
  const size = Number(pageSize);
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / size)));
  const pageRows = filtered.slice((safePage - 1) * size, safePage * size);
  const waiting = requests.filter((request) => request.status === "pending").length;
  const existingPending = composer ? requests.find((request) => request.type === composer.type && request.status === "pending") : null;
  const openComposer = (request?: ApprovalRequest) => {
    const next = { type: request && COMPANY_APPROVAL_TYPES.some((type) => type === request.type) ? request.type as CompanyApprovalType : "fbr_go_live" as const, note: request?.note || "" };
    composerInitial.current = next; setSelected(null); setComposer(next); setError("");
  };
  function closeComposer() {
    if (pending) return;
    if (JSON.stringify(composer) !== JSON.stringify(composerInitial.current)) { setDiscardComposer(true); return; }
    setComposer(null); setError("");
  }

  return <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
    <ConfirmDialog open={discardComposer} onOpenChange={setDiscardComposer} title="Discard unsent request?" description="This request has not been submitted." cancelLabel="Keep editing" confirmLabel="Discard request" confirmVariant="destructive" onConfirm={() => { setDiscardComposer(false); setComposer(null); setError(""); }} />
    {waiting > 0 && <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm"><span className="flex items-center gap-1.5 text-[var(--color-warning-ink)]"><Clock3 className="size-4" />{waiting} awaiting review</span></div>}
    <section aria-label="Request history" className="min-w-0">
      <CollectionsTableStickyBar>
        <div className="flex flex-wrap items-center gap-2">
          <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
            <PlatformSearchField
              value={query}
              onChange={(value) => { setQuery(value); setPage(1); }}
              placeholder="Search requests…"
              aria-label="Search request history"
              inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
            />
          </div>
          <div className={cn(ERP_SEGMENT_STRIP, "grid h-11 grid-cols-4 md:flex md:h-10 md:flex-nowrap")} role="group" aria-label="Filter requests by status">
            {["all", "pending", "approved", "rejected"].map((value) => (
              <button key={value} type="button" aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); }} className={erpSegmentButtonClass(status === value, "flex-1 capitalize whitespace-nowrap text-xs sm:flex-none sm:px-3.5 md:text-sm")}>
                {value === "all" ? "All" : value === "pending" ? "Pending" : value}
              </button>
            ))}
          </div>
          {canSubmit ? <>
            <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
            <Button className={cn(COLLECTIONS_TOOLBAR_BTN, "gap-1.5 max-md:w-full")} onClick={() => openComposer()}><Plus className="size-4" />New request</Button>
          </> : null}
        </div>
      </CollectionsTableStickyBar>
      {pageRows.length === 0 ? <CollectionsTableStateBox className="flex flex-col items-center px-5 py-10 text-center md:py-14"><FileCheck2 className="mb-4 size-8 text-muted-foreground" strokeWidth={1.25} /><h2 className="text-base font-semibold text-balance">{requests.length ? "No matching requests" : "No requests yet"}</h2><p className="mt-2 max-w-sm text-sm text-muted-foreground">{requests.length ? "Try another status or search term." : "Request an FBR production review or a change to your chart of accounts."}</p>{!requests.length && canSubmit && <Button variant="outline" className="mt-5 min-h-10 w-full rounded-[12px] px-4 max-md:min-h-11 md:w-auto" onClick={() => openComposer()}>Create your first request</Button>}</CollectionsTableStateBox> : <>
        <CollectionsTableBodyShell minWidth={720} ariaLabel="Approval request history">
          <thead className={COLLECTIONS_TABLE_THEAD}><tr>
            <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "px-4")}>Request</th>
            <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Status</th>
            <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Submitted</th>
            <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Requested by</th>
            <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
          </tr></thead>
          <tbody>{pageRows.map((request) => <tr key={request.id} className={collectionsTableRowClass(false)}><td className={cn(COLLECTIONS_TABLE_CELL, "px-4")}><button type="button" onClick={() => setSelected(request)} className="min-h-10 text-left font-medium hover:underline">{approvalMeta(request.type)?.title || request.type}</button></td><td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}><RequestStatus status={request.status} /></td><td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap tabular-nums text-muted-foreground")}>{submittedDate(request.initiatedAt)}</td><td className={COLLECTIONS_TABLE_CELL}>{request.initiatedBy || "Company admin"}</td><td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}><Button variant="ghost" className="min-h-9 gap-1.5 rounded-[10px]" onClick={() => setSelected(request)}>View<ArrowRight className="size-4" /></Button></td></tr>)}</tbody>
        </CollectionsTableBodyShell>
        <PlatformMobileCardList className="rounded-t-none border-t-0">{pageRows.map((request) => <button key={request.id} type="button" onClick={() => setSelected(request)} className="flex min-h-11 w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-muted/50 active:bg-muted/60"><div className="flex w-full items-start justify-between gap-3"><span className="min-w-0 text-sm font-medium">{approvalMeta(request.type)?.title || request.type}</span><ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" /></div><div className="flex min-w-0 items-center justify-between gap-3"><RequestStatus status={request.status} /><span className="min-w-0 truncate text-xs tabular-nums text-muted-foreground">{submittedDate(request.initiatedAt)} · {request.initiatedBy || "Company admin"}</span></div></button>)}</PlatformMobileCardList>
      </>}
      <CollectionsTablePagination page={safePage} pageSize={size} total={filtered.length} onPage={setPage} onPageSize={(value) => { setPageSize(value); setPage(1); }} />
    </section>
    <Sheet open={Boolean(composer)} onOpenChange={(open) => { if (!open) closeComposer(); }}><SheetContent className="w-full! max-w-full! gap-0 sm:max-w-lg!" showCloseButton={!pending}><SheetHeader className="border-b border-[var(--color-border-subtle)] p-6 pe-12"><SheetTitle className="text-xl">New request</SheetTitle><SheetDescription className="mt-1">Send a request to the platform admin for review.</SheetDescription></SheetHeader>{composer && <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => {
      event.preventDefault(); const validation = validateCompanyApprovalRequest(composer.type);
      if (!validation.ok) { setError(validation.message); noteRef.current?.focus(); return; }
      start(async () => {
        try {
          const result = await submitCompanyApprovalRequest(composer.type, composer.note);
          if (!result.ok) { setError(result.message); return; }
          setComposer(null); setSelected(result.request); toast.success(result.alreadyPending ? "This request is already awaiting review" : "Request submitted"); router.refresh({ feedback: "silent" });
        } catch { setError("Request could not be submitted. Your context is still here; try again."); }
      });
    }}><div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6"><Field><FieldLabel htmlFor="approval-type">Request type</FieldLabel><FormDropdown id="approval-type" value={composer.type} onChange={(type) => { setComposer({ ...composer, type: type as CompanyApprovalType }); setError(""); }} options={COMPANY_APPROVAL_TYPES.map((type) => ({ value: type, label: approvalMeta(type).title }))} disabled={pending} size="lg" aria-label="Request type" /></Field>
      <p className="text-sm leading-relaxed text-muted-foreground">{composer.type === "fbr_go_live" ? "Request review for FBR production. An approved request does not automatically activate production; configuration is managed in FBR Integration." : "Describe which accounts should be added or changed, and why."}</p>
      {existingPending ? <div role="status" className="space-y-3 rounded-2xl bg-muted p-4"><RequestStatus status="pending" /><p className="text-sm">A request of this type was submitted on {submittedDate(existingPending.initiatedAt)}.</p><Button type="button" variant="outline" className="min-h-10" onClick={() => { setComposer(null); setSelected(existingPending); }}>View pending request</Button></div> : <Field data-invalid={Boolean(error)}><FieldLabel htmlFor="approval-note">Context{composer.type === "fbr_go_live" && <span className="font-normal text-muted-foreground">Optional</span>}</FieldLabel><Textarea ref={noteRef} id="approval-note" value={composer.note} disabled={pending} onChange={(event) => { setComposer({ ...composer, note: event.target.value }); setError(""); }} placeholder="Anything the reviewer should know…" rows={6} className="min-h-40 rounded-2xl bg-[var(--color-field)] p-4" aria-invalid={Boolean(error)} aria-describedby={error ? "approval-note-error" : undefined} />{error && <FieldError id="approval-note-error">{error}</FieldError>}</Field>}
      </div><div className="flex shrink-0 gap-3 border-t border-[var(--color-border-subtle)] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"><Button type="button" variant="outline" className="min-h-11 flex-1" disabled={pending} onClick={closeComposer}>Cancel</Button><Button type="submit" className="min-h-11 flex-1" disabled={pending || Boolean(existingPending)}>{pending ? "Submitting…" : "Submit request"}</Button></div></form>}</SheetContent></Sheet>
    <Sheet open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}><SheetContent className="w-full! max-w-full! gap-0 sm:max-w-lg!"><SheetHeader className="border-b border-[var(--color-border-subtle)] p-6 pe-12"><SheetTitle className="text-xl">{selected ? approvalMeta(selected.type)?.title || "Request details" : "Request details"}</SheetTitle><SheetDescription className="mt-1">Request details and review decision.</SheetDescription></SheetHeader>{selected && <><div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6"><RequestStatus status={selected.status} /><dl className="grid grid-cols-2 gap-4 text-sm"><div><dt className="text-xs text-muted-foreground">Submitted</dt><dd className="mt-1.5 tabular-nums">{submittedDate(selected.initiatedAt, true)}</dd></div><div><dt className="text-xs text-muted-foreground">Requested by</dt><dd className="mt-1.5 break-words">{selected.initiatedBy || "Company admin"}</dd></div></dl><section><h3 className="mb-2 text-sm font-semibold">Request context</h3><p className="whitespace-pre-wrap break-words rounded-2xl bg-muted p-4 text-sm leading-relaxed">{selected.note || "No additional context provided."}</p></section>{selected.status === "pending" ? <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground"><Clock3 className="mt-0.5 size-4 shrink-0" />Awaiting platform admin review. The decision and feedback will appear here.</p> : <section className="space-y-3 border-t border-[var(--color-border-subtle)] pt-5"><h3 className="text-sm font-semibold">Review decision</h3><p className="text-xs text-muted-foreground">{selected.resolvedAt ? submittedDate(selected.resolvedAt, true) : "Decision date not recorded"}{selected.resolvedBy ? ` · ${selected.resolvedBy}` : ""}</p><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{selected.reviewNote || "No reviewer note was recorded for this request."}</p>{selected.type === "fbr_go_live" && selected.status === "approved" && <p className="text-sm leading-relaxed text-muted-foreground">Review approved. Production setup is managed separately in FBR Integration.</p>}</section>}</div><div className="flex shrink-0 flex-wrap gap-3 border-t border-[var(--color-border-subtle)] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{selected.status === "rejected" && canSubmit && COMPANY_APPROVAL_TYPES.some((type) => type === selected.type) && <Button className="min-h-11 px-4" onClick={() => openComposer(selected)}>Submit revised request</Button>}{selected.type === "fbr_go_live" && canViewFbr && <Link href="/maintain/fbr-settings" className="flex min-h-11 items-center gap-2 rounded-full border border-[var(--color-border-subtle)] px-4 text-sm font-medium">FBR Integration<ArrowRight className="size-4" /></Link>}</div></>}</SheetContent></Sheet>
  </div>;
}
