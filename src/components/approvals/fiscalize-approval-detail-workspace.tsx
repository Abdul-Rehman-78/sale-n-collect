"use client";

import { useEffect, useState, useTransition } from "react";
import { ArrowUpRight, Check, Circle, Undo2, X } from "lucide-react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import { decideFiscalizeApproval, withdrawFiscalizeApproval } from "@/actions/fiscalize-approvals";
import { StatusPill, timeAgo } from "@/components/approvals/fiscalize-approvals-workspace";
import { FiscalizeApprovalThread } from "@/components/approvals/fiscalize-approval-thread";
import { FiscalizeInvoicePdf } from "@/components/approvals/fiscalize-invoice-pdf";
import { AppHeaderTitleSlot } from "@/components/app-header-slot";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import { documentHref } from "@/lib/document-routes";
import { formatPrintDate, pkr } from "@/lib/format";
import { ApprovalInvoiceNextStep } from "./approval-invoice-next-step";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import type { ApprovalThreadEvent } from "@/lib/fiscalize-thread";
import type { FiscalizeApproval } from "@/types/database";

type Person = { name: string; role: string; avatarStyle: AvatarStyleId };
type Decider = { name: string; avatarStyle: AvatarStyleId };

const ROLE_LABEL: Record<string, string> = { admin: "Admin", staff: "Staff", superadmin: "Superadmin" };

export function FiscalizeApprovalDetailWorkspace({
  currentUserId,
  canApprove,
  row: serverRow,
  document,
  partyName,
  requester,
  assignee,
  decider,
  thread,
}: {
  currentUserId: string;
  canApprove: boolean;
  row: Pick<FiscalizeApproval, "id" | "documentId" | "status" | "note" | "decisionNote" | "createdAt" | "decidedAt" | "assignedTo" | "requestedBy">;
  document: { id: string; number: string; date: string; poNo: string; deliveryChallanNo: string; grandTotal: number; updatedAt: string };
  partyName: string;
  requester: Person;
  assignee: Person;
  decider: Decider | null;
  thread: ApprovalThreadEvent[];
}) {
  const { t } = useI18n();
  const [note, setNote] = useState("");
  const [row, setRow] = useState(serverRow);
  useEffect(() => setRow(serverRow), [serverRow]);
  const [rejecting, setRejecting] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  const isRequester = row.requestedBy === currentUserId;
  const canDecide = canApprove && row.status === "pending" && row.assignedTo === currentUserId && !isRequester;
  const decided = row.status === "approved" || row.status === "rejected" || row.status === "used";
  const invoiceHref = documentHref("sale_invoice", document);
  const pdfPreviewHref = `/api/approvals/fiscalize/${row.id}/pdf?doc=${encodeURIComponent(document.id)}&v=${encodeURIComponent(document.updatedAt)}`;
  const pdfDownloadHref = `${pdfPreviewHref}&download=1`;
  const deciderName = decider?.name ?? assignee.name;

  function decide(decision: "approve" | "reject") {
    start(async () => {
      const result = await decideFiscalizeApproval(row.id, decision, decision === "reject" ? note : "");
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(decision === "approve" ? "Approved." : "Marked as not approved.");
      setRow((current) => ({ ...current, status: decision === "approve" ? "approved" : "rejected", decisionNote: decision === "reject" ? note.trim() : "", decidedAt: new Date().toISOString() }));
      router.refresh({ feedback: "silent" });
    });
  }

  function withdraw() {
    start(async () => {
      const result = await withdrawFiscalizeApproval(row.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Request withdrawn.");
      setRow((current) => ({ ...current, status: "cancelled", decisionNote: "Withdrawn by the requester." }));
      router.refresh({ feedback: "silent" });
    });
  }

  return (
    <div className="erp-main-safe-bottom flex flex-col gap-5">
      {/* Compact identity: desktop renders in the main app header, mobile keeps it inline. */}
      <AppHeaderTitleSlot>
        <div className="flex min-w-0 items-center gap-2">
          <StatusPill status={row.status} />
          <span className="shrink-0 text-sm font-semibold text-[var(--color-ink)]">{document.number}</span>
          <span className="min-w-0 truncate text-xs text-muted-foreground">
            · {partyName || "No customer"} · requested by {requester.name}
          </span>
        </div>
      </AppHeaderTitleSlot>
      <div className="erp-dash-rise flex min-w-0 flex-wrap items-center gap-2 md:hidden">
        <StatusPill status={row.status} />
        <span className="shrink-0 text-sm font-semibold text-[var(--color-ink)]">{document.number}</span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          · {partyName || "No customer"} · requested by {requester.name}
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        {/* Left column: the invoice itself comes first, the decision details follow. */}
        <div className="flex min-w-0 flex-col gap-4">
          <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 md:p-5">
            <div className="mb-3 flex h-7 items-center justify-between gap-3 px-1">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">Invoice PDF</h2>
              <span className="text-sm font-semibold tabular-nums text-[var(--color-ink)]">{pkr(document.grandTotal)}</span>
            </div>
            <FiscalizeInvoicePdf
              previewHref={pdfPreviewHref}
              downloadHref={pdfDownloadHref}
              title={`Invoice ${document.number}`}
            />
          </section>

          <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Customer</div>
                <div className="mt-1 text-sm font-medium text-[var(--color-ink)]">{partyName || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Invoice date</div>
                <div className="mt-1 text-sm font-medium text-[var(--color-ink)]">{formatPrintDate(document.date)}</div>
              </div>
              {document.poNo ? (
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">PO number</div>
                  <div className="mt-1 text-sm font-medium text-[var(--color-ink)]">{document.poNo}</div>
                </div>
              ) : null}
              {document.deliveryChallanNo ? (
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Delivery challan</div>
                  <div className="mt-1 text-sm font-medium text-[var(--color-ink)]">{document.deliveryChallanNo}</div>
                </div>
              ) : null}
            </div>
          </section>

          <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">Messages</h2>
              <span className="text-xs text-muted-foreground">
                {thread.length} {thread.length === 1 ? "message" : "messages"}
              </span>
            </div>
            <FiscalizeApprovalThread events={thread} />
          </section>

          <a
            href={invoiceHref}
            className="erp-dash-rise inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--color-ink)] hover:underline"
          >
            Open the full invoice
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-4">
          <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
            <h2 className="mb-4 text-sm font-semibold text-[var(--color-ink)]">People</h2>
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <DicebearAvatar userId={row.requestedBy} avatarStyle={requester.avatarStyle} size={36} fallbackInitial={requester.name} alt="" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--color-ink)]">{requester.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {isRequester ? "Requested by you" : "Requested"} · {ROLE_LABEL[requester.role] ?? requester.role}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <DicebearAvatar userId={row.assignedTo} avatarStyle={assignee.avatarStyle} size={36} fallbackInitial={assignee.name} alt="" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--color-ink)]">{assignee.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {canDecide ? "Assigned to you" : "Assigned to"} · {ROLE_LABEL[assignee.role] ?? assignee.role}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
            <h2 className="mb-1 text-sm font-semibold text-[var(--color-ink)]">Timeline</h2>
            <ol className="flex flex-col">
              <li className="flex gap-3 py-2.5">
                <div className="flex flex-col items-center">
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--color-success-ink)]">
                    <Check className="size-2.5 text-white" strokeWidth={3} aria-hidden />
                  </span>
                  <span className="mt-1 w-px flex-1 bg-[var(--color-border-subtle)]" />
                </div>
                <div className="pb-1">
                  <div className="text-sm font-medium text-[var(--color-ink)]">Submitted for approval</div>
                  <div className="text-xs text-muted-foreground">
                    {requester.name} · {timeAgo(row.createdAt)}
                  </div>
                </div>
              </li>
              <li className="flex gap-3 py-2.5">
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full",
                      (row.status === "approved" || row.status === "used") && "bg-[var(--color-success-ink)]",
                      row.status === "rejected" && "bg-red-500",
                      row.status === "pending" && "bg-amber-500",
                      row.status === "cancelled" && "bg-muted-foreground",
                    )}
                  >
                    {decided ? <Check className="size-2.5 text-white" strokeWidth={3} aria-hidden /> : null}
                  </span>
                  <span className="mt-1 w-px flex-1 bg-[var(--color-border-subtle)]" />
                </div>
                <div className="pb-1">
                  <div className="text-sm font-medium text-[var(--color-ink)]">
                    {row.status === "approved" || row.status === "used"
                      ? `Approved by ${deciderName}`
                      : row.status === "rejected"
                        ? `Not approved by ${deciderName}`
                        : row.status === "cancelled"
                          ? "Request closed"
                          : "Awaiting review"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {row.decidedAt ? timeAgo(row.decidedAt) : `Assigned to ${assignee.name}`}
                  </div>
                </div>
              </li>
              <li className="flex gap-3 py-2.5">
                <Circle
                  className={cn(
                    "size-4 shrink-0",
                    row.status === "used" ? "text-[var(--color-success-ink)]" : "text-[var(--color-border-subtle)]",
                  )}
                  aria-hidden
                />
                <div>
                  <div className={cn("text-sm font-medium", row.status === "approved" || row.status === "used" ? "text-[var(--color-ink)]" : "text-muted-foreground")}>
                    Fiscalize with FBR
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {row.status === "used" ? "Sent to FBR" : row.status === "approved" ? "Ready to send" : "Locked until approved"}
                  </div>
                </div>
              </li>
            </ol>
          </section>

          {canDecide ? (
            <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
              <h2 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">Your decision</h2>
              {rejecting ? (
                <div className="flex flex-col gap-2.5">
                  <Textarea
                    autoFocus
                    aria-label="Reason for not approving (optional)"
                    placeholder="Add a reason for the requester (optional)"
                    value={note}
                    maxLength={500}
                    onChange={(event) => setNote(event.target.value)}
                  />
                  <Button type="button" variant="destructive" className="w-full" disabled={pending} onClick={() => decide("reject")}>
                    <X />
                    Confirm not approved
                  </Button>
                  <Button type="button" variant="ghost" className="w-full" disabled={pending} onClick={() => setRejecting(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <Button type="button" className="w-full" disabled={pending} onClick={() => decide("approve")}>
                    <Check />
                    Approve
                  </Button>
                  <Button type="button" variant="outline" className="w-full" disabled={pending} onClick={() => setRejecting(true)}>
                    <X />
                    Not approved
                  </Button>
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                {t("teamAccess.approvingHelp")}
              </p>
            </section>
          ) : null}

          {isRequester && row.status === "pending" ? (
            <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
              <h2 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">Your request</h2>
              <p className="mb-3 text-sm text-muted-foreground">Waiting for {assignee.name} to review this invoice.</p>
              <Button type="button" variant="outline" className="w-full" disabled={pending} onClick={withdraw}>
                <Undo2 />
                Withdraw request
              </Button>
            </section>
          ) : null}

          {row.status === "approved" && (isRequester || (canApprove && row.assignedTo === currentUserId)) ? (
            <ApprovalInvoiceNextStep href={invoiceHref}>
              {isRequester ? <Button type="button" variant="outline" className="w-full" disabled={pending} onClick={withdraw}>
                <Undo2 />Cancel approval
              </Button> : null}
            </ApprovalInvoiceNextStep>
          ) : null}

          {isRequester && (row.status === "rejected" || row.status === "cancelled") ? (
            <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
              <h2 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">Need another review?</h2>
              <p className="mb-3 text-sm text-muted-foreground">Make any changes on the invoice, then ask for approval again.</p>
              <Button type="button" variant="outline" className="w-full" onClick={() => router.push(invoiceHref)}>
                Go to invoice
              </Button>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
