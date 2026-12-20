"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { Kpi, KpiRow } from "@/components/ui/kpi";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Mail,
  MoreHorizontal,
  Pause,
  Pencil,
  Receipt,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { generateRecurringInvoiceForPlan, setRecurringPlanStatus } from "@/actions/collections-recurring";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { AppLink } from "@/components/loading/app-link";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { useDragSelect } from "@/components/collections/use-drag-select";
import {
  COLLECTIONS_ROW_FOCUS,
  COLLECTIONS_SELECTION_CLEAR_BTN,
  COLLECTIONS_SELECTION_PRIMARY_BTN,
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_BTN,
  COLLECTIONS_TOOLBAR_CONTROL,
  COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN,
  COLLECTIONS_TOOLBAR_DIVIDER,
  COLLECTIONS_TOOLBAR_ICON_BTN,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsSelectionBar,
  CollectionsSelectionSummary,
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  SelectPop,
  collectionsDisplayDate,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { RECEIVABLE_WORKSPACE_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import {
  canSendRunInvoice,
  GeneratedChip,
  GenerateInvoiceButton,
  InvoiceActionCluster,
  WhatsAppGlyph,
  runFromResult,
  type PinnedGeneration,
  type RecurringRunLike,
  type SendChannel,
} from "@/components/collections/recurring/recurring-invoice-actions";
import {
  RecurringGenerateConfirmDialog,
  type GenerateConfirmTarget,
} from "@/components/collections/recurring/recurring-generate-confirm-dialog";
import { RecurringInvoiceViewer, type RecurringViewTarget } from "@/components/collections/recurring/recurring-invoice-viewer";
import { RecurringSendDialog, type RecurringSendTarget } from "@/components/collections/recurring/recurring-send-dialog";
import {
  RecurringSendAllDialog,
  recurringSendChannelsOnFile,
  type RecurringSendAllItem,
} from "@/components/collections/recurring/recurring-send-all-dialog";
import { RecurringWhatsAppTemplateDialog } from "@/components/collections/recurring/recurring-whatsapp-template-dialog";
import { RecurringBulkRunDialog } from "@/components/collections/recurring/recurring-bulk-run-dialog";
import { RecurringPlanDialog } from "@/components/collections/recurring/recurring-plan-dialog";
import { takeRecurringPlanDraft, type RecurringPlanDraft } from "@/lib/collections/recurring/plan-draft";
import { effectiveInvoiceBreakdown } from "@/lib/collections/recurring/schedule";
import { RecurringPlanHistoryDrawer } from "@/components/collections/recurring/recurring-plan-history-drawer";
import { RecurringDeliveryHistoryPanel } from "@/components/collections/recurring/recurring-delivery-history-panel";
import { RecurringInvoicesPanel } from "@/components/collections/recurring/recurring-invoices-panel";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SlidingTabsList, SlidingTabsTrigger, Tabs } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { recurringRunInvoiceLinks } from "@/lib/collections/recurring/invoice-links";
import type { RecurringBillingChannel, RecurringPlanRow, RecurringWorkspaceData } from "@/lib/collections/recurring/types";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RecurringPlanStatus } from "@/types/database";

function formatShortDate(iso: string | null) {
  return iso ? collectionsDisplayDate(iso) : "—";
}

function StatusBadge({ status }: { status: RecurringPlanStatus }) {
  if (status === "active") return <CollectionsStatusPill label="Active" tone="success" />;
  if (status === "paused") return <CollectionsStatusPill label="Paused" tone="warning" />;
  return <CollectionsStatusPill label="Cancelled" tone="muted" />;
}

function ModePill({ mode }: { mode: RecurringPlanRow["invoiceMode"] }) {
  return mode === "sale_invoice" ? (
    <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--color-violet-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-solid)]">
      FBR Sale Invoice
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
      Collections
    </span>
  );
}

function BehaviorChips({ row }: { row: RecurringPlanRow }) {
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      <span className="whitespace-nowrap rounded-md bg-[var(--color-field)] px-2 py-0.5 text-[10px] font-medium">
        {row.invoiceMode === "collection_receivable" || row.postingBehavior === "post" ? "Post" : "Draft"}
      </span>
      {row.submitToFbr ? (
        <span className="whitespace-nowrap rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
          FBR
        </span>
      ) : null}
      {row.sendEmailOnPost ? (
        <span className="whitespace-nowrap rounded-md bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300">
          Email
        </span>
      ) : null}
      {row.sendWhatsAppOnPost ? (
        <span className="whitespace-nowrap rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
          WA
        </span>
      ) : null}
    </div>
  );
}

function daysLabel(days: number | null) {
  if (days === null) return "";
  if (days <= 0) return "today";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

function PlanAmountCell({
  row,
  run,
  compact = false,
}: {
  row: RecurringPlanRow;
  run?: RecurringRunLike | null;
  compact?: boolean;
}) {
  const { monthly, previous, total } = effectiveInvoiceBreakdown(row, run);
  return (
    <div className="shrink-0 text-right tabular-nums">
      <p className={cn("font-medium", compact ? "text-sm" : "text-sm leading-5")}>{pkr(total)}</p>
      {previous > 0 ? (
        <p className="mt-0.5 text-[11px] font-normal text-muted-foreground">
          {pkr(monthly)} + {pkr(previous)} prev
        </p>
      ) : null}
    </div>
  );
}

export function RecurringInvoicingWorkspace({
  initialData,
  initialTab,
  initialChannel = "all",
  canBulkImport = false,
  openFromReceivable = false,
}: {
  initialData: RecurringWorkspaceData;
  initialTab?: "due" | "upcoming" | "plans" | "deliveries" | "invoices";
  /** From the WhatsApp / Email Billing links: only plans and invoices that send on this channel. */
  initialChannel?: RecurringBillingChannel | "all";
  canBulkImport?: boolean;
  /** Arrived from "Bill every month?" on the receivable form: open the new-plan dialog with its draft. */
  openFromReceivable?: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const [channel, setChannel] = useState<RecurringBillingChannel | "all">(initialChannel);
  const [tab, setTab] = useState<"due" | "upcoming" | "plans" | "deliveries" | "invoices">(
    initialTab ??
      (initialChannel !== "all" ? "plans" : undefined) ??
      (initialData.dueQueue.length > 0 ? "due" : initialData.upcoming.length > 0 ? "upcoming" : "plans"),
  );

  function selectTab(nextTab: "due" | "upcoming" | "plans" | "deliveries" | "invoices") {
    if (nextTab === tab) return;
    setTab(nextTab);
  }
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | RecurringPlanStatus>("all");
  const [modeFilter, setModeFilter] = useState<"all" | "sale_invoice" | "collection_receivable">("all");
  const [due14Only, setDue14Only] = useState(false);
  const [attentionOnly, setAttentionOnly] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<RecurringPlanRow | null>(null);
  /** Receivable hand-off: opens a new plan pre-filled with what was typed on the receivable form. */
  const [planDraft, setPlanDraft] = useState<RecurringPlanDraft | null>(null);

  // Runs once per arrival. The draft is read and cleared from sessionStorage, so a reload does not reopen it.
  useEffect(() => {
    if (!openFromReceivable) return;
    const draft = takeRecurringPlanDraft();
    if (!draft) return;
    setEditingPlan(null);
    setPlanDraft(draft);
    setPlanDialogOpen(true);
  }, [openFromReceivable]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [waTemplateOpen, setWaTemplateOpen] = useState(false);
  const [historyPlanId, setHistoryPlanId] = useState<string | null>(null);
  const historyPlan = useMemo(
    () => (historyPlanId ? data.plans.find((p) => p.id === historyPlanId) ?? null : null),
    [data.plans, historyPlanId],
  );
  const [refreshing, startTransition] = useTransition();
  const { summary, capabilities } = data;

  // Rows generated from this screen stay visible (they leave the server lists once billed) so their invoice can be viewed/sent.
  const [pinned, setPinned] = useState<Record<string, PinnedGeneration>>({});
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [confirmTarget, setConfirmTarget] = useState<GenerateConfirmTarget | null>(null);
  const [sendTarget, setSendTarget] = useState<RecurringSendTarget | null>(null);
  const [sendAllItems, setSendAllItems] = useState<RecurringSendAllItem[] | null>(null);
  const [viewTarget, setViewTarget] = useState<RecurringViewTarget | null>(null);

  const pinnedDue = useMemo(() => Object.values(pinned).filter((p) => !p.early), [pinned]);
  const pinnedUpcoming = useMemo(() => Object.values(pinned).filter((p) => p.early), [pinned]);
  // Rows with a generated-but-unsent invoice come from the server; pinned rows cover plans with nothing left to send.
  const generatedIds = useMemo(() => {
    const ids = new Set(Object.keys(pinned));
    for (const row of [...data.dueQueue, ...data.upcoming]) if (row.pendingRun) ids.add(row.id);
    return ids;
  }, [pinned, data.dueQueue, data.upcoming]);
  /** The generated invoice a row is showing, if any. */
  function generatedRunFor(row: RecurringPlanRow): RecurringRunLike | null {
    return row.pendingRun ?? pinned[row.id]?.run ?? null;
  }
  const activePlanIds = useMemo(
    () => new Set(data.plans.filter((p) => p.status === "active").map((p) => p.id)),
    [data.plans],
  );
  const dueRows = useMemo(() => {
    const serverIds = new Set(data.dueQueue.map((row) => row.id));
    return [
      ...pinnedDue
        .filter((p) => !serverIds.has(p.row.id) && activePlanIds.has(p.row.id))
        .map((p) => p.row),
      ...data.dueQueue,
    ];
  }, [pinnedDue, data.dueQueue, activePlanIds]);
  const upcomingRows = useMemo(() => {
    const serverIds = new Set(data.upcoming.map((row) => row.id));
    return [
      ...pinnedUpcoming
        .filter((p) => !serverIds.has(p.row.id) && activePlanIds.has(p.row.id))
        .map((p) => p.row),
      ...data.upcoming,
    ];
  }, [pinnedUpcoming, data.upcoming, activePlanIds]);

  // Drop pins when a plan is no longer active or once its invoice is no longer awaiting delivery.
  useEffect(() => {
    setPinned((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      const next = { ...prev };
      let changed = false;
      for (const id of keys) {
        const plan = data.plans.find((r) => r.id === id);
        if (!plan || plan.status !== "active") {
          delete next[id];
          changed = true;
          continue;
        }
        const usesChannels = plan.sendEmailOnPost || plan.sendWhatsAppOnPost;
        const stillPending = [...data.dueQueue, ...data.upcoming].some((r) => r.id === id && r.pendingRun);
        if (usesChannels && !stillPending && plan.lastGeneratedRun?.id === next[id].run.id) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [data]);

  const filteredDueRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dueRows.filter((row) => {
      if (modeFilter !== "all" && row.invoiceMode !== modeFilter) return false;
      if (channel === "email" && !row.sendEmailOnPost) return false;
      if (channel === "whatsapp" && !row.sendWhatsAppOnPost) return false;
      if (needle && !`${row.partyName} ${row.serviceSummary} ${row.description}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [dueRows, query, modeFilter, channel]);

  const allEligibleDueCount = useMemo(
    () => data.dueQueue.filter((row) => !row.hasHealthIssues && !generatedIds.has(row.id)).length,
    [data.dueQueue, generatedIds],
  );
  const eligibleDuePlans = useMemo(
    () => filteredDueRows.filter((row) => !row.hasHealthIssues && !generatedIds.has(row.id)),
    [filteredDueRows, generatedIds],
  );
  // Generated invoices stay selectable (not for generating again) so they can be sent. Needs a valid contact on file.
  const sendableDueRows = useMemo(
    () =>
      filteredDueRows.filter((row) => {
        const run = row.pendingRun ?? pinned[row.id]?.run ?? null;
        if (!run) return false;
        const onFile = recurringSendChannelsOnFile(row);
        return canSendRunInvoice(row, run) && (onFile.email || onFile.whatsapp);
      }),
    [filteredDueRows, pinned],
  );
  // Rows that can be selected: due plans to generate, plus generated invoices to send.
  const selectableRows = useMemo(() => {
    if (!data.capabilities.canGenerate) return [];
    const ids = new Set([...eligibleDuePlans, ...sendableDueRows].map((row) => row.id));
    return filteredDueRows.filter((row) => ids.has(row.id));
  }, [data.capabilities.canGenerate, filteredDueRows, eligibleDuePlans, sendableDueRows]);
  const selectableIds = useMemo(() => new Set(selectableRows.map((row) => row.id)), [selectableRows]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (selectableIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [selectableIds]);

  const { dragging, bindCheckboxCell, consumeClick } = useDragSelect({
    orderedIds: selectableRows.map((row) => row.id),
    isSelected: (id) => selectedIds.has(id),
    canSelect: (id) => selectableIds.has(id),
    enabled: tab === "due" && selectableRows.length > 0,
    onApply: (updates) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const [id, value] of updates) {
          if (value && selectableIds.has(id)) next.add(id);
          else next.delete(id);
        }
        return next;
      });
    },
  });
  const selectedDuePlans = useMemo(
    () => eligibleDuePlans.filter((row) => selectedIds.has(row.id)),
    [eligibleDuePlans, selectedIds],
  );
  const selectedSendRows = useMemo(
    () => sendableDueRows.filter((row) => selectedIds.has(row.id)),
    [sendableDueRows, selectedIds],
  );
  const selectedCount = selectedDuePlans.length + selectedSendRows.length;
  const selectedTotal = useMemo(
    () =>
      [...selectedDuePlans, ...selectedSendRows].reduce(
        (sum, row) => sum + effectiveInvoiceBreakdown(row, row.pendingRun ?? pinned[row.id]?.run ?? null).total,
        0,
      ),
    [selectedDuePlans, selectedSendRows, pinned],
  );
  // "All" means every selectable row (due plans to generate and generated invoices to send).
  const allEligibleSelected =
    selectableRows.length > 0 && selectableRows.every((row) => selectedIds.has(row.id));

  const filteredUpcomingRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return upcomingRows.filter((row) => {
      if (modeFilter !== "all" && row.invoiceMode !== modeFilter) return false;
      if (channel === "email" && !row.sendEmailOnPost) return false;
      if (channel === "whatsapp" && !row.sendWhatsAppOnPost) return false;
      if (needle && !`${row.partyName} ${row.serviceSummary} ${row.description}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [upcomingRows, query, modeFilter, channel]);

  const filteredPlans = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return data.plans.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (modeFilter !== "all" && row.invoiceMode !== modeFilter) return false;
      if (channel === "email" && !row.sendEmailOnPost) return false;
      if (channel === "whatsapp" && !row.sendWhatsAppOnPost) return false;
      if (due14Only && !(row.dueWithin30Days && row.daysUntilNext !== null && row.daysUntilNext <= 14)) return false;
      if (
        attentionOnly &&
        !(
          row.hasHealthIssues ||
          row.hasPendingFbrRun ||
          row.lastGeneratedRun?.fbrOutcome === "pending_submission" ||
          row.lastGeneratedRun?.fbrOutcome === "failed"
        )
      ) {
        return false;
      }
      if (
        needle &&
        !`${row.partyName} ${row.serviceSummary} ${row.description}`.toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });
  }, [data.plans, query, statusFilter, modeFilter, channel, due14Only, attentionOnly]);

  /** Stat cards open the tab that holds their rows, with the matching filter. */
  function openFromCard(target: "due" | "upcoming" | "active" | "attention") {
    setQuery("");
    setModeFilter("all");
    setDue14Only(false);
    setAttentionOnly(target === "attention");
    setStatusFilter(target === "active" ? "active" : "all");
    selectTab(target === "due" ? "due" : target === "upcoming" ? "upcoming" : "plans");
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllEligible() {
    if (allEligibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableRows.map((r) => r.id)));
    }
  }

  function openSendAll(rows: RecurringPlanRow[]) {
    const items = rows.flatMap((row) => {
      const run = generatedRunFor(row);
      return run ? [{ row, run }] : [];
    });
    if (items.length > 0) setSendAllItems(items);
  }

  function refreshData() {
    startTransition(() => {
      router.refresh();
    });
  }

  async function handleStatusChange(plan: RecurringPlanRow, nextStatus: RecurringPlanStatus) {
    try {
      const res = await setRecurringPlanStatus(plan.id, nextStatus);
      if (res.ok) {
        if (nextStatus !== "active") {
          setPinned((prev) => {
            if (!(plan.id in prev)) return prev;
            const next = { ...prev };
            delete next[plan.id];
            return next;
          });
          setSelectedIds((prev) => {
            if (!prev.has(plan.id)) return prev;
            const next = new Set(prev);
            next.delete(plan.id);
            return next;
          });
        }
        toast.success(res.message);
        refreshData();
      } else {
        toast.error(res.message);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update plan status.");
    }
  }

  function requestGenerate(row: RecurringPlanRow, early: boolean) {
    const billingDate = early ? row.nextBillingDate : row.dueDate;
    const billingMonth = early
      ? (row.nextBillingDate ?? "").slice(0, 7)
      : (row.dueMonth ?? data.currentMonth);
    if (!billingMonth) {
      toast.error("This plan has no upcoming billing date.");
      return;
    }
    setConfirmTarget({ row, early, billingMonth, billingDate });
  }

  async function confirmGenerate(templateId: string) {
    const target = confirmTarget;
    if (!target) return;
    const { row, early, billingMonth } = target;
    setBusyIds((prev) => new Set(prev).add(row.id));
    try {
      const res = await generateRecurringInvoiceForPlan({ planId: row.id, billingMonth, early, templateId });
      if (res.status === "generated" || res.status === "duplicate") {
        const run = runFromResult(res);
        if (run) setPinned((prev) => ({ ...prev, [row.id]: { row, run, early } }));
        if (res.status === "duplicate") toast.info(res.message);
        else toast.success(res.message);
        refreshData();
      } else {
        toast.error(res.message);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not generate the invoice.");
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      setConfirmTarget(null);
    }
  }

  function openSend(row: RecurringPlanRow, run: RecurringRunLike, channel: SendChannel) {
    setSendTarget({ run, channel, partyName: row.partyName, email: row.customerEmail, emails: row.customerEmails, phone: row.customerPhone });
  }

  /** Which generate mode a plan supports right now: due, early (next 7 days), or none. */
  function generateModeFor(row: RecurringPlanRow): "due" | "early" | null {
    if (row.status !== "active") return null;
    if (row.isDueNow) return "due";
    if (row.dueWithin7Days) return "early";
    return null;
  }

  /** Generate button, or the generated chip + View/Download/Email/WhatsApp once billed. */
  function renderInvoiceActions(row: RecurringPlanRow, early: boolean) {
    const run: RecurringRunLike | null = row.pendingRun ?? pinned[row.id]?.run ?? null;
    if (run) {
      return (
        <div className="flex flex-col items-end gap-1.5">
          <GeneratedChip documentNo={run.documentNo} />
          <InvoiceActionCluster
            run={run}
            plan={row}
            canSend={capabilities.canGenerate}
            pending={row.pendingRun ? row.pendingChannels : undefined}
            onSend={(channel) => openSend(row, run, channel)}
            onView={() => setViewTarget({ run, partyName: row.partyName })}
          />
        </div>
      );
    }
    if (!capabilities.canGenerate) return null;
    return (
      <GenerateInvoiceButton
        early={early}
        busy={busyIds.has(row.id)}
        disabled={row.hasHealthIssues}
        reason={row.hasHealthIssues ? row.healthIssues[0] : undefined}
        onClick={() => requestGenerate(row, early)}
      />
    );
  }

  /** Row kebab. `due`/`upcoming` keep the short menu; `plans` adds status changes and the latest invoice. */
  function renderPlanMenu(row: RecurringPlanRow, kind: "due" | "upcoming" | "plans") {
    const latestRun: RecurringRunLike | null = row.pendingRun ?? pinned[row.id]?.run ?? row.lastGeneratedRun ?? null;
    const latestLinks = kind === "plans" ? recurringRunInvoiceLinks(latestRun) : null;
    const mode = generateModeFor(row);
    const canGen = capabilities.canGenerate && !row.hasHealthIssues && !generatedIds.has(row.id);
    const sendOk = capabilities.canGenerate && canSendRunInvoice(row);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" variant="ghost" size="icon" className="h-9 w-9 rounded-xl" />}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {kind === "plans" && capabilities.canGenerate ? (
            <DropdownMenuItem
              disabled={!mode || !canGen || busyIds.has(row.id)}
              onClick={() => requestGenerate(row, mode === "early")}
            >
              <Send className="me-2 size-3.5" />
              {mode === "early" ? "Generate invoice early" : "Generate invoice"}
              {!mode && row.status === "active" ? (
                <span className="ms-2 text-[10px] text-muted-foreground">7 days before billing</span>
              ) : null}
            </DropdownMenuItem>
          ) : null}
          {latestLinks && latestRun ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setViewTarget({ run: latestRun, partyName: row.partyName })}>
                <Eye className="me-2 size-3.5" /> View latest invoice
              </DropdownMenuItem>
              <DropdownMenuItem render={<a href={latestLinks.downloadHref} download />}>
                <Download className="me-2 size-3.5" /> Download PDF
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!sendOk} onClick={() => openSend(row, latestRun, "email")}>
                <Mail className="me-2 size-3.5" /> Send by email
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!sendOk} onClick={() => openSend(row, latestRun, "whatsapp")}>
                <WhatsAppGlyph className="me-2 size-3.5" /> Send on WhatsApp
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : kind === "plans" && capabilities.canGenerate ? (
            <DropdownMenuSeparator />
          ) : null}
          <DropdownMenuItem onClick={() => setHistoryPlanId(row.id)}>
            <History className="me-2 size-3.5" /> History &amp; Audit
          </DropdownMenuItem>
          {capabilities.canManage ? (
            <>
              <DropdownMenuItem onClick={() => openEditPlan(row)}>
                <Pencil className="me-2 size-3.5" /> Edit plan
              </DropdownMenuItem>
              {kind === "plans" ? <DropdownMenuSeparator /> : null}
              {row.status === "active" ? (
                <DropdownMenuItem onClick={() => handleStatusChange(row, "paused")}>
                  <Pause className="me-2 size-3.5" /> {kind === "plans" ? "Pause" : "Pause plan"}
                </DropdownMenuItem>
              ) : null}
              {row.status === "paused" ? (
                <DropdownMenuItem onClick={() => handleStatusChange(row, "active")}>
                  <Play className="me-2 size-3.5" /> {kind === "plans" ? "Resume" : "Resume plan"}
                </DropdownMenuItem>
              ) : null}
              {kind === "plans" && row.status !== "cancelled" ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => handleStatusChange(row, "cancelled")}
                >
                  <XCircle className="me-2 size-3.5" /> Cancel plan
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function openNewPlan() {
    setEditingPlan(null);
    setPlanDraft(null);
    setPlanDialogOpen(true);
  }

  function openEditPlan(plan: RecurringPlanRow) {
    setEditingPlan(plan);
    setPlanDialogOpen(true);
  }


  return (
    <div className="erp-english-only-pane erp-main-safe-bottom min-w-0 space-y-4" dir="ltr" lang="en">
      <RecurringWhatsAppTemplateDialog open={waTemplateOpen} onClose={() => setWaTemplateOpen(false)} />
      <AppHeaderSlot>
        <div className="hidden items-center gap-2 md:flex" dir="ltr" lang="en">
          <Button
            variant="outline"
            className="min-h-10 gap-2 rounded-full px-4 text-xs font-semibold"
            onClick={() => setWaTemplateOpen(true)}
          >
            <WhatsAppGlyph className="size-4" />
            WhatsApp template
          </Button>
          {canBulkImport && data.schemaReady ? (
            <Button
              variant="outline"
              nativeButton={false}
              className="min-h-10 gap-2 rounded-full px-4 text-xs font-semibold"
              render={<AppLink href="/collections/import?tab=recurring" />}
            >
              <FileSpreadsheet className="size-4 text-[var(--color-forest)]" aria-hidden />
              Import
            </Button>
          ) : null}
        </div>
      </AppHeaderSlot>
      {!data.schemaReady ? (
        <div role="alert" className="rounded-[var(--radius-card)] border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          <p className="font-semibold text-amber-800 dark:text-amber-200">
            Database migration required for Recurring Invoicing
          </p>
          <p className="mt-1 text-muted-foreground">
            Apply <code className="rounded bg-card px-1.5 py-0.5">supabase/migrations/20261126180000_recurring_invoicing.sql</code> to enable creating and generating recurring plans.
          </p>
        </div>
      ) : null}

      {/* Top In-App UI Alert */}
      {(summary.dueCount > 0 || summary.pendingFbrCount > 0) ? (
        <section
          aria-label="Recurring billing alert"
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-3 md:px-5",
            summary.flaggedDueCount > 0 || summary.pendingFbrCount > 0
              ? "border-amber-500/40 bg-amber-500/10"
              : "border-[var(--color-forest)]/25 bg-[var(--color-lime)]/35",
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="relative flex size-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-forest)] opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-[var(--color-forest)]" />
            </span>
            <p className="text-sm font-semibold text-foreground">
              {summary.dueCount > 0
                ? `${summary.dueCount} due · ${data.currentMonthLabel}`
                : `${summary.pendingFbrCount} FBR pending`}
            </p>
            {summary.dueCount > 0 ? (
              <span className="rounded-full bg-card/80 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-foreground">
                {pkr(summary.dueAmount)}
              </span>
            ) : null}
            {summary.flaggedDueCount > 0 ? (
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                {summary.flaggedDueCount} flagged
              </span>
            ) : null}
            {summary.pendingFbrCount > 0 && summary.dueCount > 0 ? (
              <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                {summary.pendingFbrCount} FBR pending
              </span>
            ) : null}
          </div>

          {summary.dueCount > 0 && capabilities.canGenerate && allEligibleDueCount > 0 ? (
            <Button
              type="button"
              onClick={() => {
                if (tab !== "due") {
                  setQuery("");
                  setModeFilter("all");
                  setChannel("all");
                }
                selectTab("due");
                if (selectedDuePlans.length === 0) {
                  const pool = tab === "due" ? eligibleDuePlans : data.dueQueue.filter((r) => !r.hasHealthIssues && !generatedIds.has(r.id));
                  // Keep any generated invoices already selected for sending.
                  const poolIds = pool.map((r) => r.id);
                  setSelectedIds((prev) => new Set([...prev, ...poolIds]));
                }
                setBulkOpen(true);
              }}
              className="min-h-9 shrink-0 rounded-xl bg-[var(--color-forest)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-forest)]/90"
            >
              <Send className="me-1.5 size-3.5" />
              Bulk Generate ({selectedDuePlans.length || (tab === "due" ? eligibleDuePlans.length : allEligibleDueCount)})
            </Button>
          ) : null}
        </section>
      ) : null}

      {/* 4 KPI cards */}
      <KpiRow>
        <Kpi
          tone="hero"
          litWhen={summary.dueCount}
          label="Due this month"
          prefix="Rs"
          value={summary.dueAmount.toLocaleString("en-PK", { maximumFractionDigits: 0 })}
          caption={`${summary.dueCount} due · ${data.currentMonthLabel}`}
          onClick={() => openFromCard("due")}
        />
        <Kpi
          tone="info"
          label="Upcoming"
          value={String(summary.upcoming7Count)}
          caption={`Next 7 days${summary.upcoming7Count > 0 ? ` · Rs ${summary.upcoming7Amount.toLocaleString("en-PK", { maximumFractionDigits: 0 })}` : ""}`}
          onClick={() => openFromCard("upcoming")}
        />
        <Kpi
          label="Active MRR"
          prefix="Rs"
          value={summary.monthlyRecurringTotal.toLocaleString("en-PK", { maximumFractionDigits: 0 })}
          caption={`${summary.activeCount} active · ${summary.pausedCount} paused`}
          onClick={() => openFromCard("active")}
        />
        <Kpi
          tone="risk"
          litWhen={summary.pendingFbrCount + (summary.flaggedTotalCount ?? summary.flaggedDueCount)}
          label="Attention"
          value={String(summary.pendingFbrCount + (summary.flaggedTotalCount ?? summary.flaggedDueCount))}
          caption={`${summary.pendingFbrCount} FBR · ${summary.flaggedTotalCount ?? summary.flaggedDueCount} flagged`}
          onClick={() => openFromCard("attention")}
        />
      </KpiRow>

      {/* Tabs + Primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onValueChange={(value) => selectTab(value as typeof tab)} className="max-md:w-full">
          <SlidingTabsList
            value={tab}
            aria-label="Recurring invoicing sections"
            indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
            className="h-auto! gap-1 rounded-2xl bg-card p-1 max-md:grid max-md:w-full max-md:grid-cols-5 md:inline-flex md:w-fit"
          >
            <SlidingTabsTrigger
              value="due"
              className="h-11! min-h-11 min-w-0 gap-2 rounded-xl px-5 text-sm font-medium data-active:text-[var(--color-ink-solid)]! max-md:gap-1 max-md:px-1.5 max-md:text-[11px] md:flex-none md:shrink-0"
            >
              <CalendarClock className="size-4 shrink-0 max-md:hidden" aria-hidden />
              <span className="truncate">Due Queue</span>
              <span className="rounded-full bg-card/80 px-1.5 py-0.5 text-[11px] tabular-nums">
                {dueRows.length}
              </span>
            </SlidingTabsTrigger>
            <SlidingTabsTrigger
              value="upcoming"
              className="h-11! min-h-11 min-w-0 gap-2 rounded-xl px-5 text-sm font-medium data-active:text-[var(--color-ink-solid)]! max-md:gap-1 max-md:px-1.5 max-md:text-[11px] md:flex-none md:shrink-0"
            >
              <CalendarDays className="size-4 shrink-0 max-md:hidden" aria-hidden />
              <span className="truncate">Upcoming</span>
              <span className="rounded-full bg-card/80 px-1.5 py-0.5 text-[11px] tabular-nums">
                {upcomingRows.length}
              </span>
            </SlidingTabsTrigger>
            <SlidingTabsTrigger
              value="plans"
              className="h-11! min-h-11 min-w-0 gap-2 rounded-xl px-5 text-sm font-medium data-active:text-[var(--color-ink-solid)]! max-md:gap-1 max-md:px-1.5 max-md:text-[11px] md:flex-none md:shrink-0"
            >
              <Repeat className="size-4 shrink-0 max-md:hidden" aria-hidden />
              <span className="max-md:hidden">All Recurring Plans</span>
              <span className="truncate md:hidden">All Plans</span>
              <span className="rounded-full bg-card/80 px-1.5 py-0.5 text-[11px] tabular-nums">
                {data.plans.length}
              </span>
            </SlidingTabsTrigger>
            <SlidingTabsTrigger
              value="deliveries"
              className="h-11! min-h-11 min-w-0 gap-2 rounded-xl px-5 text-sm font-medium data-active:text-[var(--color-ink-solid)]! max-md:gap-1 max-md:px-1.5 max-md:text-[11px] md:flex-none md:shrink-0"
            >
              <Send className="size-4 shrink-0 max-md:hidden" aria-hidden />
              <span className="max-md:hidden">Delivery history</span>
              <span className="truncate md:hidden">Delivery</span>
            </SlidingTabsTrigger>
            <SlidingTabsTrigger
              value="invoices"
              className="h-11! min-h-11 min-w-0 gap-2 rounded-xl px-5 text-sm font-medium data-active:text-[var(--color-ink-solid)]! max-md:gap-1 max-md:px-1.5 max-md:text-[11px] md:flex-none md:shrink-0"
            >
              <Receipt className="size-4 shrink-0 max-md:hidden" aria-hidden />
              <span className="truncate">Invoices</span>
            </SlidingTabsTrigger>
          </SlidingTabsList>
        </Tabs>

        {capabilities.canManage ? (
          <div className="flex items-center gap-2 max-md:w-full">
            {canBulkImport && data.schemaReady ? (
              <Button
                variant="outline"
                nativeButton={false}
                className="min-h-11 flex-1 gap-2 rounded-xl px-4 text-xs font-semibold md:hidden"
                render={<AppLink href="/collections/import?tab=recurring" />}
              >
                <FileSpreadsheet className="size-4 text-[var(--color-forest)]" aria-hidden />
                Import
              </Button>
            ) : null}
            <Button
              type="button"
              onClick={openNewPlan}
              disabled={!data.schemaReady}
              className="h-11! min-h-11 rounded-xl bg-[var(--color-forest)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-forest)]/90 max-md:flex-1"
            >
              New recurring plan <Plus className="ms-1.5 size-4" />
            </Button>
          </div>
        ) : null}
      </div>

      {/* DUE QUEUE TAB */}
      {tab === "due" ? (
        <section className="min-w-0">
          <CollectionsTableStickyBar>
            <div className="flex flex-wrap items-center gap-2">
              <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
                <PlatformSearchField
                  value={query}
                  onChange={setQuery}
                  placeholder="Search customer…"
                  aria-label="Search due recurring plans"
                  inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
                />
              </div>
              <ErpDropdown
                value={modeFilter}
                onChange={(v) => setModeFilter(v as typeof modeFilter)}
                options={[
                  { value: "all", label: "Type · All", shortLabel: "Type" },
                  { value: "sale_invoice", label: "FBR Sale Invoice" },
                  { value: "collection_receivable", label: "Collections" },
                ]}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
                matchTriggerWidth
                compact
              />
              <ErpDropdown
                value={channel}
                onChange={(v) => setChannel(v as typeof channel)}
                options={[
                  { value: "all", label: "Sends · Any", shortLabel: "Sends" },
                  { value: "email", label: "Email" },
                ]}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
                matchTriggerWidth
                compact
              />
              <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
              {WHATSAPP_CHANNEL_ENABLED && (
              <Button
                variant="outline"
                aria-label="WhatsApp template for recurring invoices"
                title="WhatsApp template for recurring invoices"
                onClick={() => setWaTemplateOpen(true)}
                className={cn(COLLECTIONS_TOOLBAR_ICON_BTN, "md:hidden")}
              >
                <WhatsAppGlyph className="size-4" />
              </Button>
              )}
              <Button
                variant="outline"
                aria-label="Refresh recurring plans"
                title="Refresh recurring plans"
                disabled={refreshing}
                onClick={refreshData}
                className={COLLECTIONS_TOOLBAR_ICON_BTN}
              >
                <RefreshCw className={cn("size-4", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
              </Button>
            </div>

            {selectableRows.length > 0 && selectedCount > 0 ? (
              <CollectionsSelectionBar className="flex flex-wrap items-center justify-between gap-2.5" aria-label="Selection actions">
                <div className="flex items-center gap-2.5">
                  <Checkbox
                    checked={allEligibleSelected}
                    indeterminate={selectedCount > 0 && !allEligibleSelected}
                    disabled={selectableRows.length === 0}
                    onCheckedChange={toggleAllEligible}
                    aria-label="Select all ready rows"
                  />
                  <CollectionsSelectionSummary count={selectedCount} total={pkr(selectedTotal)} />
                </div>
                <div className="flex items-center gap-2 max-md:w-full">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setSelectedIds(new Set())}
                    className={COLLECTIONS_SELECTION_CLEAR_BTN}
                  >
                    Clear
                  </Button>
                  {selectedSendRows.length > 0 ? (
                    <Button
                      type="button"
                      variant="default"
                      onClick={() => openSendAll(selectedSendRows)}
                      className={cn(COLLECTIONS_SELECTION_PRIMARY_BTN, "flex-1 md:flex-none")}
                    >
                      <Mail className="size-4" aria-hidden />
                      Send ({selectedSendRows.length})
                    </Button>
                  ) : null}
                  {selectedDuePlans.length > 0 ? (
                    <Button
                      type="button"
                      variant="default"
                      onClick={() => setBulkOpen(true)}
                      className={cn(COLLECTIONS_SELECTION_PRIMARY_BTN, "flex-1 md:flex-none")}
                    >
                      <Send className="size-4" aria-hidden />
                      Generate ({selectedDuePlans.length})
                    </Button>
                  ) : null}
                </div>
              </CollectionsSelectionBar>
            ) : null}
          </CollectionsTableStickyBar>

          {filteredDueRows.length === 0 ? (
            <CollectionsTableStateBox className="px-6 py-12 text-center">
              <CheckCircle2 className="mx-auto mb-2.5 size-7 text-[var(--color-forest)]" strokeWidth={1.5} />
              <p className="text-sm font-medium">
                {dueRows.length === 0 ? `All caught up for ${data.currentMonthLabel}` : "No matching due plans"}
              </p>
            </CollectionsTableStateBox>
          ) : (
            <>
              <CollectionsTableBodyShell dragging={dragging} minWidth={850} ariaLabel="Due recurring billing plans">
                <thead className={COLLECTIONS_TABLE_THEAD}>
                  <tr>
                    <th scope="col" className={COLLECTIONS_TABLE_CHECK_HEAD}>
                      <Checkbox
                        checked={allEligibleSelected}
                        indeterminate={selectedCount > 0 && !allEligibleSelected}
                        disabled={selectableRows.length === 0}
                        onCheckedChange={toggleAllEligible}
                        aria-label="Select all due plans"
                      />
                    </th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48")}>Customer</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Service(s)</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Type</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Due date</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Behavior</th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Amount</th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDueRows.map((row) => {
                    const isSelected = selectedIds.has(row.id) && selectableIds.has(row.id);
                    return (
                    <tr
                      key={row.id}
                      data-row-id={row.id}
                      aria-selected={isSelected}
                      className={collectionsTableRowClass(isSelected, row.hasHealthIssues ? "bg-amber-500/10" : undefined)}
                    >
                      <td className={COLLECTIONS_TABLE_CHECK_CELL} {...bindCheckboxCell(row.id)}>
                        <SelectPop selected={isSelected}>
                          <Checkbox
                            checked={isSelected}
                            disabled={!selectableIds.has(row.id)}
                            onCheckedChange={() => {
                              if (consumeClick()) return;
                              toggleOne(row.id);
                            }}
                            aria-label={`Select ${row.partyName}`}
                          />
                        </SelectPop>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64")}>
                        <div className="flex items-center gap-3">
                          <PartyAvatar name={row.partyName} phone={row.customerPhone} />
                          <div className="min-w-0">
                            <p className="font-medium leading-5 text-foreground">{row.partyName}</p>
                            {row.hasHealthIssues ? (
                              <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                <ShieldAlert className="size-3.5 shrink-0" />
                                {row.healthIssues[0]}
                              </p>
                            ) : row.description ? (
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{row.description}</p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-[220px]")}>
                        <p className="line-clamp-2 leading-5">{row.serviceSummary}</p>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <ModePill mode={row.invoiceMode} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <p className="text-sm font-medium tabular-nums">{formatShortDate(row.dueDate)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{row.scheduleLabel}</p>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <BehaviorChips row={row} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <PlanAmountCell row={row} run={generatedRunFor(row)} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                        <div className="flex items-center justify-end gap-2">
                          {renderInvoiceActions(row, false)}
                          {renderPlanMenu(row, "due")}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </CollectionsTableBodyShell>

              <PlatformMobileCardList className="rounded-t-none border-t-0">
                {filteredDueRows.map((row) => {
                  const isSelected = selectedIds.has(row.id) && selectableIds.has(row.id);
                  return (
                  <div
                    key={row.id}
                    className={cn(
                      "space-y-2.5 p-4 text-xs transition-colors",
                      row.hasHealthIssues
                        ? "bg-amber-500/10"
                        : isSelected && "bg-[var(--color-violet-soft)]/25",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Checkbox
                          checked={isSelected}
                          disabled={!selectableIds.has(row.id)}
                          onCheckedChange={() => toggleOne(row.id)}
                        />
                        <PartyAvatar name={row.partyName} phone={row.customerPhone} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{row.partyName}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{row.serviceSummary}</p>
                        </div>
                      </div>
                      <PlanAmountCell row={row} run={generatedRunFor(row)} compact />
                    </div>
                    {row.hasHealthIssues ? (
                      <p className="flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        {row.healthIssues[0]}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ModePill mode={row.invoiceMode} />
                        <span className="text-[11px] text-muted-foreground">Due {formatShortDate(row.dueDate)}</span>
                      </div>
                      <div className="flex gap-1.5">
                        <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => setHistoryPlanId(row.id)}>
                          History
                        </Button>
                        {capabilities.canManage ? (
                          <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => openEditPlan(row)}>
                            Edit
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex justify-end pt-1">{renderInvoiceActions(row, false)}</div>
                  </div>
                  );
                })}
              </PlatformMobileCardList>
            </>
          )}
        </section>
      ) : tab === "deliveries" ? (
        <RecurringDeliveryHistoryPanel />
      ) : tab === "invoices" ? (
        <RecurringInvoicesPanel
          channel={channel}
          onChannel={setChannel}
          canGenerate={capabilities.canGenerate}
          canFiscalizeDirect={capabilities.canFiscalizeDirect}
          onChanged={refreshData}
        />
      ) : tab === "upcoming" ? (
        /* UPCOMING (NEXT 7 DAYS) TAB */
        <section className="min-w-0">
          <CollectionsTableStickyBar>
            <div className="flex flex-wrap items-center gap-2">
              <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
                <PlatformSearchField
                  value={query}
                  onChange={setQuery}
                  placeholder="Search customer…"
                  aria-label="Search upcoming recurring plans"
                  inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
                />
              </div>
              <ErpDropdown
                value={modeFilter}
                onChange={(v) => setModeFilter(v as typeof modeFilter)}
                options={[
                  { value: "all", label: "Type · All", shortLabel: "Type" },
                  { value: "sale_invoice", label: "FBR Sale Invoice" },
                  { value: "collection_receivable", label: "Collections" },
                ]}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
                matchTriggerWidth
                compact
              />
              <ErpDropdown
                value={channel}
                onChange={(v) => setChannel(v as typeof channel)}
                options={[
                  { value: "all", label: "Sends · Any", shortLabel: "Sends" },
                  { value: "email", label: "Email" },
                ]}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
                matchTriggerWidth
                compact
              />
              <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
              {WHATSAPP_CHANNEL_ENABLED && (
              <Button
                variant="outline"
                aria-label="WhatsApp template for recurring invoices"
                title="WhatsApp template for recurring invoices"
                onClick={() => setWaTemplateOpen(true)}
                className={cn(COLLECTIONS_TOOLBAR_ICON_BTN, "md:hidden")}
              >
                <WhatsAppGlyph className="size-4" />
              </Button>
              )}
              <Button
                variant="outline"
                aria-label="Refresh recurring plans"
                title="Refresh recurring plans"
                disabled={refreshing}
                onClick={refreshData}
                className={COLLECTIONS_TOOLBAR_ICON_BTN}
              >
                <RefreshCw className={cn("size-4", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
              </Button>
            </div>
          </CollectionsTableStickyBar>

          {filteredUpcomingRows.length === 0 ? (
            <CollectionsTableStateBox className="px-6 py-12 text-center">
              <CalendarDays className="mx-auto mb-2.5 size-7 text-muted-foreground" strokeWidth={1.5} />
              <p className="text-sm font-medium">
                {upcomingRows.length === 0 ? "Nothing billing in the next 7 days" : "No matching upcoming plans"}
              </p>
            </CollectionsTableStateBox>
          ) : (
            <>
              <CollectionsTableBodyShell minWidth={850} ariaLabel="Recurring plans billing in the next 7 days">
                <thead className={COLLECTIONS_TABLE_THEAD}>
                  <tr>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48 px-4")}>Customer</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Service(s)</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Type</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Billing date</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Behavior</th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Amount</th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUpcomingRows.map((row) => (
                    <tr
                      key={row.id}
                      className={collectionsTableRowClass(false, row.hasHealthIssues ? "bg-amber-500/10" : undefined)}
                    >
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64 px-4")}>
                        <div className="flex items-center gap-3">
                          <PartyAvatar name={row.partyName} phone={row.customerPhone} />
                          <div className="min-w-0">
                            <p className="font-medium leading-5 text-foreground">{row.partyName}</p>
                            {row.hasHealthIssues ? (
                              <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                <ShieldAlert className="size-3.5 shrink-0" />
                                {row.healthIssues[0]}
                              </p>
                            ) : (
                              <p className="mt-0.5 text-[11px] text-muted-foreground">{row.scheduleLabel}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-[220px]")}>
                        <p className="line-clamp-2 leading-5">{row.serviceSummary}</p>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <ModePill mode={row.invoiceMode} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <p className="text-sm font-medium tabular-nums">{formatShortDate(row.nextBillingDate)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{daysLabel(row.daysUntilNext)}</p>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <BehaviorChips row={row} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <PlanAmountCell row={row} run={generatedRunFor(row)} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                        <div className="flex items-center justify-end gap-2">
                          {renderInvoiceActions(row, true)}
                          {renderPlanMenu(row, "upcoming")}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </CollectionsTableBodyShell>

              <PlatformMobileCardList className="rounded-t-none border-t-0">
                {filteredUpcomingRows.map((row) => (
                  <div
                    key={row.id}
                    className={cn("space-y-2.5 p-4 text-xs", row.hasHealthIssues && "bg-amber-500/10")}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PartyAvatar name={row.partyName} phone={row.customerPhone} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{row.partyName}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{row.serviceSummary}</p>
                        </div>
                      </div>
                      <PlanAmountCell row={row} run={generatedRunFor(row)} compact />
                    </div>
                    {row.hasHealthIssues ? (
                      <p className="flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        {row.healthIssues[0]}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ModePill mode={row.invoiceMode} />
                        <span className="text-[11px] text-muted-foreground">
                          {formatShortDate(row.nextBillingDate)} · {daysLabel(row.daysUntilNext)}
                        </span>
                      </div>
                      <div className="flex gap-1.5">
                        <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => setHistoryPlanId(row.id)}>
                          History
                        </Button>
                        {capabilities.canManage ? (
                          <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => openEditPlan(row)}>
                            Edit
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex justify-end pt-1">{renderInvoiceActions(row, true)}</div>
                  </div>
                ))}
              </PlatformMobileCardList>
            </>
          )}
        </section>
      ) : (
        /* ALL RECURRING PLANS TAB */
        <section className="min-w-0">
          <CollectionsTableStickyBar>
            <div className="flex flex-wrap items-center gap-2">
              <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
                <PlatformSearchField
                  value={query}
                  onChange={setQuery}
                  placeholder="Search customer…"
                  aria-label="Search all recurring plans"
                  inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
                />
              </div>

              <ErpDropdown
                value={statusFilter}
                onChange={(v) => setStatusFilter(v as typeof statusFilter)}
                options={[
                  { value: "all", label: "Status · All", shortLabel: "Status" },
                  { value: "active", label: "Active" },
                  { value: "paused", label: "Paused" },
                  { value: "cancelled", label: "Cancelled" },
                ]}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
                matchTriggerWidth
                compact
              />

              <ErpDropdown
                value={modeFilter}
                onChange={(v) => setModeFilter(v as typeof modeFilter)}
                options={[
                  { value: "all", label: "Type · All", shortLabel: "Type" },
                  { value: "sale_invoice", label: "FBR Sale Invoice" },
                  { value: "collection_receivable", label: "Collections" },
                ]}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
                matchTriggerWidth
                compact
              />

              <ErpDropdown
                value={channel}
                onChange={(v) => setChannel(v as typeof channel)}
                options={[
                  { value: "all", label: "Sends · Any", shortLabel: "Sends" },
                  { value: "email", label: "Email" },
                ]}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
                matchTriggerWidth
                compact
              />

              {attentionOnly ? (
                <Button
                  variant="outline"
                  onClick={() => setAttentionOnly(false)}
                  className={cn(COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN, "border-destructive/30 bg-destructive/10")}
                >
                  <AlertTriangle className="size-4" aria-hidden />
                  Needs attention
                  <XCircle className="size-3.5" aria-hidden />
                </Button>
              ) : null}

              <Button
                variant={due14Only ? "default" : "outline"}
                aria-pressed={due14Only}
                onClick={() => setDue14Only((prev) => !prev)}
                className={cn(COLLECTIONS_TOOLBAR_BTN, "gap-1.5", due14Only && RECEIVABLE_WORKSPACE_ACTION_BTN)}
              >
                <CalendarClock className="size-4" aria-hidden />
                Due in next 14 days
              </Button>

              <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
              {WHATSAPP_CHANNEL_ENABLED && (
              <Button
                variant="outline"
                aria-label="WhatsApp template for recurring invoices"
                title="WhatsApp template for recurring invoices"
                onClick={() => setWaTemplateOpen(true)}
                className={cn(COLLECTIONS_TOOLBAR_ICON_BTN, "md:hidden")}
              >
                <WhatsAppGlyph className="size-4" />
              </Button>
              )}
              <Button
                variant="outline"
                aria-label="Refresh recurring plans"
                title="Refresh recurring plans"
                disabled={refreshing}
                onClick={refreshData}
                className={COLLECTIONS_TOOLBAR_ICON_BTN}
              >
                <RefreshCw className={cn("size-4", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
              </Button>
            </div>
          </CollectionsTableStickyBar>

          {filteredPlans.length === 0 ? (
            <CollectionsTableStateBox className="px-6 py-12 text-center">
              <Repeat className="mx-auto mb-2.5 size-7 text-muted-foreground" strokeWidth={1.5} />
              <p className="text-sm font-medium">No matching plans</p>
            </CollectionsTableStateBox>
          ) : (
            <>
              <CollectionsTableBodyShell minWidth={850} ariaLabel="All recurring billing plans">
                <thead className={COLLECTIONS_TABLE_THEAD}>
                  <tr>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48 px-4")}>Customer</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Service(s)</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Type</th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Amount</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Next billing date</th>
                    <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Status</th>
                    <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPlans.map((row) => (
                    <tr key={row.id} className={collectionsTableRowClass(false)}>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64 px-4")}>
                        <button
                          type="button"
                          onClick={() => setHistoryPlanId(row.id)}
                          className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 w-full items-center gap-3 text-left hover:underline")}
                        >
                          <PartyAvatar name={row.partyName} phone={row.customerPhone} />
                          <span className="min-w-0 space-y-1">
                            <span className="line-clamp-2 block font-medium leading-5 text-foreground">{row.partyName}</span>
                            <span className="block text-[11px] text-muted-foreground">
                              {row.scheduleLabel} · {row.generatedCount} generated
                            </span>
                          </span>
                        </button>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-[240px]")}>
                        <p className="line-clamp-2 leading-5">{row.serviceSummary}</p>
                        {row.hasHealthIssues ? (
                          <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            {row.healthIssues[0]}
                          </p>
                        ) : null}
                        {(row.hasPendingFbrRun || row.lastGeneratedRun?.fbrOutcome === "pending_submission" || row.lastGeneratedRun?.fbrOutcome === "failed") ? (
                          <p className="mt-0.5 text-[11px] font-medium text-red-700 dark:text-red-300" title={row.lastGeneratedRun?.fbrMessage}>
                            {row.lastGeneratedRun?.fbrOutcome === "failed" ? "FBR failed" : "FBR pending"}
                            {row.lastGeneratedRun?.documentNo ? ` · ${row.lastGeneratedRun.documentNo}` : ""}
                          </p>
                        ) : null}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <ModePill mode={row.invoiceMode} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <PlanAmountCell row={row} run={pinned[row.id]?.run ?? null} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        {row.isDueNow ? (
                          <span className="rounded-full bg-[var(--color-lime)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-solid)]">
                            Due now ({formatShortDate(row.dueDate)})
                          </span>
                        ) : row.nextBillingDate ? (
                          <span className="text-sm tabular-nums">{formatShortDate(row.nextBillingDate)}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <StatusBadge status={row.status} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                        <div className="flex items-center justify-end gap-2">
                          {pinned[row.id] ? (
                            <InvoiceActionCluster
                              run={pinned[row.id].run}
                              plan={row}
                              canSend={capabilities.canGenerate}
                              onSend={(channel) => openSend(row, pinned[row.id].run, channel)}
                              onView={() => setViewTarget({ run: pinned[row.id].run, partyName: row.partyName })}
                            />
                          ) : null}
                          {renderPlanMenu(row, "plans")}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </CollectionsTableBodyShell>

              <PlatformMobileCardList className="rounded-t-none border-t-0">
                {filteredPlans.map((row) => (
                  <div key={row.id} className="space-y-2 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <PartyAvatar name={row.partyName} phone={row.customerPhone} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{row.partyName}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{row.serviceSummary}</p>
                        </div>
                      </div>
                      <PlanAmountCell row={row} run={pinned[row.id]?.run ?? null} compact />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={row.status} />
                      <ModePill mode={row.invoiceMode} />
                      <span className="text-[11px] text-muted-foreground">
                        Next: {row.isDueNow ? "Due now" : formatShortDate(row.nextBillingDate)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => setHistoryPlanId(row.id)}>
                        History
                      </Button>
                      {capabilities.canManage ? (
                        <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => openEditPlan(row)}>
                          Edit
                        </Button>
                      ) : null}
                      {capabilities.canManage && row.status === "active" ? (
                        <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => handleStatusChange(row, "paused")}>
                          Pause
                        </Button>
                      ) : null}
                      {capabilities.canManage && row.status === "paused" ? (
                        <Button type="button" variant="outline" size="sm" className="h-9 rounded-xl text-[11px]" onClick={() => handleStatusChange(row, "active")}>
                          Resume
                        </Button>
                      ) : null}
                    </div>
                    {generateModeFor(row) || pinned[row.id] || row.lastGeneratedRun ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {!pinned[row.id] && generateModeFor(row) ? renderInvoiceActions(row, generateModeFor(row) === "early") : <span />}
                        {(pinned[row.id]?.run ?? row.lastGeneratedRun) ? (
                          <InvoiceActionCluster
                            run={(pinned[row.id]?.run ?? row.lastGeneratedRun)!}
                            plan={row}
                            canSend={capabilities.canGenerate}
                            onSend={(channel) => openSend(row, (pinned[row.id]?.run ?? row.lastGeneratedRun)!, channel)}
                            onView={() => setViewTarget({ run: (pinned[row.id]?.run ?? row.lastGeneratedRun)!, partyName: row.partyName })}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </PlatformMobileCardList>
            </>
          )}
        </section>
      )}

      <RecurringPlanDialog
        open={planDialogOpen}
        onOpenChange={setPlanDialogOpen}
        editing={editingPlan}
        draft={planDraft}
        today={data.today}
        customers={data.customers}
        catalogServices={data.catalogServices}
        collectionServiceSuggestions={data.collectionServiceSuggestions}
        onSaved={refreshData}
      />

      <RecurringBulkRunDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        plans={selectedDuePlans}
        billingMonth={data.currentMonth}
        periodLabel={data.currentMonthLabel}
        onFinished={refreshData}
      />

      <RecurringGenerateConfirmDialog
        target={confirmTarget}
        busy={confirmTarget ? busyIds.has(confirmTarget.row.id) : false}
        onConfirm={confirmGenerate}
        onClose={() => setConfirmTarget(null)}
      />

      <RecurringInvoiceViewer target={viewTarget} onClose={() => setViewTarget(null)} />

      <RecurringSendDialog target={sendTarget} onClose={() => setSendTarget(null)} onSent={refreshData} />
      <RecurringSendAllDialog
        items={sendAllItems}
        onClose={() => setSendAllItems(null)}
        onSent={refreshData}
      />

      <RecurringPlanHistoryDrawer
        planRow={historyPlan}
        open={Boolean(historyPlan)}
        onOpenChange={(next) => {
          if (!next) setHistoryPlanId(null);
        }}
        canManage={capabilities.canManage}
        onEdit={openEditPlan}
        onUpdated={refreshData}
      />
    </div>
  );
}
