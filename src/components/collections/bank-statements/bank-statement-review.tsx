"use client";

import { ApprovalPill } from "@/components/collections/bank-statements/approval-pill";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { useReducedMotion } from "framer-motion";
import { BillAllocationControl } from "@/components/collections/bank-statements/bill-allocation-control";
import {
  acceptBankStatementSuggestions,
  moveBankStatementRowsToBoard,
  setBankStatementCreditBills,
  setBankStatementCreditClient,
  updateBankStatementRow,
  type BankStatementDetail,
  type BankStatementRowPatch,
} from "@/actions/bank-statements";
import { useDragSelect } from "@/components/collections/use-drag-select";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { PartySelectField } from "@/components/party-select-field";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PLATFORM_PAGE_SIZE_OPTIONS } from "@/components/platform/platform-list-toolbar";
import { ERP_TOOLBAR_CONTROL } from "@/lib/erp-pill-styles";
import { useBankStatementApply } from "@/components/collections/bank-statements/bank-statement-apply-provider";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ReviewStatusBar } from "@/components/collections/bank-statements/review/review-status-bar";
import { FLAG_LABEL, ROW_SLIDE_CSS, ReviewGrid, flagList } from "@/components/collections/bank-statements/review/review-grid";
import { MatchingOverview } from "@/components/collections/bank-statements/review/review-matching";
import { MobileCards, MobileMatchSheet } from "@/components/collections/bank-statements/review/review-mobile";
import { ReviewActionPill } from "@/components/collections/bank-statements/review/review-action-pill";
import { StatementSummary, amountText } from "@/components/collections/bank-statements/review/review-summary";
import { round2, type BankStatementReconciliation } from "@/lib/bank-statement/core";
import { BILL_KIND_LABEL, type OpenBill } from "@/lib/bank-statement/bill-allocation";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { dailyCollected, groupByDate, matchProgress, rowMatchState, statementEquation } from "@/lib/bank-statement/review-model";
import { cn } from "@/lib/utils";
import type { BankStatementTransaction } from "@/types/database";

const NO_MATCH = "__none__";

/** Invoice month as "May 2026", or "No date" when the bill has none. Reads the date text, so no timezone shift. */
const billMonth = (date: string | null) =>
  date ? new Date(`${date.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "No date";

type Row = BankStatementTransaction;
type RowFilter = "all" | "needs" | "debit" | "flagged";

export function BankStatementReview({ detail, canApply, canDelete = false }: { detail: BankStatementDetail; canApply: boolean; canDelete?: boolean }) {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Row[]>(detail.transactions);
  const [reconciliation, setReconciliation] = useState<BankStatementReconciliation | null>(detail.statement.reconciliation);
  const [status, setStatus] = useState(detail.statement.status);
  const [focusOpen, setFocusOpen] = useState(false);

  // Sync local view state whenever RSC refresh delivers fresh rows, reconciliation, or status.
  useEffect(() => {
    setTransactions(detail.transactions);
    setReconciliation(detail.statement.reconciliation);
    setStatus(detail.statement.status);
  }, [detail.transactions, detail.statement.reconciliation, detail.statement.status]);
  const applier = useBankStatementApply();
  const ownRun = applier.run?.statementId === detail.statement.id ? applier.run : null;
  const applying = applier.running && ownRun !== null;

  // The runner lives in the layout, so it may finish while this page is open or after coming back to it.
  useEffect(() => {
    if (ownRun?.progress.phase !== "done") return;
    if (ownRun.progress.failedPayment + ownRun.progress.failedLane === 0) setStatus("applied");
  }, [ownRun?.progress.phase, ownRun?.progress.failedPayment, ownRun?.progress.failedLane]);
  const [saving, startSave] = useTransition();
  const [accepting, startAccepting] = useTransition();
  const [moving, startMove] = useTransition();
  const [moved, setMoved] = useState(false);
  const [filter, setFilter] = useState<RowFilter>("all");
  const [day, setDay] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);

  const canPrepare = detail.canPrepare || canApply;
  const locked = status === "applied" || !canPrepare;
  const canAccept = !locked && !saving && !accepting;
  const candidateOptions = useMemo(
    () => [{ value: NO_MATCH, label: "No match" }, ...detail.candidates.map((c) => ({ value: c.id, label: c.label, description: `PKR ${amountText(c.outstanding)} due` }))],
    [detail.candidates],
  );
  const candidateById = useMemo(
    () => new Map(detail.candidates.map((candidate) => [candidate.id, candidate])),
    [detail.candidates],
  );
  const pendingCredits = transactions.filter((t) => !t.ignored && Number(t.credit) > 0 && !t.paymentId);
  const equation = useMemo(() => statementEquation(reconciliation, transactions), [reconciliation, transactions]);
  const progress = useMemo(() => matchProgress(transactions), [transactions]);
  const days = useMemo(() => dailyCollected(transactions), [transactions]);
  const [addedClients, setAddedClients] = useState<{ id: string; name: string; kind: "customer" }[]>([]);
  const clientParties = useMemo(
    () => [...detail.clients.map((client) => ({ id: client.id, name: client.name, kind: "customer" as const })), ...addedClients],
    [detail.clients, addedClients],
  );
  const counts = useMemo(
    () => ({
      all: transactions.length,
      needs: transactions.filter((t) => {
        const state = rowMatchState(t);
        return state === "none" || state === "suggested";
      }).length,
      debit: transactions.filter((t) => Number(t.debit) > 0).length,
      flagged: transactions.filter((t) => flagList(t).length > 0 && !t.ignored).length,
    }),
    [transactions],
  );
  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return transactions.filter((t) => {
      if (day && t.txnDate !== day) return false;
      if (filter === "needs") {
        const state = rowMatchState(t);
        if (state !== "none" && state !== "suggested") return false;
      }
      if (filter === "debit" && !(Number(t.debit) > 0)) return false;
      if (filter === "flagged" && !(flagList(t).length > 0 && !t.ignored)) return false;
      if (!needle) return true;
      return `${t.description} ${t.reference} ${t.clientName}`.toLowerCase().includes(needle);
    });
  }, [transactions, filter, query, day]);
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = useMemo(() => visibleRows.slice((currentPage - 1) * pageSize, currentPage * pageSize), [visibleRows, currentPage, pageSize]);
  const pageGroups = useMemo(() => groupByDate(pageRows), [pageRows]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  // Only rows still shown by the search and filter stay selected, so a move never touches a hidden row.
  useEffect(() => {
    const shown = new Set(visibleRows.map((row) => row.id));
    setSelectedIds((prev) => {
      if ([...prev].every((id) => shown.has(id))) return prev;
      return new Set([...prev].filter((id) => shown.has(id)));
    });
  }, [visibleRows]);
  // Any change to the selection ends the "moved" state, so the bar goes back to "Move to board".
  useEffect(() => {
    setMoved(false);
  }, [selectedIds]);
  const reduceMotion = useReducedMotion();
  const toggleRow = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const pageAllSelected = pageRows.length > 0 && pageRows.every((row) => selectedIds.has(row.id));
  const togglePage = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const row of pageRows) {
        if (pageAllSelected) next.delete(row.id);
        else next.add(row.id);
      }
      return next;
    });
  const dragSelect = useDragSelect({
    orderedIds: pageRows.map((row) => row.id),
    isSelected: (id) => selectedIds.has(id),
    onApply: (updates) =>
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const [id, on] of updates) {
          if (on) next.add(id);
          else next.delete(id);
        }
        return next;
      }),
    enabled: true,
  });

  // The active row drives the formula bar. It falls back to the first row on the page.
  const activeRow = useMemo(
    () => visibleRows.find((row) => row.id === activeId) ?? pageRows[0] ?? null,
    [visibleRows, pageRows, activeId],
  );
  const sheetRow = sheetId ? (transactions.find((row) => row.id === sheetId) ?? null) : null;

  function save(id: string, patch: BankStatementRowPatch) {
    const notesOnly = Object.keys(patch).every((key) => key === "notes");
    startSave(async () => {
      const result = await updateBankStatementRow(detail.statement.id, id, patch);
      if (!result.ok || !result.transactions || !result.reconciliation) {
        toast.error(result.message);
        router.refresh();
        return;
      }
      setTransactions(result.transactions);
      setReconciliation(result.reconciliation);
      if (notesOnly) toast.success(result.message || "Note saved.");
    });
  }

  /** Confirms the receivable the system suggested, so it counts as a person's choice. */
  function acceptSuggestion(row: Row) {
    if (!row.matchedReceivableId || locked) return;
    save(row.id, { matchedReceivableId: row.matchedReceivableId });
  }

  /** Confirms suggestions in one batch request, then updates local state and reports once. */
  function acceptSuggestions(rows: Row[]) {
    const targets = rows.filter((row) => rowMatchState(row) === "suggested" && row.matchedReceivableId);
    if (targets.length === 0 || locked) return;
    startAccepting(async () => {
      const result = await acceptBankStatementSuggestions(
        detail.statement.id,
        targets.map((row) => row.id),
      );
      if (result.transactions) setTransactions(result.transactions);
      if (result.reconciliation) setReconciliation(result.reconciliation);
      if (result.failed) toast.error(result.message);
      else toast.success(result.message);
    });
  }

  function moveSelectedToBoard() {
    const selectedRows = visibleRows.filter((row) => selectedIds.has(row.id));
    // Credits paid on bills are already on the board as paid bills, so they need no move.
    const billedOnly = selectedRows.filter((row) => (row.billAllocations?.length ?? 0) > 0);
    if (billedOnly.length > 0 && billedOnly.length === selectedRows.length) {
      toast.success("These credits are paid on their bills. The bills are in the Paid column.");
      return;
    }
    // Credits go to the credit column using their receivable. Paid-out rows get a debit receivable first.
    const creditIds = selectedRows.filter((row) => Number(row.credit) > 0 && row.receivableId).map((row) => row.receivableId as string);
    const debitRowIds = selectedRows.filter((row) => Number(row.debit) > 0 && !(Number(row.credit) > 0)).map((row) => row.id);
    if (creditIds.length === 0 && debitRowIds.length === 0) {
      toast.error("The selected rows are not on the board yet. Apply the statement first.");
      return;
    }
    startMove(async () => {
      const result = await moveBankStatementRowsToBoard(creditIds, debitRowIds);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      // Stay in the bar with a "View on board" button. Changing the selection clears this state.
      setMoved(true);
    });
  }

  function saveBills(row: Row, allocations: { receivableId: string; amount: number }[]) {
    startSave(async () => {
      const result = await setBankStatementCreditBills(detail.statement.id, row.id, allocations);
      if (result.transaction) {
        const updated = result.transaction;
        setTransactions((current) => current.map((t) => (t.id === row.id ? { ...t, ...updated } : t)));
      }
      if (!result.ok) {
        toast.error(result.message);
        router.refresh();
        return;
      }
      toast.success(result.message);
      router.refresh();
    });
  }

  function saveClient(row: Row, partyId: string) {
    startSave(async () => {
      const result = await setBankStatementCreditClient(detail.statement.id, row.id, partyId);
      if (!result.ok || !result.transaction) {
        toast.error(result.message);
        return;
      }
      const updated = result.transaction;
      setTransactions((current) => current.map((t) => (t.id === row.id ? { ...t, ...updated } : t)));
      toast.success(result.message);
    });
  }

  function approve() {
    // The single Approve button is the confirmation: with failed checks, approving acknowledges them.
    void applier.start({ statementId: detail.statement.id, fileName: detail.statement.fileName, acknowledge: !!reconciliation && !reconciliation.pass });
  }

  // A credit paid on bills shows what those bills still owe after the payment; hover lists each bill.
  const billById = useMemo(() => new Map(detail.allocatedBills.map((bill) => [bill.receivableId, bill] as const)), [detail.allocatedBills]);
  const renderBalance = (row: Row) => {
    if (row.ignored || !(row.billAllocations?.length)) return null;
    const known = row.billAllocations.map((item) => billById.get(item.receivableId)).filter((bill): bill is OpenBill => Boolean(bill));
    if (known.length === 0) return null;
    const left = round2(known.reduce((sum, bill) => sum + bill.outstanding, 0));
    return (
      <TooltipProvider delay={120}>
        <Tooltip>
          <TooltipTrigger render={<span tabIndex={0} className="block w-full cursor-help text-right outline-none focus-visible:ring-2 focus-visible:ring-ring" />}>
            {amountText(left) || "0.00"}
          </TooltipTrigger>
          <TooltipContent className="block w-72 max-w-none whitespace-normal p-3 text-left">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.05em] opacity-70">Left after this payment</p>
            <ul className="space-y-2.5">
              {known.map((bill) => (
                <li key={bill.receivableId} className="text-xs leading-snug">
                  <div className="flex justify-between gap-3 font-semibold">
                    <span>{bill.invoiceNo || bill.referenceNo}</span>
                    <span className="tabular-nums">Rs {amountText(bill.outstanding) || "0.00"}</span>
                  </div>
                  <div className="opacity-70">
                    {BILL_KIND_LABEL[bill.kind]} · {billMonth(bill.invoiceDate)} · {bill.referenceNo}
                  </div>
                  <div className="tabular-nums opacity-70">
                    Bill Rs {amountText(bill.total) || "0.00"} · paid Rs {amountText(bill.paid) || "0.00"}
                  </div>
                </li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  };

  /** The control that sets a credit's client. `cell` is the compact table version, `field` the full-size one. */
  const renderClient = (row: Row, variant: "cell" | "field" = "field") => {
    const isCredit = Number(row.credit) > 0;
    const state = rowMatchState(row);
    const recordedOnReceivable = Boolean(row.paymentId) && Boolean(row.matchedReceivableId);
    const inLane = Boolean(row.paymentId) && Boolean(row.receivableId);

    if (row.ignored) return <span className="text-xs text-muted-foreground">Already imported · skipped</span>;
    if (!isCredit) return <span className="text-xs text-muted-foreground">Money out</span>;
    if (inLane) {
      // After posting, the client of a lane credit can still be set. The receivable made for it follows.
      return (
        <div className="flex min-w-0 flex-col gap-1 [&_label]:sr-only">
          <PartySelectField
            kind="customer"
            label={`Client for row ${row.rowIndex}`}
            value={row.partyId ?? ""}
            parties={clientParties}
            remoteSearch={detail.clients.length >= 1000}
            disabled={!canApply || saving}
            onChange={(partyId) => partyId && saveClient(row, partyId)}
            onPartyCreated={(party) => setAddedClients((current) => [...current, { id: party.id, name: party.name, kind: "customer" as const }])}
          />
          <BillAllocationControl
            credit={Number(row.credit)}
            bills={row.partyId ? detail.bills.filter((bill) => bill.partyId === row.partyId) : []}
            current={[]}
            clientSelected={Boolean(row.partyId)}
            disabled={!canApply || saving || !row.partyId}
            onSave={(allocations) => saveBills(row, allocations)}
          />
        </div>
      );
    }
    if (recordedOnReceivable) {
      return <span className="block truncate text-[13px] font-medium" title={row.clientName}>{row.clientName || "Existing receivable"}</span>;
    }
    const billed = row.billAllocations ?? [];
    if (row.paymentId && billed.length > 0) {
      // Applied: the payments were recorded on the bills.
      return (
        <span className="block truncate text-[13px] font-medium" title={row.clientName}>
          {row.clientName || "Bills"} · {billed.length} bill{billed.length > 1 ? "s" : ""} paid
        </span>
      );
    }
    if (!row.paymentId && !row.matchedReceivableId && state !== "suggested") {
      // Not applied yet: pick the client, then split the credit across that client's bills.
      return (
        <div className="flex min-w-0 flex-col gap-1 [&_label]:sr-only">
          <PartySelectField
            kind="customer"
            label={`Client for row ${row.rowIndex}`}
            value={row.partyId ?? ""}
            parties={clientParties}
            remoteSearch={detail.clients.length >= 1000}
            disabled={locked || saving}
            onChange={(partyId) => partyId && saveClient(row, partyId)}
            onPartyCreated={(party) => setAddedClients((current) => [...current, { id: party.id, name: party.name, kind: "customer" as const }])}
          />
          <BillAllocationControl
            credit={Number(row.credit)}
            bills={row.partyId ? detail.bills.filter((bill) => bill.partyId === row.partyId) : []}
            current={billed.map((item) => ({
              receivableId: item.receivableId,
              amount: Number(item.amount),
              paid: Boolean(item.paymentId),
              label: `${item.billKind === "rental" ? "Monthly rental" : "Electricity"} · Invoice ${billById.get(item.receivableId)?.invoiceNo || item.referenceNo}`,
            }))}
            clientSelected={Boolean(row.partyId)}
            disabled={locked || saving || !row.partyId}
            onSave={(allocations) => saveBills(row, allocations)}
          />
        </div>
      );
    }
    if (variant === "cell" && state === "suggested" && !locked) {
      return (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            acceptSuggestion(row);
          }}
          disabled={!canAccept}
          aria-label={`Accept suggested client ${row.clientName} for row ${row.rowIndex}`}
          className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-lg border border-dashed border-[#9B8CE6] bg-[var(--color-lavender-soft)] pl-2.5 pr-1.5 text-[13px] font-semibold text-[#2F2377] transition-colors hover:bg-[var(--color-lavender-soft)]/70 disabled:opacity-60 dark:text-[#CFC6FF]"
        >
          <span className="truncate">{row.clientName || "Suggested"}</span>
          <span className="shrink-0 rounded-full bg-card px-1.5 py-px text-[11px]">Accept</span>
        </button>
      );
    }
    return (
      <ErpDropdown
        value={row.matchedReceivableId ?? NO_MATCH}
        options={candidateOptions}
        searchable
        size="sm"
        disabled={locked || saving}
        placeholder={variant === "cell" ? "Select client" : "No match"}
        aria-label={`Match row ${row.rowIndex}`}
        className={cn(state === "confirmed" && "bg-[#DDF0E6] text-[#0B5A3A] dark:bg-emerald-950/40 dark:text-emerald-300")}
        onChange={(value) => save(row.id, { matchedReceivableId: value === NO_MATCH ? null : value })}
      />
    );
  };

  const laneChip = (row: Row) => {
    if (row.ignored || !(Number(row.credit) > 0)) return null;
    if (row.applyError) {
      return (
        <span role="alert" title={row.applyError} className="mt-0.5 block truncate text-[10.5px] font-semibold text-destructive">
          {row.applyError}
        </span>
      );
    }
    const matched = !row.paymentId && row.matchedReceivableId ? candidateById.get(row.matchedReceivableId) : undefined;
    if (matched && Number(row.credit) - matched.outstanding > 0.005) {
      const msg = `Exceeds due balance (Rs ${amountText(matched.outstanding)})`;
      return (
        <span title={msg} className="mt-0.5 block truncate text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
          {msg}
        </span>
      );
    }
    const recordedOnReceivable = Boolean(row.paymentId) && Boolean(row.matchedReceivableId);
    const inLane = Boolean(row.paymentId) && Boolean(row.receivableId);
    const billCount = row.billAllocations?.length ?? 0;
    const text = billCount
      ? row.paymentId
        ? `Paid on ${billCount} bill${billCount > 1 ? "s" : ""}`
        : `Linked to ${billCount} bill${billCount > 1 ? "s" : ""}`
      : recordedOnReceivable ? "Recorded on receivable" : inLane ? "In Bank statement lane" : row.matchedReceivableId ? "Matched receivable" : "Goes to Bank statement lane";
    return <span className="mt-0.5 block truncate text-[10.5px] font-semibold text-[#3F2FA0] dark:text-[#CFC6FF]">{text}</span>;
  };

  const checkedRows = visibleRows.filter((row) => selectedIds.has(row.id));
  const statRows = checkedRows.length ? checkedRows : activeRow ? [activeRow] : [];
  const stat = {
    label: checkedRows.length ? "Selection" : activeRow ? `Row #${activeRow.rowIndex}` : "No row",
    count: statRows.length,
    credits: statRows.reduce((sum, row) => sum + Number(row.credit), 0),
    debits: statRows.reduce((sum, row) => sum + Number(row.debit), 0),
  };
  const selectedSuggestions = checkedRows.filter((row) => rowMatchState(row) === "suggested");

  const filters = [
    { id: "all", label: "All", count: counts.all },
    { id: "needs", label: "Needs client", count: counts.needs },
    { id: "debit", label: "Money out", count: counts.debit },
    { id: "flagged", label: "Flagged", count: counts.flagged },
  ] as const;

  const actionPill = (
    <ReviewActionPill
        count={selectedIds.size}
        creditSum={checkedRows.reduce((sum, row) => sum + Number(row.credit), 0)}
        suggestionCount={selectedSuggestions.length}
        moving={moving}
        moved={moved}
        canApply={canApply}
        canAccept={canAccept}
        reduceMotion={reduceMotion}
        onClear={() => setSelectedIds(new Set())}
        onAcceptSuggestions={() => acceptSuggestions(selectedSuggestions)}
        onMove={moveSelectedToBoard}
        onViewBoard={() => router.push("/collections/board")}
      />
  );

  const pageSizeDropdown = (
    <ErpDropdown
            value={String(pageSize)}
            aria-label="Rows per page"
            options={PLATFORM_PAGE_SIZE_OPTIONS.map((option) => ({ ...option, shortLabel: option.value }))}
            onChange={(value) => {
              setPageSize(Number(value));
              setPage(1);
            }}
            className={cn(ERP_TOOLBAR_CONTROL, "w-full")}
            compact
          />
  );

  const combinedBar = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-[var(--color-field)] px-[18px] py-2">
      <ReviewStatusBar bare label={stat.label} count={stat.count} credits={stat.credits} debits={stat.debits} shown={visibleRows.length} total={transactions.length} />
      <span className="text-[13px] tabular-nums text-muted-foreground">
        {visibleRows.length ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, visibleRows.length)}` : "0"} of {visibleRows.length.toLocaleString("en-PK")}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <Pager current={currentPage} count={pageCount} onChange={setPage} />
        <div className="w-32">{pageSizeDropdown}</div>
      </div>
    </div>
  );

  const pageFooter = visibleRows.length > 0 ? (
    <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
      <p className="text-center text-sm tabular-nums text-muted-foreground sm:text-start">
        Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, visibleRows.length)} of {visibleRows.length.toLocaleString("en-PK")}
      </p>
      <Pager current={currentPage} count={pageCount} onChange={setPage} className="justify-center" />
      <div className="flex justify-center sm:justify-end">
        <div className="w-32">
          {pageSizeDropdown}
        </div>
      </div>
    </div>
  ) : null;

  const filterToolbar = (
    <div className="flex flex-wrap items-center gap-2.5">
      <PlatformSearchField
        value={query}
        onChange={(value) => {
          setQuery(value);
          setPage(1);
        }}
        placeholder="Search description, reference or client"
        aria-label="Search rows"
        className="w-full md:w-80 md:shrink-0"
        inputClassName="h-11 rounded-full border-transparent bg-[var(--color-field)] shadow-none"
      />
      <div className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filter rows">
        {filters.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={filter === option.id}
            onClick={() => {
              setFilter(option.id);
              setPage(1);
            }}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors",
              filter === option.id
                ? "border-transparent bg-[var(--color-forest)] text-white"
                : "border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)] hover:bg-[var(--color-field)]",
            )}
          >
            {option.label}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                filter === option.id ? "bg-white/20 text-white" : "bg-[var(--color-field)] text-[var(--color-ink-2)]",
              )}
            >
              {option.count}
            </span>
          </button>
        ))}
      </div>
      {day ? (
        <button
          type="button"
          onClick={() => setDay(null)}
          className="min-h-11 rounded-full bg-[var(--color-lavender-soft)] px-4 text-sm font-semibold text-[#2F2377] dark:text-[#CFC6FF]"
        >
          {new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} ×
        </button>
      ) : null}
    </div>
  );

  return (
    <div className="erp-english-only-pane erp-main-safe-bottom -mt-3 min-w-0 space-y-4 pb-20" dir="ltr" lang="en">
      <StatementSummary
        statementId={detail.statement.id}
        fileName={detail.statement.fileName}
        error={detail.statement.error}
        applied={status === "applied"}
        rowCount={transactions.length}
        periodFrom={detail.statement.periodFrom}
        periodTo={detail.statement.periodTo}
        equation={equation}
        reconciliation={reconciliation}
        canDelete={canDelete}
        flaggedCount={counts.flagged}
        onShowFlagged={() => {
          setFilter("flagged");
          setDay(null);
          setQuery("");
          setPage(1);
        }}
        onOpenFocus={() => setFocusOpen(true)}
      />

      <MatchingOverview
        progress={progress}
        days={days}
        selectedDay={day}
        onPickDay={(value) => {
          setDay(value);
          setPage(1);
        }}
        onAcceptSuggestions={() => acceptSuggestions(transactions)}
        accepting={accepting}
        canAccept={canAccept}
      />

      <section aria-label="Transactions" className="space-y-3.5 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-3 sm:p-5">
        {filterToolbar}

        <style>{ROW_SLIDE_CSS}</style>

        <div className="hidden space-y-3.5 md:block">
          <ReviewGrid
            groups={pageGroups}
            activeId={activeRow?.id ?? null}
            selectedIds={selectedIds}
            pageAllSelected={pageAllSelected}
            reduceMotion={reduceMotion}
            dragSelect={dragSelect}
            onActivate={setActiveId}
            onToggleRow={toggleRow}
            onTogglePage={togglePage}
            renderBalance={renderBalance}
            renderClient={(row) => (
              <div className="min-w-0">
                {renderClient(row, "cell")}
                {laneChip(row)}
              </div>
            )}
          />
          {combinedBar}
        </div>

        <div className="md:hidden">
          <MobileCards groups={pageGroups} canAccept={canAccept} busy={saving || accepting} onAccept={acceptSuggestion} onOpenSheet={setSheetId} />
        </div>

        <div className="md:hidden">{pageFooter}</div>
      </section>

      <MobileMatchSheet
        row={sheetRow}
        onOpenChange={(open) => !open && setSheetId(null)}
        canAccept={canAccept}
        canNote={canPrepare}
        busy={saving || accepting}
        onAccept={acceptSuggestion}
        onSaveNote={(row, note) => save(row.id, { notes: note })}
        clientControl={sheetRow ? renderClient(sheetRow, "field") : null}
      />

      <Dialog open={focusOpen} onOpenChange={setFocusOpen}>
        <DialogContent
          showCloseButton
          className="flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 duration-300 will-change-transform sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-[var(--color-border-subtle)] px-4 py-3 pr-14 md:px-8">
            <DialogTitle className="min-w-0 truncate text-base font-semibold text-[var(--color-ink)]">{detail.statement.fileName}</DialogTitle>
            <span className="shrink-0 text-xs text-muted-foreground">{transactions.length.toLocaleString("en-PK")} rows</span>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pb-4 pt-3 md:px-8">
            <div className="shrink-0">{filterToolbar}</div>
            <div className="min-h-0 flex-1">
              <ReviewGrid
                fill
                groups={pageGroups}
                activeId={activeRow?.id ?? null}
                selectedIds={selectedIds}
                pageAllSelected={pageAllSelected}
                reduceMotion={reduceMotion}
                dragSelect={dragSelect}
                onActivate={setActiveId}
                onToggleRow={toggleRow}
                onTogglePage={togglePage}
                renderBalance={renderBalance}
                renderClient={(row) => (
                  <div className="min-w-0">
                    {renderClient(row, "cell")}
                    {laneChip(row)}
                  </div>
                )}
              />
            </div>
            {combinedBar}
            {actionPill}
          </div>
        </DialogContent>
      </Dialog>

      {focusOpen ? null : actionPill}

      {status === "applied" || selectedIds.size > 0 ? null : (
        <ApprovalPill
          count={transactions.length}
          creditCount={transactions.filter((t) => Number(t.credit) > 0).length}
          debitCount={counts.debit}
          needsClient={counts.needs}
          phase={applying ? "applying" : "idle"}
          disabled={!canApply || saving || pendingCredits.length === 0}
          onApprove={approve}
          boardHref="/collections/board"
        />
      )}
    </div>
  );
}

function Pager({ current, count, onChange, className }: { current: number; count: number; onChange: (page: number) => void; className?: string }) {
  const item = "inline-flex size-9 items-center justify-center rounded-full text-sm font-medium tabular-nums transition-colors disabled:opacity-40";
  // A long statement can run to dozens of pages: show the first, the last and a few around the current one.
  const pages = Array.from({ length: count }, (_, i) => i + 1).filter((n) => n === 1 || n === count || Math.abs(n - current) <= 2);
  return (
    <nav aria-label="Pages" className={cn("inline-flex items-center gap-1", className)}>
      {pages.map((n, index) => (
        <span key={n} className="inline-flex items-center gap-1">
          {index > 0 && n - pages[index - 1] > 1 ? <span aria-hidden className="px-1 text-muted-foreground">…</span> : null}
          <button
            type="button"
            aria-current={n === current ? "page" : undefined}
            onClick={() => onChange(n)}
            className={cn(item, n === current ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]" : "text-muted-foreground hover:bg-[var(--color-field)] hover:text-[var(--color-ink)]")}
          >
            {n}
          </button>
        </span>
      ))}
    </nav>
  );
}

// Kept for the flag chips the mobile cards and grid share.
export { FLAG_LABEL };
