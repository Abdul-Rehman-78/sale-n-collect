"use client";

import Link from "next/link";
import { PeriodStack } from "@/components/collections/bank-statements/period-stack";
import { bankStatementSlug } from "@/lib/bank-statement/slug";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ChevronDown, FileSpreadsheet, FileText, Trash2, Upload } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { groupStatementsByFileName } from "@/lib/bank-statement/group";
import { deleteBankStatement, uploadBankStatement, type BankStatementListRow } from "@/actions/bank-statements";
import { PlatformMobileCardList, PlatformStatusLabel, PlatformTableEmptyRow, PlatformTableShell } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { cn } from "@/lib/utils";
import type { BankStatementStatus } from "@/types/database";

export const BANK_STATEMENT_ACCEPT = ".pdf,.xlsx,.csv,application/pdf";

const STATUS: Record<BankStatementStatus, { label: string; variant: "success" | "warning" | "danger" | "muted" }> = {
  processing: { label: "Processing", variant: "muted" },
  needs_review: { label: "Needs review", variant: "warning" },
  applied: { label: "Applied", variant: "success" },
  failed: { label: "Failed", variant: "danger" },
};

const pkr = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : value.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function statementHref(row: BankStatementListRow) {
  return `/collections/bank-statements/${bankStatementSlug(row.fileName)}`;
}


export function BankStatementsWorkspace({
  initial,
  canUpload,
  canDelete = false,
  mode = "list",
}: {
  initial: BankStatementListRow[];
  canUpload: boolean;
  canDelete?: boolean;
  /** `upload` shows only the upload card, `list` only the statements, `all` both on one page. */
  mode?: "upload" | "list" | "all";
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [uploading, startUpload] = useTransition();
  const [error, setError] = useState("");
  const groups = groupStatementsByFileName(initial);

  const onUpload = () => {
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError("Choose a PDF, XLSX or CSV bank statement first.");
      return;
    }
    setError("");
    const formData = new FormData();
    formData.append("file", file);
    startUpload(async () => {
      const result = await uploadBankStatement(formData);
      if (result.ok && result.id) {
        toast.success(result.message);
        router.push(`/collections/bank-statements/${bankStatementSlug(result.fileName ?? "")}`);
        return;
      }
      setError(result.message);
      if (result.id) router.refresh();
    });
  };

  return (
    <div className="erp-english-only-pane erp-main-safe-bottom min-w-0 space-y-4" dir="ltr" lang="en">
      {uploading ? <JadeedXLoader variant="overlay" message="Reading the bank statement…" /> : null}

      {mode !== "list" ? <section className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-[var(--color-ink)]">Upload a bank statement</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              PDF (read with Firecrawl), XLSX or CSV up to 6 MB. You check every row before anything is recorded.
            </p>
          </div>
          {canUpload ? (
            <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:items-center">
              <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)] px-3 text-sm text-[var(--color-ink-2)] md:w-72">
                <FileText className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{fileName || "Choose PDF, XLSX or CSV"}</span>
                <input
                  ref={inputRef}
                  type="file"
                  accept={BANK_STATEMENT_ACCEPT}
                  className="sr-only"
                  onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")}
                />
              </label>
              <Button type="button" onClick={onUpload} disabled={uploading} className="min-h-11 w-full rounded-xl md:w-auto">
                <Upload className="size-4" aria-hidden />
                {uploading ? "Reading…" : "Upload statement"}
              </Button>
            </div>
          ) : null}
        </div>
        {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
      </section> : null}

      {mode !== "upload" ? <section className="space-y-3">
        <h2 className="px-1 text-sm font-semibold text-[var(--color-ink)]">Statements</h2>

        <div className="hidden md:block">
          <PlatformTableShell minWidth={900} aria-label="Bank statements">
            <thead>
              <tr className="border-b border-[var(--color-border-subtle)] text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">File</th>
                <th className="px-3 py-2.5 font-medium">Period</th>
                <th className="px-3 py-2.5 text-right font-medium">Rows</th>
                <th className="px-3 py-2.5 text-right font-medium">Collected</th>
                <th className="px-3 py-2.5 text-right font-medium">Paid out</th>
                <th className="px-3 py-2.5 font-medium">Checks</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {initial.length === 0 ? (
                <PlatformTableEmptyRow colSpan={8}>No bank statements yet.</PlatformTableEmptyRow>
              ) : null}
              {groups.map((group) => (
                <StatementGroupDesktop key={group.primary.id} group={group} canDelete={canDelete} />
              ))}
            </tbody>
          </PlatformTableShell>
        </div>

        <div className="md:hidden">
          {initial.length === 0 ? (
            <p className="rounded-xl border border-[var(--color-border-subtle)] bg-card p-6 text-center text-sm text-muted-foreground">
              No bank statements yet.
            </p>
          ) : (
            <PlatformMobileCardList>
              {groups.map((group) => (
                <StatementGroupMobile key={group.primary.id} group={group} canDelete={canDelete} />
              ))}
            </PlatformMobileCardList>
          )}
        </div>
      </section> : null}
    </div>
  );
}

/** Confirms, then deletes a statement with its rows. Used on the list and on the review page. */
export function DeleteStatementButton({
  id,
  fileName,
  applied,
  className,
  redirectTo,
}: {
  id: string;
  fileName: string;
  applied: boolean;
  className?: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const onDelete = async () => {
    setPending(true);
    try {
      const result = await deleteBankStatement(id);
      if (result.ok) {
        toast.success(result.message);
        if (redirectTo) router.push(redirectTo);
        else router.refresh();
      } else {
        toast.error(result.message);
      }
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={pending}
        aria-label={`Delete ${fileName}`}
        className={cn("inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60", className)}
      >
        <Trash2 className="size-4" aria-hidden />
        <span>Delete</span>
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => { if (!pending) setOpen(next); }}
        title="Delete this bank statement?"
        description={
          applied
            ? `"${fileName}" and all its rows will be deleted, together with the receivables created from its unmatched credits. Payments already recorded on your existing receivables are kept. This cannot be undone.`
            : `"${fileName}" and all its rows will be deleted. This cannot be undone.`
        }
        confirmLabel={pending ? "Deleting…" : "Delete statement"}
        cancelLabel="Cancel"
        confirmVariant="destructive"
        pending={pending}
        dir="ltr"
        lang="en"
        onConfirm={onDelete}
      />
    </>
  );
}

function StatusCell({ row }: { row: BankStatementListRow }) {
  const status = STATUS[row.status];
  return <PlatformStatusLabel label={status.label} variant={status.variant} />;
}

function ChecksCell({ row }: { row: BankStatementListRow }) {
  if (!row.reconciliation) return <span className="text-muted-foreground">—</span>;
  return row.reconciliation.pass
    ? <PlatformStatusLabel label="All pass" variant="success" icon="check" />
    : <PlatformStatusLabel label="Check rows" variant="danger" icon="alert" />;
}

type StatementGroup = { primary: BankStatementListRow; attempts: BankStatementListRow[] };

/** The file name is a link only for the statement the list opens. Failed and earlier attempts stay plain text. */
function canOpen(row: BankStatementListRow, linkable: boolean) {
  return linkable && row.status !== "failed";
}

function AttemptsToggle({ count, open, onToggle, className }: { count: number; open: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={cn("inline-flex min-h-8 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-[var(--color-ink)]", className)}
    >
      <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      {open ? "Hide" : "Show"} {count} other {count === 1 ? "attempt" : "attempts"}
    </button>
  );
}

function StatementGroupDesktop({ group, canDelete }: { group: StatementGroup; canDelete: boolean }) {
  const [open, setOpen] = useState(false);
  const count = group.attempts.length;
  return (
    <>
      <StatementRowDesktop
        row={group.primary}
        canDelete={canDelete}
        attemptsToggle={count > 0 ? <AttemptsToggle count={count} open={open} onToggle={() => setOpen((value) => !value)} /> : null}
      />
      <AnimatePresence initial={false}>
        {open ? group.attempts.map((row) => <StatementRowDesktop key={row.id} row={row} canDelete={canDelete} linkable={false} nested />) : null}
      </AnimatePresence>
    </>
  );
}

function StatementRowDesktop({
  row,
  canDelete,
  linkable = true,
  nested = false,
  attemptsToggle = null,
}: {
  row: BankStatementListRow;
  canDelete: boolean;
  linkable?: boolean;
  nested?: boolean;
  attemptsToggle?: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.tr
      {...(nested ? attemptMotion(reduce, "row") : {})}
      className={cn("border-b border-[var(--color-border-subtle)] last:border-b-0 hover:bg-[var(--color-lavender-soft)]/40", nested && "bg-[var(--color-field)]/40")}
    >
      <td className={cn("max-w-[260px] px-4 py-3", nested && "pl-10")}>
        <div className="flex min-w-0 items-center gap-2">
          {row.sourceKind === "pdf" ? <FileText className="size-4 shrink-0" aria-hidden /> : <FileSpreadsheet className="size-4 shrink-0" aria-hidden />}
          {canOpen(row, linkable) ? (
            <Link
              href={statementHref(row)}
              className="min-w-0 truncate font-medium text-[var(--color-ink)] underline-offset-4 hover:underline"
              title={row.fileName}
            >
              {row.fileName}
            </Link>
          ) : (
            <span className="min-w-0 truncate font-medium text-[var(--color-ink)]" title={row.fileName}>{row.fileName}</span>
          )}
        </div>
        {row.error ? <p className="mt-1 truncate text-xs text-destructive" title={row.error}>{row.error}</p> : null}
        {attemptsToggle ? <div className="mt-1">{attemptsToggle}</div> : null}
      </td>
      <td className="px-3 py-3"><PeriodStack row={row} /></td>
      <td className="px-3 py-3 text-right tabular-nums">{row.rowCount.toLocaleString("en-PK")}</td>
      <td className="px-3 py-3 text-right tabular-nums">{pkr(row.totalCredits)}</td>
      <td className="px-3 py-3 text-right tabular-nums">{pkr(row.totalDebits)}</td>
      <td className="px-3 py-3"><ChecksCell row={row} /></td>
      <td className="px-3 py-3"><StatusCell row={row} /></td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-1">
          <StatementLink row={row} linkable={linkable} className="inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-field)]" />
          {canDelete ? <DeleteStatementButton id={row.id} fileName={row.fileName} applied={row.status === "applied"} className="min-h-9 px-3" /> : null}
        </div>
      </td>
    </motion.tr>
  );
}

function StatementGroupMobile({ group, canDelete }: { group: StatementGroup; canDelete: boolean }) {
  const [open, setOpen] = useState(false);
  const count = group.attempts.length;
  return (
    <div className="space-y-2">
      <StatementCardMobile
        row={group.primary}
        canDelete={canDelete}
        attemptsToggle={count > 0 ? <AttemptsToggle count={count} open={open} onToggle={() => setOpen((value) => !value)} /> : null}
      />
      <AnimatePresence initial={false}>
        {open ? group.attempts.map((row) => <StatementCardMobile key={row.id} row={row} canDelete={canDelete} linkable={false} nested />) : null}
      </AnimatePresence>
    </div>
  );
}

function StatementCardMobile({
  row,
  canDelete,
  linkable = true,
  nested = false,
  attemptsToggle = null,
}: {
  row: BankStatementListRow;
  canDelete: boolean;
  linkable?: boolean;
  nested?: boolean;
  attemptsToggle?: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      {...(nested ? attemptMotion(reduce, "card") : {})}
      className={cn("rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4", nested && "ml-4 overflow-hidden bg-[var(--color-field)]/40")}
    >
      <div className="flex items-start justify-between gap-3">
        {canOpen(row, linkable) ? (
          <Link href={statementHref(row)} className="min-w-0 truncate text-sm font-semibold text-[var(--color-ink)] underline-offset-4 hover:underline">
            {row.fileName}
          </Link>
        ) : (
          <span className="min-w-0 truncate text-sm font-semibold text-[var(--color-ink)]">{row.fileName}</span>
        )}
        <StatusCell row={row} />
      </div>
      <div className="mt-2"><PeriodStack row={row} /></div>
      <p className="mt-1 text-xs text-muted-foreground">{row.rowCount.toLocaleString("en-PK")} rows</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div><p className="text-[11px] text-muted-foreground">Collected</p><p className="tabular-nums">{pkr(row.totalCredits)}</p></div>
        <div><p className="text-[11px] text-muted-foreground">Paid out</p><p className="tabular-nums">{pkr(row.totalDebits)}</p></div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <ChecksCell row={row} />
        <div className="flex items-center gap-2">
          {canDelete ? <DeleteStatementButton id={row.id} fileName={row.fileName} applied={row.status === "applied"} className="min-h-11 px-3" /> : null}
          <StatementLink row={row} linkable={linkable} className={cn("inline-flex min-h-11 items-center rounded-xl bg-[var(--color-field)] px-4 text-sm font-medium")} />
        </div>
      </div>
      {attemptsToggle ? <div className="mt-2">{attemptsToggle}</div> : null}
    </motion.div>
  );
}

/** Enter and exit motion for earlier attempts. Rows slide and fade; cards grow open and fold shut. */
function attemptMotion(reduce: boolean | null, kind: "row" | "card") {
  const transition = { duration: reduce ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] as const };
  if (kind === "row") {
    const hidden = { opacity: 0, y: -6 };
    const shown = { opacity: 1, y: 0 };
    return { initial: hidden, animate: shown, exit: hidden, transition };
  }
  const hidden = { opacity: 0, height: 0 };
  const shown = { opacity: 1, height: "auto" };
  return { initial: hidden, animate: shown, exit: hidden, transition };
}

function StatementLink({ row, linkable = true, className }: { row: BankStatementListRow; linkable?: boolean; className?: string }) {
  // A statement that could not be read, or an earlier attempt, has no review page of its own, so no link.
  if (!canOpen(row, linkable)) return null;
  return (
    <Link href={statementHref(row)} className={className}>
      {row.status === "applied" ? "View" : "Review"}
    </Link>
  );
}
