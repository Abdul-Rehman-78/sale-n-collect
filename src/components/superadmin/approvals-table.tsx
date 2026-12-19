"use client";

import { useMemo, useState } from "react";
import { ApprovalDecisionDialog } from "@/components/superadmin/approval-decision-dialog";
import { PlatformListFooter } from "@/components/platform/platform-list-footer";
import {
  PLATFORM_DEFAULT_PAGE_SIZE,
  PlatformListToolbar,
} from "@/components/platform/platform-list-toolbar";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformMobileCardList,
  PlatformTableEmptyRow,
  PlatformTableShell,
  formatEmptyCell,
} from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ApprovalTableRow = {
  id: string;
  title: string;
  completedBy: string;
  note: string;
  companyName: string;
  initiatedBy: string;
  initiatedByEmail: string;
  initiatedAt: string;
};

function formatSubmitted(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-PK", { dateStyle: "short" });
}

export function ApprovalsTable({ rows }: { rows: ApprovalTableRow[] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PLATFORM_DEFAULT_PAGE_SIZE);
  const [decision, setDecision] = useState<(ApprovalTableRow & { status: "approved" | "rejected" }) | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      [row.title, row.companyName, row.initiatedBy, row.initiatedByEmail, row.note]
        .join("\n")
        .toLowerCase()
        .includes(needle)
    );
  }, [query, rows]);

  const pageSizeNum = Number(pageSize) || Number(PLATFORM_DEFAULT_PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSizeNum));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSizeNum, safePage * pageSizeNum);
  const emptyCopy =
    rows.length === 0 ? "No pending approvals." : "No approvals match your search.";

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <SuperadminHeaderActions>
        <PlatformListToolbar
          placement="header"
          query={query}
          onQueryChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          pageSize={pageSize}
          onPageSizeChange={(value) => {
            setPageSize(value);
            setPage(1);
          }}
          placeholder="Search approvals"
          searchLabel="Search approvals"
        />
      </SuperadminHeaderActions>
      <div className="hidden md:block">
        <PlatformTableShell minWidth="56rem" aria-label="Pending approvals">
        <thead>
          <tr>
            <th className={PLATFORM_TABLE_HEAD}>Request</th>
            <th className={PLATFORM_TABLE_HEAD}>Company</th>
            <th className={PLATFORM_TABLE_HEAD}>Initiated by</th>
            <th className={PLATFORM_TABLE_HEAD}>Submitted</th>
            <th className={PLATFORM_TABLE_HEAD}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {pageRows.length === 0 ? (
            <PlatformTableEmptyRow colSpan={5}>{emptyCopy}</PlatformTableEmptyRow>
          ) : (
            pageRows.map((row) => (
              <tr key={row.id} className={PLATFORM_TABLE_ROW}>
                <td className={PLATFORM_TABLE_CELL}>
                  <p className="font-medium">{row.title}</p>
                  {row.note ? (
                    <p className="mt-1 text-xs text-pretty text-muted-foreground">{row.note}</p>
                  ) : null}
                  {row.completedBy ? (
                    <p className="mt-1 text-xs text-pretty text-muted-foreground">{row.completedBy}</p>
                  ) : null}
                </td>
                <td className={PLATFORM_TABLE_CELL}>{formatEmptyCell(row.companyName)}</td>
                <td className={PLATFORM_TABLE_CELL}>
                  <p>{formatEmptyCell(row.initiatedBy)}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatEmptyCell(row.initiatedByEmail)}
                  </p>
                </td>
                <td className={cn(PLATFORM_TABLE_CELL, "tabular-nums text-muted-foreground")}>
                  {formatSubmitted(row.initiatedAt)}
                </td>
                <td className={PLATFORM_TABLE_CELL}>
                  <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setDecision({ ...row, status: "approved" })}
                        className="min-h-10 transition-transform active:scale-[0.96]"
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDecision({ ...row, status: "rejected" })}
                        className="min-h-10 transition-transform active:scale-[0.96]"
                      >
                        Reject
                      </Button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
        </PlatformTableShell>
      </div>

      <PlatformMobileCardList>
        {pageRows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground text-pretty">{emptyCopy}</p>
        ) : (
          pageRows.map((row) => (
            <article key={row.id} className="space-y-3 p-4">
              <div>
                <p className="text-base font-medium text-pretty">{row.title}</p>
                {row.note ? (
                  <p className="mt-1 text-sm text-pretty text-muted-foreground">{row.note}</p>
                ) : null}
                {row.completedBy ? (
                  <p className="mt-1 text-xs text-pretty text-muted-foreground">{row.completedBy}</p>
                ) : null}
              </div>
              <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Company</dt>
                  <dd className="mt-0.5">{formatEmptyCell(row.companyName)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Submitted</dt>
                  <dd className="mt-0.5 tabular-nums text-muted-foreground">{formatSubmitted(row.initiatedAt)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Initiated by</dt>
                  <dd className="mt-0.5">
                    {formatEmptyCell(row.initiatedBy)}
                    {row.initiatedByEmail ? (
                      <span className="block text-xs text-muted-foreground break-all">{row.initiatedByEmail}</span>
                    ) : null}
                  </dd>
                </div>
              </dl>
              <div className="flex flex-col gap-2 border-t border-[var(--color-border-subtle)] pt-3 sm:flex-row">
                <Button
                  type="button"
                  onClick={() => setDecision({ ...row, status: "approved" })}
                  className="min-h-11 w-full transition-transform active:scale-[0.96] sm:flex-1"
                >
                  Approve
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDecision({ ...row, status: "rejected" })}
                  className="min-h-11 w-full transition-transform active:scale-[0.96] sm:flex-1"
                >
                  Reject
                </Button>
              </div>
            </article>
          ))
        )}
      </PlatformMobileCardList>

      <PlatformListFooter
        page={safePage}
        pageSize={pageSizeNum}
        total={filtered.length}
        onPage={setPage}
      />
      {decision && <ApprovalDecisionDialog key={`${decision.id}-${decision.status}`} request={decision} onClose={() => setDecision(null)} />}
    </div>
  );
}
