"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { FiscalizeApprovalThread } from "@/components/approvals/fiscalize-approval-thread";
import type { ApprovalRow } from "@/actions/fiscalize-approvals";
import { timeAgo } from "@/lib/fiscalize-time";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<ApprovalRow["status"], { bg: string; fg: string; label: string }> = {
  pending: { bg: "bg-amber-50 dark:bg-amber-950/40", fg: "text-amber-800 dark:text-amber-200", label: "Waiting" },
  approved: {
    bg: "bg-[var(--color-success-ink)]/10",
    fg: "text-[var(--color-success-ink)]",
    label: "Approved",
  },
  rejected: { bg: "bg-red-50 dark:bg-red-950/40", fg: "text-red-600 dark:text-red-400", label: "Not approved" },
  used: { bg: "bg-[var(--color-violet-soft)]", fg: "text-[var(--color-ink)]", label: "Sent to FBR" },
  cancelled: { bg: "bg-[var(--color-field)]", fg: "text-muted-foreground", label: "Cancelled" },
};

export function StatusPill({ status }: { status: ApprovalRow["status"] }) {
  const tone = STATUS_TONE[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold", tone.bg, tone.fg)}>
      {tone.label}
    </span>
  );
}

const PILL_BUTTON =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--color-field)] px-3 text-sm font-medium text-[var(--color-ink)] hover:opacity-90";

/**
 * One approval as a card. Collapsed by default, it shows the invoice, the people and the latest round,
 * with "View thread" and "Open full page" side by side. Expanding it reveals the progress chips, the
 * full message thread, the card's actions, and the "Open full page" link in the footer.
 * `action` is an optional extra button (e.g. "Go to invoice to send") shown in the same button row.
 */
export function ApprovalCard({
  row,
  status,
  action,
  children,
}: {
  row: ApprovalRow;
  status?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const round = row.thread.reduce((max, event) => Math.max(max, event.round), 1);
  const lastAt = row.thread.at(-1)?.at ?? row.createdAt;
  const detailHref = `/approvals/fiscalize/${row.id}`;

  return (
    <article className="erp-dash-rise overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card">
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 p-4 md:p-5">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <StatusPill status={row.status} />
            <span className="text-base font-semibold text-[var(--color-ink)]">{row.documentNumber || "Invoice"}</span>
            {row.partyName ? <span className="truncate text-sm text-muted-foreground">{row.partyName}</span> : null}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <DicebearAvatar userId={row.requestedBy} avatarStyle={row.requesterAvatarStyle} size={22} fallbackInitial={row.requesterName} alt="" />
            <span className="font-medium text-[var(--color-ink)]">{row.requesterName}</span>
            <span aria-hidden>→</span>
            <DicebearAvatar userId={row.assignedTo} avatarStyle={row.assigneeAvatarStyle} size={22} fallbackInitial={row.assigneeName} alt="" />
            <span className="truncate">
              {row.assigneeName} · Round {round} · {timeAgo(lastAt)}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="text-base font-semibold tabular-nums text-[var(--color-ink)]">{pkr(row.documentAmount)}</span>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {action}
            {!open ? (
              <Link href={detailHref} className={PILL_BUTTON}>
                Open full page
              </Link>
            ) : null}
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen((current) => !current)}
              className={cn(PILL_BUTTON, "cursor-pointer")}
            >
              {open ? "Hide thread" : "View thread"}
              <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {open ? (
        <div id={panelId} className="flex flex-col gap-5 border-t border-[var(--color-border-subtle)] p-4 md:p-5">
          <FiscalizeApprovalThread events={row.thread} />

          {children ? <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-4">{children}</div> : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-4">
            <div className="min-w-0">{status}</div>
            <Link href={detailHref} className={cn(PILL_BUTTON, "ms-auto shrink-0")}>
              Open full page
            </Link>
          </div>
        </div>
      ) : null}
    </article>
  );
}
