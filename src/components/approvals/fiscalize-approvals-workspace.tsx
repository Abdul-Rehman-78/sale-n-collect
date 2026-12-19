"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AppLink as Link } from "@/components/loading/app-link";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import { Check, Clock3, FileCheck2, Send, Undo2, X, XCircle } from "lucide-react";
import {
  decideFiscalizeApproval,
  markFiscalizeDecisionsSeen,
  withdrawFiscalizeApproval,
  type ApprovalRow,
  type FiscalizeApprovalStats,
} from "@/actions/fiscalize-approvals";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { ApprovalCard, StatusPill } from "@/components/approvals/fiscalize-approval-card";
import { Button } from "@/components/ui/button";
import { Kpi, KpiRow } from "@/components/ui/kpi";
import { Textarea } from "@/components/ui/textarea";
import { timeAgo } from "@/lib/fiscalize-time";
import { ERP_SEGMENT_STRIP, erpSegmentButtonClass } from "@/lib/erp-pill-styles";
import { ApprovalGoToInvoiceLink } from "./approval-invoice-next-step";
import { useI18n } from "@/components/language-provider";
import { documentHref } from "@/lib/document-routes";
import { cn } from "@/lib/utils";

export { StatusPill, timeAgo };

type Tab = "waiting" | "ready" | "mine";

function IncomingApprovalCard({ row, onDecided }: { row: ApprovalRow; onDecided: (row: ApprovalRow, decision: "approve" | "reject", note: string) => void }) {
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  function decide(decision: "approve" | "reject") {
    start(async () => {
      const result = await decideFiscalizeApproval(row.id, decision, decision === "reject" ? note : "");
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(decision === "approve" ? "Approved." : "Marked as not approved.");
      onDecided(row, decision, note);
      setRejecting(false);
      setNote("");
      router.refresh({ feedback: "silent" });
    });
  }

  return (
    <ApprovalCard row={row}>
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
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" disabled={pending} onClick={() => decide("reject")}>
              <X />
              Confirm not approved
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" disabled={pending} onClick={() => decide("approve")}>
            <Check />
            Approve
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setRejecting(true)}>
            <X />
            Not approved
          </Button>
        </div>
      )}
    </ApprovalCard>
  );
}

function MyRequestCard({ row, onWithdrawn }: { row: ApprovalRow; onWithdrawn: (row: ApprovalRow) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const canWithdraw = row.status === "pending" || row.status === "approved";

  function withdraw() {
    start(async () => {
      const result = await withdrawFiscalizeApproval(row.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Request withdrawn.");
      onWithdrawn(row);
      router.refresh({ feedback: "silent" });
    });
  }

  const statusLine = (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Clock3 className="size-3.5 shrink-0" aria-hidden />
      {row.status === "pending"
        ? `Waiting on ${row.assigneeName}`
        : row.status === "approved"
          ? `Approved by ${row.deciderName ?? row.assigneeName}`
          : row.status === "rejected"
            ? `Not approved by ${row.deciderName ?? row.assigneeName}`
            : row.status === "used"
              ? "Sent to FBR"
              : "Cancelled"}
      {" · "}
      {timeAgo(row.decidedAt ?? row.createdAt)}
    </div>
  );

  return (
    <ApprovalCard
      row={row}
      status={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {statusLine}
          {canWithdraw ? (
            <Button type="button" variant="outline" disabled={pending} onClick={withdraw}>
              <Undo2 />
              {row.status === "approved" ? "Cancel approval" : "Withdraw request"}
            </Button>
          ) : null}
        </div>
      }
    />
  );
}

function EmptyState({ tab }: { tab: Tab }) {
  return (
    <div className="erp-dash-rise flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-6 py-14 text-center">
      <div
        className={cn(
          "flex size-14 items-center justify-center rounded-full",
          tab === "waiting" ? "bg-[var(--color-lime)]" : "bg-[var(--color-violet-soft)]",
        )}
      >
        {tab === "waiting" ? (
          <Check className="size-6 text-[var(--color-ink)]" aria-hidden />
        ) : (
          <Send className="size-6 text-[var(--color-ink)]" aria-hidden />
        )}
      </div>
      <h2 className="text-base font-semibold text-[var(--color-ink)]">
        {tab === "waiting" ? "You're all caught up" : "You haven't asked for any approvals yet"}
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        {tab === "waiting"
          ? "Nothing is waiting on your decision right now. New fiscalize requests from your team will show up here."
          : "When you send an invoice for fiscalize approval, it'll show up here so you can track the decision."}
      </p>
      <Link
        href="/docs/sale_invoice"
        className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink-solid)] px-4 py-2.5 text-sm font-medium text-[var(--color-on-ink)] hover:opacity-90"
      >
        <FileCheck2 className="size-4" aria-hidden />
        Go to sale invoices
      </Link>
    </div>
  );
}

export function FiscalizeApprovalsWorkspace({
  userId,
  canApprove,
  rows: serverRows,
  stats: serverStats,
}: {
  userId: string;
  canApprove: boolean;
  rows: ApprovalRow[];
  stats: FiscalizeApprovalStats;
}) {
  const { t } = useI18n();
  // Open on "Ready to send" when nothing is waiting on the user and something is ready to send.
  // Open requests the user raised don't need attention, so they don't keep the page on Waiting.
  const [tab, setTab] = useState<Tab>(() => {
    const hasReady = serverRows.some((row) => row.status === "approved" && (row.requestedBy === userId || row.assignedTo === userId));
    if (serverStats.waitingOnYou === 0 && hasReady) return "ready";
    return canApprove ? "waiting" : "mine";
  });
  const [rows, setRows] = useState(serverRows);
  const [stats, setStats] = useState(serverStats);
  const router = useRouter();
  useEffect(() => setRows(serverRows), [serverRows]);
  useEffect(() => setStats(serverStats), [serverStats]);

  // Opening Approvals acknowledges any approve/reject decisions on this user's requests, so the
  // sidebar badge clears. Refresh the shell only when something was actually marked.
  useEffect(() => {
    let active = true;
    void markFiscalizeDecisionsSeen()
      .then((marked) => {
        if (active && marked > 0) router.refresh({ feedback: "silent" });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [router]);

  function onDecided(row: ApprovalRow, decision: "approve" | "reject", note: string) {
    if (decision === "approve") setTab("ready");
    setRows((current) => current.map((item) => item.id === row.id ? { ...item, status: decision === "approve" ? "approved" : "rejected", decisionNote: decision === "reject" ? note.trim() : "", decidedAt: new Date().toISOString() } : item));
    setStats((current) => ({ ...current, waitingOnYou: Math.max(0, current.waitingOnYou - 1), approved30: current.approved30 + (decision === "approve" ? 1 : 0), rejected30: current.rejected30 + (decision === "reject" ? 1 : 0) }));
  }

  function onWithdrawn(row: ApprovalRow) {
    setRows((current) => current.map((item) => item.id === row.id ? { ...item, status: "cancelled" } : item));
    if (row.status === "pending") setStats((current) => ({ ...current, yourRequestsOpen: Math.max(0, current.yourRequestsOpen - 1) }));
  }

  const incoming = useMemo(
    () => rows.filter((row) => row.assignedTo === userId && row.status === "pending"),
    [rows, userId],
  );
  const ready = rows.filter((row) => row.status === "approved" && (row.requestedBy === userId || row.assignedTo === userId));
  const raised = useMemo(() => rows.filter((row) => row.requestedBy === userId), [rows, userId]);

  return (
    <div className="erp-main-safe-bottom flex flex-col gap-5">
      {(() => {
        const tabs = (
          <div role="tablist" aria-label="Approvals" className={cn(ERP_SEGMENT_STRIP, "border border-[var(--color-border-subtle)] p-1")}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "waiting"}
              className={erpSegmentButtonClass(tab === "waiting")}
              onClick={() => setTab("waiting")}
            >
              Waiting for your decision ({stats.waitingOnYou})
            </button>
            <button type="button" role="tab" aria-selected={tab === "ready"} className={erpSegmentButtonClass(tab === "ready")} onClick={() => setTab("ready")}>
              {t("teamAccess.ready")} ({ready.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "mine"}
              className={erpSegmentButtonClass(tab === "mine")}
              onClick={() => setTab("mine")}
            >
              Your requests
            </button>
          </div>
        );
        return (
          <>
            {/* Desktop: pill sits in the main app header's action slot (top right). Mobile keeps it inline. */}
            <AppHeaderSlot>{tabs}</AppHeaderSlot>
            <div className="md:hidden">{tabs}</div>
          </>
        );
      })()}

      <KpiRow at="md">
        <Kpi tone="warn" litWhen={stats.waitingOnYou} label="Waiting on you" value={String(stats.waitingOnYou)} icon={Clock3} />
        <Kpi tone="neutral" label="Your requests open" value={String(stats.yourRequestsOpen)} icon={Send} />
        <Kpi tone="info" label="Approved · 30 days" value={String(stats.approved30)} icon={Check} />
        <Kpi tone="risk" litWhen={stats.rejected30} label="Rejected · 30 days" value={String(stats.rejected30)} icon={XCircle} />
      </KpiRow>

      {tab === "waiting" ? (
        incoming.length ? (
          <div className="flex flex-col gap-3">
            {incoming.map((row) => (
              canApprove ? <IncomingApprovalCard key={row.id} row={row} onDecided={onDecided} /> : <ApprovalCard key={row.id} row={row} />
            ))}
          </div>
        ) : (
          <EmptyState tab="waiting" />
        )
      ) : tab === "ready" ? (
        <div className="flex flex-col gap-3">
          {ready.map((row) => (
            <ApprovalCard
              key={row.id}
              row={row}
              action={
                canApprove || row.requestedBy === userId ? (
                  <ApprovalGoToInvoiceLink href={documentHref("sale_invoice", { id: row.documentId, number: row.documentNumber })} />
                ) : undefined
              }
            />
          ))}
          {!ready.length ? <p className="p-5 text-sm text-muted-foreground">{t("teamAccess.ready")} (0)</p> : null}
        </div>
      ) : raised.length ? (
        <div className="flex flex-col gap-3">
          {raised.map((row) => (
            <MyRequestCard key={row.id} row={row} onWithdrawn={onWithdrawn} />
          ))}
        </div>
      ) : (
        <EmptyState tab="mine" />
      )}
    </div>
  );
}
