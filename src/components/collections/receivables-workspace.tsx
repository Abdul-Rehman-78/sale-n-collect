"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";
import { compareReceivableRows, resolveReceivableListView, sortReceivableRows, type ReceivablesFilter } from "@/lib/collections/receivable-filters";
import { shouldReuseSeededReceivable } from "@/lib/collections/receivable-open";
import { groupReceivablesByParty, receivableBillColumns } from "@/lib/collections/receivable-party-groups";
import { buildRecurringPlanDraft, saveRecurringPlanDraft, splitServiceNames } from "@/lib/collections/recurring/plan-draft";
import { formatGroupedAmount } from "@/lib/collections/recurring/bulk-from-receivables";
import { ReceivableListView } from "./receivable-list-view";
import { ReceivableDetailDialog } from "./receivable-detail-dialog";
import { ReceivableDetailSkeleton } from "./receivable-detail-skeleton";
import { RECEIVABLE_DIALOG_MOBILE, RECEIVABLE_DIALOG_HEADER, RECEIVABLE_DIALOG_FOOTER } from "./receivable-dialog-layout";
import {
  type ReceivableRowActionCaps,
  type ReceivableRowActionHandlers,
} from "@/components/collections/receivable-row-actions";
import {
  generateCollectionInvoices,
  listCollectionTemplates,
  loadBillTypeTemplateDefaults,
  type TemplateOption,
} from "@/actions/collections-invoices";
import { BUILTIN_BILL_TYPE_TEMPLATES, templateForBillType, type BillTypeTemplateDefaults } from "@/lib/collections/bill-type-templates";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import {
  bulkMarkPaid,
  settlementAdjustmentsAvailable,
  deleteReceivable,
  deleteReceivablesBulk,
  exportReceivablesExcel,
  getReceivableDetail,
  listReceivables,
  type ReceivableListReason,
  saveReceivable,
  syncClientBillsFrom,
  transitionReceivable,
  type ReceivableDetail,
  type ReceivableListRow,
} from "@/actions/collections";
import { clearCollectionTaxReturn, loadCollectionTaxReturnMeta, saveCollectionTaxReturn } from "@/actions/collection-parents";
import { ConfirmPaymentDialog } from "@/components/collections/confirm-payment-dialog";
import { GenerateInvoiceDialog } from "@/components/collections/generate-invoice-dialog";
import {
  PreviousBalanceEditor,
  draftsFromPreviousBalance,
  previousBalanceItemsFromDrafts,
  sumPreviousBalanceDrafts,
  type PreviousBalanceRowDraft,
} from "@/components/collections/previous-balance-editor";
import { AddToRecurringDialog } from "@/components/collections/recurring/add-to-recurring-dialog";
import { ReceivableMissingDetailsDialog, missingDetailsTargetFor, type MissingDetailsTarget } from "@/components/collections/receivable-missing-details-dialog";
import type { SendChannelMode } from "@/components/document-send/send-channel";
import { SendInvoiceDialog, type SendInvoiceTarget } from "@/components/collections/send-invoice-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DatePickerField } from "@/components/date-picker-field";
import { CatalogDecimalInput } from "@/components/items/decimal-input";
import { ITEM_CONTROL } from "@/components/items/workspace-panel";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { PLATFORM_DEFAULT_PAGE_SIZE } from "@/components/platform/platform-list-toolbar";
import type { ReceivableSparkSeries } from "@/lib/collections/receivable-spark";
import { systemTemplateById } from "@/lib/collections/templates";
import { validateReceivableForm, type ReceivableFormIssue } from "@/lib/collections/receivable-form";
import type { ReceivableStatus } from "@/types/database";
import { formatNtnOrCnicInputAsYouType, pkr } from "@/lib/format";
import { formatDisplayPhone, formatPhoneInputAsYouType } from "@/lib/phone";
import { Check, Plus } from "lucide-react";
import {
  ERP_FORM_CHOICE_OFF,
  ERP_FORM_CHOICE_ON,
  ERP_FORM_FOCUS_RING,
  ERP_FORM_LABEL,
  ErpFormDialog,
} from "@/components/ui/erp-form-dialog";
import {
  ERP_ASIDE_LABEL,
  ErpAsideChip,
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideRow,
  ErpAsideSection,
} from "@/components/ui/erp-dialog-aside";
import { collectionsDisplayDate } from "@/components/collections/collections-table-classes";
import { businessDateIso } from "@/lib/collections/status";
import { cn } from "@/lib/utils";
import type { CollectionsSearchAssist } from "@/lib/collections/search-assist";
import { DEFAULT_RECEIVABLE_SETTINGS, partyTypeLabel, type ReceivableSettings } from "@/lib/collections/receivable-settings";
import { CollectionClientCombobox } from "@/components/collections/collection-client-combobox";
import { ServiceChipPicker } from "@/components/collections/service-chip-picker";
import type { PartyRecord } from "@/lib/party-record";

const MOBILE_DIALOG = RECEIVABLE_DIALOG_MOBILE;
const RECEIVABLE_LABEL = "mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-foreground";
const RECEIVABLE_FIELD = "h-12 min-h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
function RequiredTag() { return <span className="text-xs font-semibold text-[#9a3412] dark:text-orange-300">Required</span>; }
function OptionalTag() { return <span className="text-[12.5px] font-medium text-muted-foreground">Optional</span>; }
function FieldError({ id, message }: { id: string; message?: string | null }) {
  return message ? <span id={id} role="alert" className="mt-1.5 block text-xs font-normal text-destructive">{message}</span> : null;
}
function addDaysIso(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
type FormState = {
  id?: string;
  partyId: string | null;
  partyType: string;
  partyName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  description: string;
  projectRef: string;
  workDate: string;
  invoiceDate: string;
  dueDate: string;
  taxId: string;
  /** Current charges. The previous balance is added on top when saved. */
  amountTotal: number;
  hasPrevious: boolean;
  previousBalanceRows: PreviousBalanceRowDraft[];
  cadence: "once" | "monthly";
  parentId: string;
};

const emptyForm = (partyType = "company"): FormState => ({
  partyId: null,
  partyType,
  partyName: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  description: "",
  projectRef: "",
  workDate: "",
  invoiceDate: "",
  dueDate: "",
  taxId: "",
  amountTotal: 0,
  hasPrevious: false,
  previousBalanceRows: [],
  cadence: "once",
  parentId: "",
});

/** How long an empty local search waits before asking the server for fuzzy typo suggestions. */
const FUZZY_ASSIST_DELAY_MS = 350;
/** How long typing waits before syncing `?q=` to the URL (does not trigger a server read). */
const SEARCH_URL_SYNC_DELAY_MS = 250;

export function ReceivablesWorkspace({
  initialRows,
  initialFilter,
  initialTotals,
  initialSparklines,
  initialSearchAssist,
  role,
  canManage,
  canDelete,
  canWriteoff,
  canGenerate,
  canSend,
  canRemind,
  canConfirmPayment,
  canRecurring = false,
  canViewClients = false,
  parents = [],
  receivableSettings = DEFAULT_RECEIVABLE_SETTINGS,
  initialDetail = null,
  detailReadyId = null,
  deferList = false,
  standardGranted = false,
  billGranted = false,
  rentalGranted = false,
  backupGranted = false,
}: {
  receivableSettings?: ReceivableSettings;
  /** Invoice types the company has selected (sales invoice, backup generation bill, monthly rental, electricity bill): each gets a list column. */
  standardGranted?: boolean;
  billGranted?: boolean;
  rentalGranted?: boolean;
  backupGranted?: boolean;
  initialRows: ReceivableListRow[];
  initialFilter: ReceivablesFilter;
  initialTotals: { count: number; total: number; outstanding: number; collected: number };
  initialSparklines: ReceivableSparkSeries;
  initialSearchAssist: CollectionsSearchAssist | null;
  role: string;
  canManage: boolean;
  canDelete: boolean;
  canWriteoff: boolean;
  canGenerate: boolean;
  canSend: boolean;
  canRemind: boolean;
  canConfirmPayment: boolean;
  /** Add to recurring: receivable management plus Recurring Invoicing manage. */
  canRecurring?: boolean;
  canViewClients?: boolean;
  parents?: { id: string; name: string }[];
  /** Receivable already loaded with this page, so the dialog does not fetch again. */
  initialDetail?: ReceivableDetail | null;
  detailReadyId?: string | null;
  /** Ledger rows load after the dialog is on screen. */
  deferList?: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [fuzzyRows, setFuzzyRows] = useState<ReceivableListRow[] | null>(null);
  const [totals, setTotals] = useState(initialTotals);
  const [sparklines, setSparklines] = useState(initialSparklines);
  const [searchAssist, setSearchAssist] = useState<CollectionsSearchAssist | null>(initialSearchAssist);
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const urlState = useMemo(() => resolveReceivableListView(new URLSearchParams(searchKey)), [searchKey]);
  const baseFilter = useMemo<ReceivablesFilter>(() => {
    const rest = { ...urlState.filter };
    delete rest.q;
    return rest;
  }, [urlState.filter]);
  const baseFilterKey = JSON.stringify(baseFilter);
  const initialBaseFilter = useMemo<ReceivablesFilter>(() => {
    const rest = { ...initialFilter };
    delete rest.q;
    return rest;
  }, [initialFilter]);
  const initialBaseFilterKey = JSON.stringify(initialBaseFilter);
  const [searchQuery, setSearchQuery] = useState(urlState.filter.q ?? "");
  const deferredQuery = useDeferredValue(searchQuery);
  const lastUrlQuery = useRef(urlState.filter.q ?? "");
  // Follow external URL changes to `q` (Reset, chip clear, suggestion click, browser back/forward).
  useEffect(() => {
    const urlQ = urlState.filter.q ?? "";
    if (urlQ === lastUrlQuery.current) return;
    lastUrlQuery.current = urlQ;
    setSearchQuery(urlQ);
  }, [urlState.filter.q]);
  // If the page SSR-loaded with a `?q=` deep link, `rows` only contains that subset until the base list loads.
  const [loadedFullBase, setLoadedFullBase] = useState(!deferList && !(initialFilter.q ?? "").trim());
  const updateUrl = useCallback((values: Record<string, string | null>, push = false) => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("open")) {
      url.searchParams.set("open", resolveReceivableListView(url.searchParams).filter.openOnly ? "1" : "0");
    }
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    // Native history integrates with Next's useSearchParams without re-running
    // the server page for every search keystroke.
    window.history[push ? "pushState" : "replaceState"](null, "", `${url.pathname}${url.search}`);
  }, []);
  // Keep `?q=` in the URL for sharing/reloading without triggering a server fetch.
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed === lastUrlQuery.current.trim()) return;
    const timer = window.setTimeout(() => {
      lastUrlQuery.current = trimmed;
      updateUrl({ q: trimmed || null });
    }, SEARCH_URL_SYNC_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [searchQuery, updateUrl]);
  const activeFilter = useMemo<ReceivablesFilter>(
    () => (searchQuery.trim() ? { ...baseFilter, q: searchQuery.trim() } : baseFilter),
    [baseFilter, searchQuery],
  );
  const [partyListLoading, setPartyListLoading] = useState(false);
  const [pageSize, setPageSize] = useState(PLATFORM_DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm(receivableSettings.defaultPartyType));
  const [formBaseline, setFormBaseline] = useState("");
  /** Bills of the client being edited; empty unless the client has more than one bill. */
  const [formBills, setFormBills] = useState<ReceivableListRow[]>([]);
  // Saved services grow as receivables are saved, so keep a local copy that follows the server list.
  const [services, setServices] = useState(receivableSettings.services);
  useEffect(() => { setServices(receivableSettings.services); }, [receivableSettings.services]);
  // Offered types, plus the current value so editing an old receivable never loses its type.
  const partyTypeOptions = (receivableSettings.partyTypes.includes(form.partyType) ? receivableSettings.partyTypes : [...receivableSettings.partyTypes, form.partyType])
    .map((value) => ({ value, label: partyTypeLabel(value) }));
  const [taxFile, setTaxFile] = useState<File | null>(null);
  const [, setTaxFileName] = useState("");
  const [removeTaxReturn, setRemoveTaxReturn] = useState(false);
  const [touched, setTouched] = useState<Set<ReceivableFormIssue["field"]>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const saveLock = useRef(false);
  const mutationLock = useRef(false);
  const sendLookupLock = useRef(false);
  /** The row whose Email action is being prepared; its button shows the loader until the dialog opens. */
  const [sendingRowId, setSendingRowId] = useState<string | null>(null);
  const detailOpener = useRef<HTMLElement | null>(null);
  const paymentLock = useRef(false);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [settlementAllowed, setSettlementAllowed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void settlementAdjustmentsAvailable()
      .then((allowed) => { if (!cancelled) setSettlementAllowed(allowed); })
      .catch(() => { if (!cancelled) setSettlementAllowed(false); });
    return () => { cancelled = true; };
  }, []);
  const [loadedFilterKey, setLoadedFilterKey] = useState(deferList ? "" : initialBaseFilterKey);
  const switchingDetailTo = useRef<string | null>(null);
  const seededReceivable = useRef<{ id: string; found: boolean } | null>(
    detailReadyId ? { id: detailReadyId, found: initialDetail?.receivable.id === detailReadyId } : null,
  );
  const announcedMissing = useRef(false);
  const startedDeferredList = useRef(false);
  const [detailId, setDetailId] = useState<string | null>(
    initialDetail?.receivable.id === detailReadyId ? detailReadyId : null,
  );
  const activeDetailId = useRef<string | null>(detailId);
  useEffect(() => { activeDetailId.current = detailId; }, [detailId]);
  const [detailSelectedInvoiceId, setDetailSelectedInvoiceId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReceivableDetail | null>(initialDetail);
  const [paymentTargets, setPaymentTargets] = useState<ReceivableListRow[]>([]);
  const [generateIds, setGenerateIds] = useState<string[]>([]);
  const [recurringTargets, setRecurringTargets] = useState<ReceivableListRow[]>([]);
  const [missingTarget, setMissingTarget] = useState<MissingDetailsTarget | null>(null);
  const [sendTarget, setSendTarget] = useState<SendInvoiceTarget | null>(null);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [writeoff, setWriteoff] = useState<{ ids: string[]; to: ReceivableStatus } | null>(null);
  const [writeoffReason, setWriteoffReason] = useState("");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [invoiceTemplates, setInvoiceTemplates] = useState<TemplateOption[]>([]);
  const [detailTemplateId, setDetailTemplateId] = useState("standard");
  const [billTypeDefaults, setBillTypeDefaults] = useState<BillTypeTemplateDefaults>({});
  const detailGenerateLock = useRef(false);
  const [detailGeneratePending, setDetailGeneratePending] = useState(false);
  const [pending, startTransition] = useTransition();
  const lastFilterKey = useRef(initialBaseFilterKey);
  const listRequest = useRef(0);
  const fuzzyRequest = useRef(0);
  const activeFilterKey = useRef(baseFilterKey);
  useEffect(() => { activeFilterKey.current = baseFilterKey; }, [baseFilterKey]);
  const [listError, setListError] = useState(false);
  const exportLock = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [bulkDelete, setBulkDelete] = useState<{ scope: "all" | "selected"; count: number } | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const bulkDeleteLock = useRef(false);

  useEffect(() => {
    if (!searchAssist) return;
    setFormOpen(false);
    setPaymentTargets([]);
    setGenerateIds([]);
    setRecurringTargets([]);
    setSendTarget(null);
    setDeleteIds([]);
    setWriteoff(null);
  }, [searchAssist]);

  // The templates only feed the receivable detail dialog, so they load the first time one opens
  // instead of on every visit to the list (CPU audit #5: 6.8 database calls per load).
  const templatesRequested = useRef(false);
  useEffect(() => {
    if (!canGenerate || !detailId || templatesRequested.current) return;
    templatesRequested.current = true;
    setTemplatesLoading(true);
    listCollectionTemplates()
      .then((rows) => {
        const active = rows.filter((t) => t.isActive);
        setInvoiceTemplates(active);
        const def = active.find((t) => t.isDefault);
        if (def) setDetailTemplateId(def.id);
      })
      .catch(() => setInvoiceTemplates([{ ...systemTemplateById("standard"), system: true, isDefault: true, isActive: true }]))
      .finally(() => setTemplatesLoading(false));
  }, [canGenerate, detailId]);

  useEffect(() => {
    if (!canGenerate) return;
    void loadBillTypeTemplateDefaults().then(setBillTypeDefaults).catch(() => undefined);
  }, [canGenerate]);

  // Each bill type (sales invoice, electricity bill, monthly rental) can have its own default invoice layout.
  // The picker starts on the layout set for the bill that is open.
  const openBillId = detail?.receivable.id ?? null;
  useEffect(() => {
    if (!openBillId || !invoiceTemplates.length) return;
    const typeId = rows.find((row) => row.id === openBillId)?.sourceInvoiceTemplateId ?? STANDARD_INVOICE_TEMPLATE_ID;
    setDetailTemplateId(templateForBillType(billTypeDefaults, typeId, invoiceTemplates));
    // `rows` is read for the type only; a list refresh must not reset a layout the user already picked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openBillId, invoiceTemplates, billTypeDefaults]);

  // `fresh` skips the server's short result cache. Filter and sort changes may reuse it; reloads after a change must not.
  // Always loads the full base filter (without `q`) so text search stays instant in memory.
  const load = useCallback(async (options?: { fresh?: boolean; reason?: ReceivableListReason }) => {
    if (activeFilterKey.current !== baseFilterKey) return;
    const request = ++listRequest.current;
    try {
      const filter = JSON.parse(baseFilterKey) as ReceivablesFilter;
      const data = await listReceivables(filter, { sort: urlState.sort, reason: options?.reason ?? "filter", ...(options?.fresh ? { fresh: true } : {}) });
      if (request !== listRequest.current || activeFilterKey.current !== baseFilterKey) return;
      setLoadedFilterKey(baseFilterKey);
      setLoadedFullBase(true);
      setRows(data.rows);
      setFuzzyRows(null);
      const available = new Set(data.rows.map((row) => row.id));
      setSelected((previous) => new Set([...previous].filter((id) => available.has(id))));
      setTotals(data.totals);
      setSparklines(data.sparklines);
      setSearchAssist(null);
      setListError(false);
    } catch {
      if (request === listRequest.current) setListError(true);
    } finally {
      if (request === listRequest.current) setPartyListLoading(false);
    }
  }, [baseFilterKey, urlState.sort]);
  const refresh = useCallback(() => load({ fresh: true, reason: "after-write" }), [load]);
  const listBusy = partyListLoading || (!listError && loadedFilterKey !== baseFilterKey);
  const cancelListRequest = useCallback(() => { listRequest.current++; }, []);

  useEffect(() => {
    if (lastFilterKey.current === baseFilterKey) return;
    lastFilterKey.current = baseFilterKey;
    setPartyListLoading(true);
    setListError(false);
    setPage(1);
    setSelected(new Set());
    setFuzzyRows(null);
    setSearchAssist(null);
    const timer = window.setTimeout(() => void load(), 150);
    return () => { window.clearTimeout(timer); cancelListRequest(); };
  }, [baseFilterKey, load, cancelListRequest]);

  // If the page SSR-loaded with a `?q=` deep link, fetch the full base list once the user edits or clears the search.
  const initialQueryNormalized = (initialFilter.q ?? "").trim().toLowerCase();
  useEffect(() => {
    if (loadedFullBase || deferList) return;
    const current = searchQuery.trim().toLowerCase();
    if (current && initialQueryNormalized && current.startsWith(initialQueryNormalized)) return;
    setPartyListLoading(true);
    void load({ reason: "search-base" });
  }, [loadedFullBase, deferList, searchQuery, initialQueryNormalized, load]);

  useEffect(() => {
    if (!deferList || startedDeferredList.current) return;
    startedDeferredList.current = true;
    setPartyListLoading(true);
    void load({ reason: "deferred" });
  }, [deferList, load]);

  useEffect(() => {
    const id = urlState.receivableId;
    // An in-place switch between bills already loads its own detail; don't reset the dialog for it.
    if (id && switchingDetailTo.current === id) return;
    if (shouldReuseSeededReceivable(seededReceivable.current?.id ?? null, id)) {
      if (seededReceivable.current && !seededReceivable.current.found && !announcedMissing.current) {
        announcedMissing.current = true;
        toast.error("Receivable not found or no longer available.");
        updateUrl({ receivableId: null });
        setDetailId(null);
        setDetail(null);
      }
      return;
    }
    seededReceivable.current = null;
    setDetail(null);
    setDetailId(id);
    if (!id) return;
    let active = true;
    startTransition(async () => {
      try {
        const loaded = await getReceivableDetail(id);
        if (!active) return;
        if (!loaded) {
          toast.error("Receivable not found or no longer available.");
          updateUrl({ receivableId: null });
          setDetailId(null);
          return;
        }
        setDetail(loaded);
      } catch {
        if (!active) return;
        toast.error("Could not load this receivable. Please try again.");
        updateUrl({ receivableId: null });
        setDetailId(null);
      }
    });
    return () => { active = false; };
  }, [urlState.receivableId, updateUrl]);

  const size = Number(pageSize);
  // Instant client-side filtering (same pattern as Clients), no server round-trip while typing.
  const typedSearch = deferredQuery.trim().toLowerCase();
  const localMatches = useMemo(() => {
    if (!typedSearch) return rows;
    const tokens = typedSearch.split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      const haystack = [
        row.partyName,
        row.referenceNo,
        row.description,
        row.contactPhone,
        row.contactEmail,
        row.taxId,
        ...row.invoices.map((invoice) => invoice.invoiceNo),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [rows, typedSearch]);

  // Only ask the server for fuzzy typo suggestions when local exact search finds 0 rows.
  useEffect(() => {
    fuzzyRequest.current += 1;
    setFuzzyRows(null);
    setSearchAssist(null);
    const trimmed = deferredQuery.trim();
    if (!loadedFullBase || listBusy || trimmed.length < 3 || localMatches.length > 0) return;
    const reqId = fuzzyRequest.current;
    const timer = window.setTimeout(() => {
      void listReceivables({ ...baseFilter, q: trimmed }, { sort: urlState.sort, reason: "search-fuzzy" })
        .then((data) => {
          if (reqId !== fuzzyRequest.current) return;
          if (data.searchAssist && data.rows.length > 0) {
            setFuzzyRows(data.rows);
            setSearchAssist(data.searchAssist);
          }
        })
        .catch(() => undefined);
    }, FUZZY_ASSIST_DELAY_MS);
    return () => { window.clearTimeout(timer); fuzzyRequest.current += 1; };
  }, [deferredQuery, loadedFullBase, listBusy, localMatches.length, baseFilter, urlState.sort]);

  const listRows = searchAssist && fuzzyRows ? fuzzyRows : localMatches;
  const filteredOutstanding = useMemo(
    () => (typedSearch ? listRows.reduce((sum, r) => sum + r.outstanding, 0) : totals.outstanding),
    [typedSearch, listRows, totals.outstanding],
  );
  const orderedRows = useMemo(() => searchAssist
    ? [...listRows].sort((a, b) => (b.searchScore ?? 0) - (a.searchScore ?? 0) || compareReceivableRows(a, b, urlState.sort))
    : sortReceivableRows(listRows, urlState.sort), [listRows, searchAssist, urlState.sort]);
  // Bill mode: one line per client, so pages are counted in clients rather than receivables.
  const billMode = receivableBillColumns({ standardGranted, billGranted, rentalGranted, backupGranted }).length > 0;
  const groups = useMemo(() => groupReceivablesByParty(orderedRows, billMode), [orderedRows, billMode]);
  const pageCount = Math.max(1, Math.ceil(groups.length / size));
  const currentPage = Math.min(page, pageCount);
  const visibleGroups = groups.slice((currentPage - 1) * size, currentPage * size);
  const visible = useMemo(() => visibleGroups.flatMap((group) => group.rows), [visibleGroups]);

  const openAddForm = useCallback(() => {
    setForm(emptyForm(receivableSettings.defaultPartyType));
    setFormBills([]);
    setTaxFile(null);
    setTaxFileName("");
    setRemoveTaxReturn(false);
    setTouched(new Set());
    setSubmitted(false);
    setFormOpen(true);
  }, [setForm, setFormOpen, receivableSettings.defaultPartyType]);

  async function exportList(scope: "all" | "selected") {
    if (exportLock.current) return;
    exportLock.current = true;
    setExporting(true);
    try {
      const res = await exportReceivablesExcel({
        filter: activeFilter,
        sort: urlState.sort,
        ids: scope === "selected" ? [...selected] : undefined,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = res.filename;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${res.count.toLocaleString("en-PK")} receivable${res.count === 1 ? "" : "s"} to Excel.`);
    } catch {
      toast.error("Could not export receivables. Please try again.");
    } finally {
      exportLock.current = false;
      setExporting(false);
    }
  }

  function requestBulkDelete(scope: "all" | "selected") {
    const count = scope === "selected" ? selectedRows.length : listRows.length;
    if (!count) return;
    setBulkDelete({ scope, count });
  }

  async function runBulkDelete() {
    if (!bulkDelete || bulkDeleteLock.current) return;
    bulkDeleteLock.current = true;
    setBulkDeleting(true);
    const ids = bulkDelete.scope === "selected" ? [...selected] : undefined;
    let deleted = 0;
    try {
      // Each call soft-deletes one batch; deleted rows leave the query, so repeating finishes the rest.
      for (let round = 0; round < 500; round++) {
        const res = await deleteReceivablesBulk({ filter: activeFilter, sort: urlState.sort, ids });
        if (!res.ok) {
          toast.error(deleted ? `${res.message} ${deleted} deleted before the error.` : res.message);
          break;
        }
        deleted += res.deleted;
        if (!res.hasMore || res.deleted === 0) break;
      }
      if (deleted) toast.success(`${deleted.toLocaleString("en-PK")} receivable${deleted === 1 ? "" : "s"} deleted.`);
      setBulkDelete(null);
      setSelected(new Set());
      await refresh();
    } catch {
      toast.error(deleted ? `${deleted} receivables deleted before an error. Check the list and try again.` : "Could not delete receivables. Please try again.");
      await refresh();
    } finally {
      bulkDeleteLock.current = false;
      setBulkDeleting(false);
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Applies many selection changes in one state update (used by drag-select). */
  function setSelections(updates: [id: string, selected: boolean][]) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const [id, value] of updates) {
        if (value) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function openDetail(id: string, selectedInvoiceId?: string) {
    detailOpener.current = document.activeElement as HTMLElement | null;
    setDetailSelectedInvoiceId(selectedInvoiceId ?? null);
    updateUrl({ receivableId: id }, true);
  }

  /** Switches the open detail dialog to another bill of the same client, in place (no close and reopen). */
  async function switchDetailBill(id: string) {
    if (!id || id === detailId) return;
    // Mark the bill as the one the dialog is showing before the URL changes, so the URL sync below
    // leaves the open dialog alone. Clearing it earlier made the dialog unmount (fade out) and reopen.
    switchingDetailTo.current = id;
    setDetailSelectedInvoiceId(null);
    setDetailId(id);
    updateUrl({ receivableId: id }, false);
    try {
      const loaded = await getReceivableDetail(id);
      if (switchingDetailTo.current !== id) return;
      if (loaded) setDetail(loaded);
      else toast.error("Receivable not found or no longer available.");
    } catch {
      toast.error("Could not load this bill. Please try again.");
    }
  }

  function openInvoicePreview(receivableId: string, invoiceId: string) {
    openDetail(receivableId, invoiceId);
  }

  function formFromRow(row: ReceivableListRow): FormState {
    return {
      id: row.id,
      partyId: row.partyId ?? null,
      partyType: row.partyType,
      partyName: row.partyName,
      contactName: row.contactName,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone ? formatDisplayPhone(row.contactPhone) : "",
      description: row.description,
      projectRef: row.projectRef,
      workDate: row.workDate ?? "",
      invoiceDate: row.invoiceDate ?? "",
      dueDate: row.dueDate ?? "",
      taxId: row.taxId ?? "",
      // The stored total already includes the previous balance, so show the current charges here.
      amountTotal: Math.max(0, row.amountTotal - (Number(row.previousBalance) || 0)),
      hasPrevious: (Number(row.previousBalance) || 0) > 0,
      previousBalanceRows: draftsFromPreviousBalance(
        row.previousBalanceItems,
        row.previousBalance,
        (row.invoiceDate || businessDateIso()).slice(0, 7),
      ),
      cadence: row.cadence === "monthly" ? "monthly" : "once",
      parentId: row.parentId ?? "",
    };
  }

  /** Loads one bill into the editor and remembers it as the unchanged baseline for the switcher. */
  function loadFormBill(row: ReceivableListRow) {
    const next = formFromRow(row);
    setForm(next);
    setFormBaseline(JSON.stringify(next));
    setTaxFile(null);
    setRemoveTaxReturn(false);
    setTaxFileName("");
    void loadCollectionTaxReturnMeta(row.id).then((meta) => setTaxFileName(meta?.fileName ?? "")).catch(() => setTaxFileName(""));
  }

  function openEdit(row: ReceivableListRow) {
    setTouched(new Set());
    setSubmitted(false);
    // A client line with several bills lets the editor move between them (see switchFormBill).
    const bills = billsOf(row.id);
    setFormBills(bills.length > 1 ? bills : []);
    loadFormBill(row);
    setFormOpen(true);
  }

  /** Moves the editor to another bill of the same client. Unsaved edits block the switch. */
  function switchFormBill(bill: ReceivableListRow) {
    if (JSON.stringify(form) !== formBaseline) {
      toast.message("Save or cancel your changes before switching bills.");
      return;
    }
    setTouched(new Set());
    setSubmitted(false);
    loadFormBill(bill);
  }

  const formPreviousBalanceTotal = useMemo(
    () => (form.hasPrevious ? sumPreviousBalanceDrafts(form.previousBalanceRows) : 0),
    [form.hasPrevious, form.previousBalanceRows],
  );
  const formPreviousBalanceRefMonth = (form.invoiceDate || businessDateIso()).slice(0, 7);

  const formCheck = useMemo(
    () =>
      validateReceivableForm({
        partyName: form.partyName,
        contactPhone: form.contactPhone,
        description: form.description,
        amountTotal: form.amountTotal,
        previousBalance: formPreviousBalanceTotal,
        previousBalanceItems: form.hasPrevious ? previousBalanceItemsFromDrafts(form.previousBalanceRows) : [],
        invoiceDate: form.invoiceDate,
        dueDate: form.dueDate,
        taxId: form.taxId,
      }),
    [form.partyName, form.contactPhone, form.description, form.amountTotal, form.hasPrevious, form.previousBalanceRows, formPreviousBalanceTotal, form.invoiceDate, form.dueDate, form.taxId],
  );

  function trackTouched(event: React.FocusEvent<HTMLElement>) {
    const field = (event.target as HTMLElement).closest<HTMLElement>("[data-receivable-field]")?.dataset.receivableField as ReceivableFormIssue["field"] | undefined;
    if (field) setTouched((previous) => new Set(previous).add(field));
  }

  function fieldIssue(field: ReceivableFormIssue["field"]) {
    if (formCheck.ok || (!submitted && !touched.has(field))) return null;
    return formCheck.issues.find((issue) => issue.field === field)?.message ?? null;
  }

  /** "Bill every month?" → recurring plan dialog, pre-filled from what is typed here (nothing is saved yet). */
  function openRecurringPlanFromForm() {
    const draft = buildRecurringPlanDraft({
      partyId: form.partyId,
      partyName: form.partyName,
      contactEmail: form.contactEmail,
      contactPhone: form.contactPhone,
      taxId: form.taxId,
      description: form.description,
      invoiceDate: form.invoiceDate,
      amountTotal: form.amountTotal,
    });
    if (!saveRecurringPlanDraft(draft)) {
      toast.error("Could not open recurring invoicing. Try again.");
      return;
    }
    router.push("/collections/recurring?draft=receivable");
  }

  async function submitForm() {
    if (saveLock.current) return;
    setSubmitted(true);
    if (!formCheck.ok) {
      const field = formCheck.issues[0]?.field;
      document.querySelector<HTMLElement>(`[data-receivable-field="${field}"] input, [data-receivable-field="${field}"] button, [data-receivable-field="${field}"] textarea`)?.focus();
      return;
    }
    saveLock.current = true;
    startTransition(async () => {
      try {
        const res = await saveReceivable({
          ...form,
          amountTotal: form.amountTotal,
          previousBalance: formPreviousBalanceTotal,
          previousBalanceItems: form.hasPrevious ? previousBalanceItemsFromDrafts(form.previousBalanceRows) : [],
          workDate: form.workDate || null,
          invoiceDate: form.invoiceDate || null, dueDate: form.dueDate || null, taxId: form.taxId,
          parentId: form.parentId || null,
        });
        if (res.ok && res.id) {
          if (res.services) setServices(res.services);
          // A client line with several bills: the saved client details carry over to the client's other bills.
          if (form.id && formBills.length > 1) {
            const synced = await syncClientBillsFrom(res.id, formBills.map((bill) => bill.id));
            if (!synced.ok) toast.error(synced.message);
          }
          if (removeTaxReturn) {
            const cleared = await clearCollectionTaxReturn(res.id);
            if (!cleared.ok) toast.error(cleared.message);
          }
          if (taxFile) {
            const body = new FormData();
            body.set("receivableId", res.id);
            body.set("file", taxFile);
            const uploaded = await saveCollectionTaxReturn(body);
            if (!uploaded.ok) toast.error(uploaded.message);
          }
          toast.success(res.message);
          setFormOpen(false);
          setForm(emptyForm(receivableSettings.defaultPartyType));
          setTaxFile(null);
          setTaxFileName("");
          setRemoveTaxReturn(false);
          await refresh();
          await reloadDetail();
        } else if (!res.ok) toast.error(res.message);
      } catch { toast.error("Could not save receivable. Your changes are still here."); }
      finally { saveLock.current = false; }
    });
  }

  /**
   * Send every open bill of a client line. Bills that already have an invoice are ticked in the dialog; bills that
   * do not are generated when Send is pressed, so there is no separate Generate step.
   */
  async function openSendForRows(targets: ReceivableListRow[], rowId?: string, channel?: SendChannelMode) {
    if (sendLookupLock.current || !targets.length) return;
    sendLookupLock.current = true;
    setSendingRowId(rowId ?? targets[0].id);
    try {
      const open = targets.filter((r) => r.outstanding > 0);
      const bills = open.length ? open : targets;
      const details = await Promise.all(bills.map((r) => getReceivableDetail(r.id)));
      const finalOf = (d: (typeof details)[number]) => (d?.invoices ?? []).filter((i) => i.status === "final" && !i.mergedIntoId);
      const invoices = details.flatMap(finalOf);
      const first = invoices[0];
      const missing = bills.filter((_, index) => finalOf(details[index]).length === 0);
      const head = bills[0];
      setSendTarget({
        invoiceId: first?.id,
        invoiceNo: first?.invoiceNo ?? head.referenceNo,
        partyName: head.partyName,
        contactEmail: head.contactEmail,
        contactPhone: head.contactPhone,
        preselectInvoiceIds: invoices.map((i) => i.id),
        generateReceivableIds: missing.map((r) => r.id),
        generateTotal: missing.reduce((sum, r) => sum + r.outstanding, 0),
        channel,
      });
    } catch { toast.error("Could not load this invoice. Please try again."); }
    finally {
      sendLookupLock.current = false;
      setSendingRowId(null);
    }
  }

  const rowActionCaps: ReceivableRowActionCaps = {
    canGenerate,
    canSend,
    canRemind,
    canConfirmPayment,
    canManage,
    canWriteoff,
    canDelete,
    canRecurring,
    role,
  };

  // A client line acts on every bill it stands for; a single receivable acts on itself.
  const billsByRowId = new Map<string, ReceivableListRow[]>();
  for (const group of groups) for (const r of group.rows) billsByRowId.set(r.id, group.rows);
  const billsOf = (id: string): ReceivableListRow[] => billsByRowId.get(id) ?? [];
  const hasOpenInvoice = (r: ReceivableListRow) => r.invoices.some((i) => i.status !== "void");

  const rowActionHandlers: ReceivableRowActionHandlers = {
    onView: (row) => openDetail(row.id),
    onGenerate: (id) => {
      const ids = billsOf(id).filter((r) => !hasOpenInvoice(r)).map((r) => r.id);
      setGenerateIds(ids.length ? ids : [id]);
    },
    onSend: (row, channel) => {
      void openSendForRows(billsOf(row.id).length ? billsOf(row.id) : [row], row.id, channel);
    },
    onRecordPayment: (row) => {
      const bills = billsOf(row.id);
      setPaymentTargets(bills.length ? bills.filter((r) => r.outstanding > 0) : [row]);
    },
    onRecurring: (row) => setRecurringTargets(billsOf(row.id).length ? billsOf(row.id) : [row]),
    onEdit: openEdit,
    onDisputed: (id) => { setWriteoffReason(""); setWriteoff({ ids: billsOf(id).length ? billsOf(id).map((r) => r.id) : [id], to: "disputed" }); },
    onDelete: (id) => setDeleteIds(billsOf(id).length ? billsOf(id).map((r) => r.id) : [id]),
    onToggleSelect: toggleSelect,
    onSetSelections: setSelections,
  };

  const selectedRows = rows.filter((row) => selected.has(row.id));

  const bulkActions = useMemo(
    () => ({
      selectedCount: selected.size,
      onBulkGenerate: () => setGenerateIds([...selected]),
      onBulkMarkPaid: () =>
        setPaymentTargets(rows.filter((r) => selected.has(r.id) && r.outstanding > 0 && canConfirmPayment)),
      onBulkRecurring: () => setRecurringTargets(rows.filter((r) => selected.has(r.id))),
      onClearSelection: () => setSelected(new Set()),
    }),
    [selected, rows, canConfirmPayment, setGenerateIds, setPaymentTargets, setRecurringTargets, setSelected],
  );

  function openSendFromDetail(invoiceId: string | null, channel?: SendChannelMode) {
    if (!detail) return;
    const bill = rows.find((r) => r.id === detail.receivable.id);
    const invoice = invoiceId ? detail.invoices.find((item) => item.id === invoiceId) : undefined;
    setSendTarget({
      invoiceId: invoice?.id,
      invoiceNo: invoice?.invoiceNo ?? detail.receivable.referenceNo,
      partyName: detail.receivable.partyName,
      contactEmail: detail.receivable.contactEmail,
      contactPhone: detail.receivable.contactPhone,
      generateReceivableIds: invoice ? [] : [detail.receivable.id],
      generateTotal: invoice ? 0 : (bill?.outstanding ?? detail.receivable.outstanding ?? 0),
      channel,
    });
  }

  async function reloadDetail() {
    if (!detailId || activeDetailId.current !== detailId) return;
    try {
      const updated = await getReceivableDetail(detailId);
      if (activeDetailId.current !== detailId) return;
      if (updated) setDetail(updated);
      else { closeDetail(); toast.message("This receivable is no longer available."); }
    } catch { toast.error("The change was saved, but details could not be refreshed. Reopen the receivable to try again."); }
  }

  function closeDetail() {
    switchingDetailTo.current = null;
    updateUrl({ receivableId: null });
    setDetailId(null);
    setDetail(null);
    setDetailSelectedInvoiceId(null);
  }



  async function generateInvoiceFromDetail() {
    if (!detailId || !detailTemplateId || detailGenerateLock.current) return;
    detailGenerateLock.current = true;
    setDetailGeneratePending(true);
    try {
      const res = await generateCollectionInvoices({
        receivableIds: [detailId],
        templateId: detailTemplateId,
      });
      if (res.ok) {
        toast.success(res.message);
        await refresh();
        await reloadDetail();
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate invoice.");
    } finally {
      detailGenerateLock.current = false;
      setDetailGeneratePending(false);
    }
  }

  return (
    <div className="erp-english-only-pane erp-main-safe-bottom flex min-w-0 flex-col gap-4 pb-8" dir="ltr" lang="en">
      <ReceivableListView
        onAddDetails={(row) => setMissingTarget(missingDetailsTargetFor(row))}
        sendingRowId={sendingRowId}
        rows={listRows} visible={visible} groups={visibleGroups} unitTotal={groups.length} totalOutstanding={filteredOutstanding} totalCollected={totals.collected} sparklines={sparklines}
        filter={activeFilter} searchQuery={searchQuery} onSearchChange={(q) => { setSearchQuery(q); setPage(1); }} sort={urlState.sort} page={currentPage} pageSize={pageSize}
        selected={selected} selectedRows={selectedRows} loading={listBusy || pending || paymentSaving || detailGeneratePending} error={listError}
        searchAssist={searchAssist} onAcceptSuggestion={(query) => { setSearchQuery(query); lastUrlQuery.current = query; updateUrl({ q: query }); setPage(1); }}
        caps={rowActionCaps} handlers={rowActionHandlers} bulk={bulkActions}
        holdForDialog={Boolean(deferList && detailId && detail && listBusy && !listError)}
        onUrl={(values) => {
          if (Object.hasOwn(values, "q")) {
            const nextQ = values.q ?? "";
            setSearchQuery(nextQ);
            lastUrlQuery.current = nextQ;
          }
          updateUrl(values);
          setPage(1);
        }}
        onReset={() => { setSearchQuery(""); lastUrlQuery.current = ""; updateUrl({ open: "1", q: null, status: null, partyType: null, partyId: null, overdue: null, ageing: null, dueFrom: null, dueTo: null, company: null, sort: null }); setPage(1); }}
        onRetry={() => { setPartyListLoading(true); void load({ fresh: true, reason: "retry" }); }} onAdd={openAddForm}
        onPage={setPage} onPageSize={(value) => { setPageSize(value); setPage(1); }}
        onSelectPage={(checked) => setSelected((previous) => {
          const next = new Set(previous);
          visible.forEach((row) => { if (checked) next.add(row.id); else next.delete(row.id); });
          return next;
        })}
        onOpenInvoice={openInvoicePreview}
        onExport={(scope) => void exportList(scope)}
        exporting={exporting}
        onDeleteRequest={requestBulkDelete}
        standardGranted={standardGranted}
        billGranted={billGranted}
        rentalGranted={rentalGranted}
        backupGranted={backupGranted}
      />

      <ErpFormDialog
        open={formOpen}
        onOpenChange={(open) => { if (!saveLock.current) setFormOpen(open); }}
        title={form.id ? "Edit receivable" : "Add receivable"}
        dir="ltr"
        size="lg"
        busy={pending}
        submitFormId="receivable-editor-form"
        submitIcon={form.id ? <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" /> : <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />}
        submitLabel={form.id ? "Save changes" : "Add receivable"}
        footerStart={<>Fields marked <span className="font-semibold text-[#9a3412] dark:text-orange-300">Required</span> are needed to save.</>}
        aside={
          <div className="flex flex-col gap-5 md:contents" onBlurCapture={trackTouched}>
            <ErpAsideIdentity
              name={form.partyName.trim() || (form.id ? "Receivable" : "New receivable")}
              phone={form.contactPhone}
              sub={partyTypeOptions.find((option) => option.value === form.partyType)?.label}
            />
            {formBills.length > 1 ? <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-white/80">Bills for this client ({formBills.length})</p>
              <ul className="space-y-1">
                {formBills.map((bill) => {
                  const current = bill.id === form.id;
                  return <li key={bill.id}>
                    <button
                      type="button"
                      disabled={current}
                      aria-current={current ? "true" : undefined}
                      onClick={() => switchFormBill(bill)}
                      className={cn("flex w-full min-h-11 items-center justify-between gap-3 rounded-lg px-2 text-left text-[13px] text-white/85 hover:bg-white/10 disabled:cursor-default", current && "bg-white/15 text-white")}
                    >
                      <span className="min-w-0 truncate">{bill.description || bill.referenceNo}</span>
                      <span className="shrink-0 tabular-nums">{pkr(bill.amountTotal)}</span>
                    </button>
                  </li>;
                })}
              </ul>
            </div> : null}
            <div data-receivable-field="amountTotal">
              <label htmlFor="receivable-amount-total" className={cn(ERP_ASIDE_LABEL, "flex items-center gap-1.5")}>Amount<span className="text-xs font-semibold text-[#ffd479]">Required</span></label>
              <div className="flex items-baseline gap-2.5 border-b-2 border-white/35 pb-2 focus-within:border-[var(--color-lime)]">
                <span className="text-base font-semibold text-white/80">PKR</span>
                <div className="min-w-0 flex-1 [&_input]:h-auto [&_input]:min-h-0 [&_input]:rounded-none [&_input]:border-0 [&_input]:bg-transparent [&_input]:p-0 [&_input]:text-[34px] [&_input]:font-semibold [&_input]:tracking-tight [&_input]:text-white [&_input]:shadow-none [&_input]:ring-0 [&_input]:placeholder:text-white/45 [&_input]:focus-visible:ring-0 dark:[&_input]:bg-transparent">
                  <CatalogDecimalInput
                    id="receivable-amount-total"
                    label="Amount (PKR)"
                    value={form.amountTotal}
                    blankWhenZero
                    invalid={Boolean(fieldIssue("amountTotal"))}
                    describedBy={fieldIssue("amountTotal") ? "receivable-error-amountTotal" : undefined}
                    onChange={(amountTotal) => setForm((f) => ({ ...f, amountTotal }))}
                  />
                </div>
              </div>
              {fieldIssue("amountTotal") ? <span id="receivable-error-amountTotal" role="alert" className="mt-2 block text-xs font-medium text-[#ffb4a8]">{fieldIssue("amountTotal")}</span> : null}
            </div>
            <div data-receivable-field="previousBalance">
              <PreviousBalanceEditor
                hasPrevious={form.hasPrevious}
                onHasPreviousChange={(hasPrevious) => setForm((f) => ({ ...f, hasPrevious }))}
                rows={form.previousBalanceRows}
                onRowsChange={(previousBalanceRows) => setForm((f) => ({ ...f, previousBalanceRows }))}
                referenceMonth={formPreviousBalanceRefMonth}
                error={fieldIssue("previousBalance")}
                labelId="receivable-previous-balance-label"
                serviceSuggestions={services}
              />
              {form.hasPrevious ? (
                <p className="mt-2 text-xs leading-snug text-white/75">
                  Invoice total: PKR {formatGroupedAmount(String((Number(form.amountTotal) || 0) + formPreviousBalanceTotal))}
                </p>
              ) : null}
            </div>
            <ErpAsideSection title="Due in">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Due in">
                {[7, 15, 30].map((days) => (
                  <ErpAsideChip
                    key={days}
                    active={form.dueDate === addDaysIso(form.invoiceDate || businessDateIso(), days)}
                    onClick={() => setForm((f) => ({ ...f, dueDate: addDaysIso(f.invoiceDate || businessDateIso(), days) }))}
                  >
                    {days} days
                  </ErpAsideChip>
                ))}
              </div>
            </ErpAsideSection>
            <ErpAsideFooter>
              <div className="flex flex-col gap-2.5 border-t border-white/20 pt-3">
                <ErpAsideRow label="Invoice date" value={form.invoiceDate ? collectionsDisplayDate(form.invoiceDate) : "—"} />
                <ErpAsideRow label="Due date" value={form.dueDate ? collectionsDisplayDate(form.dueDate) : "—"} />
              </div>
            </ErpAsideFooter>
          </div>
        }
      >
        <form id="receivable-editor-form" noValidate onSubmit={(event) => { event.preventDefault(); void submitForm(); }} onBlurCapture={trackTouched} className="flex flex-col gap-5">
          <div role="group" aria-labelledby="receivable-party-type">
            <span id="receivable-party-type" className={ERP_FORM_LABEL}>Party type</span>
            {partyTypeOptions.length <= 3 ? (
              <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${partyTypeOptions.length}, minmax(0, 1fr))` }}>
                {partyTypeOptions.map((option) => {
                  const active = form.partyType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setForm((f) => ({ ...f, partyType: option.value }))}
                      className={cn("flex h-[52px] items-center justify-center rounded-[14px] border px-3 text-sm font-semibold transition-colors", ERP_FORM_FOCUS_RING, active ? cn("text-[var(--color-forest)] dark:text-foreground", ERP_FORM_CHOICE_ON) : ERP_FORM_CHOICE_OFF)}
                    >
                      <span className="truncate">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <ErpDropdown value={form.partyType} options={partyTypeOptions} onChange={(v) => setForm((f) => ({ ...f, partyType: v }))} matchTriggerWidth aria-label="Party type" className={cn(ITEM_CONTROL, "min-h-12 rounded-[14px]")} />
            )}
          </div>
          <div data-receivable-field="partyName">
            <label htmlFor="receivable-party-name" className={RECEIVABLE_LABEL}>Party name<RequiredTag /></label>
            <CollectionClientCombobox
              id="receivable-party-name"
              aria-required
              aria-invalid={Boolean(fieldIssue("partyName"))}
              aria-describedby={fieldIssue("partyName") ? "receivable-error-partyName" : undefined}
              className={RECEIVABLE_FIELD}
              placeholder="Search Maintain clients or type a new name"
              value={form.partyName}
              selectedPartyId={form.partyId}
              onValueChange={(partyName) => setForm((f) => ({ ...f, partyName, partyId: null }))}
              onSelectParty={(party: PartyRecord) => {
                const rawTax = party.ntn || party.cnic;
                const nextTaxId = rawTax
                  ? /[A-Za-z]/.test(rawTax)
                    ? rawTax
                    : formatNtnOrCnicInputAsYouType(rawTax)
                  : "";
                setForm((f) => ({
                  ...f,
                  partyId: party.id,
                  partyName: party.name,
                  contactPhone: party.phone ? formatDisplayPhone(party.phone) : f.contactPhone,
                  contactEmail: party.email || f.contactEmail,
                  contactName: party.contactName || f.contactName,
                  taxId: nextTaxId || f.taxId,
                }));
              }}
            />
            <FieldError id="receivable-error-partyName" message={fieldIssue("partyName")} />
          </div>
          <div>
            <label htmlFor="receivable-contact-name" className={RECEIVABLE_LABEL}>Contact person<OptionalTag /></label>
            <Input id="receivable-contact-name" className={RECEIVABLE_FIELD} autoComplete="off" placeholder="e.g. Mr. ABC" value={form.contactName} onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))} />
            <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">Printed as “Attention: …” on the invoice.</p>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <div data-receivable-field="contactPhone">
              <label htmlFor="receivable-whatsapp" className={RECEIVABLE_LABEL}>WhatsApp phone<RequiredTag /></label>
              <Input
                id="receivable-whatsapp"
                className={cn(RECEIVABLE_FIELD, "tabular-nums")}
                inputMode="tel"
                autoComplete="tel"
                placeholder="0300 1234567"
                aria-required
                aria-invalid={Boolean(fieldIssue("contactPhone"))}
                aria-describedby={fieldIssue("contactPhone") ? "receivable-error-contactPhone" : undefined}
                value={form.contactPhone}
                onChange={(e) => setForm((f) => ({ ...f, contactPhone: formatPhoneInputAsYouType(e.target.value) }))}
              />
              <FieldError id="receivable-error-contactPhone" message={fieldIssue("contactPhone")} />
              {fieldIssue("contactPhone") ? null : <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">Reminders and invoices go to this number.</p>}
            </div>
            <div>
              <label htmlFor="receivable-email" className={RECEIVABLE_LABEL}>Contact email<OptionalTag /></label>
              <Input id="receivable-email" className={RECEIVABLE_FIELD} type="email" inputMode="email" autoComplete="email" placeholder="name@example.com" value={form.contactEmail} onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <div data-receivable-field="taxId">
              <label htmlFor="receivable-tax-id" className={RECEIVABLE_LABEL}>CNIC or NTN<OptionalTag /></label>
              <Input
                id="receivable-tax-id"
                className={cn(RECEIVABLE_FIELD, "tabular-nums")}
                inputMode="numeric"
                autoComplete="off"
                placeholder="13-digit CNIC or 7-digit NTN"
                aria-invalid={Boolean(fieldIssue("taxId"))}
                aria-describedby={fieldIssue("taxId") ? "receivable-error-taxId" : undefined}
                value={form.taxId}
                onChange={(e) => setForm((f) => ({ ...f, taxId: formatNtnOrCnicInputAsYouType(e.target.value) }))}
              />
              <FieldError id="receivable-error-taxId" message={fieldIssue("taxId")} />
            </div>
            <div>
              <span id="receivable-parent-label" className={RECEIVABLE_LABEL}>Parent group<OptionalTag /></span>
              <ErpDropdown
                aria-label="Parent group"
                value={form.parentId}
                options={[{ value: "", label: "No parent" }, ...parents.map((parent) => ({ value: parent.id, label: parent.name }))]}
                onChange={(parentId) => setForm((current) => ({ ...current, parentId }))}
                matchTriggerWidth
                className={cn(ITEM_CONTROL, "min-h-12 rounded-[14px]")}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <div data-receivable-field="invoiceDate">
              <label htmlFor="receivable-invoice-date" className={RECEIVABLE_LABEL}>Date of invoice<RequiredTag /></label>
              <DatePickerField
                aria-invalid={Boolean(fieldIssue("invoiceDate"))}
                aria-describedby={fieldIssue("invoiceDate") ? "receivable-error-invoiceDate" : undefined}
                id="receivable-invoice-date"
                value={form.invoiceDate}
                onChange={(invoiceDate) => setForm((f) => ({ ...f, invoiceDate }))}
                futureYears={1}
                className="h-12 min-h-12 rounded-[14px] bg-[var(--color-field)] px-3.5 text-[15px] font-medium"
              />
              <FieldError id="receivable-error-invoiceDate" message={fieldIssue("invoiceDate")} />
            </div>
            <div data-receivable-field="dueDate">
              <label htmlFor="receivable-due-date" className={RECEIVABLE_LABEL}>Due date<RequiredTag /></label>
              <DatePickerField
                aria-invalid={Boolean(fieldIssue("dueDate"))}
                aria-describedby={fieldIssue("dueDate") ? "receivable-error-dueDate" : undefined}
                id="receivable-due-date"
                value={form.dueDate}
                onChange={(dueDate) => setForm((f) => ({ ...f, dueDate }))}
                futureYears={10}
                className="h-12 min-h-12 rounded-[14px] bg-[var(--color-field)] px-3.5 text-[15px] font-medium"
              />
              <FieldError id="receivable-error-dueDate" message={fieldIssue("dueDate")} />
            </div>
          </div>
          <div data-receivable-field="description" className="relative">
            <label htmlFor="receivable-service" className={RECEIVABLE_LABEL}>Service provided<RequiredTag /></label>
            <ServiceChipPicker
              inputId="receivable-service"
              selected={splitServiceNames(form.description)}
              onChange={(next) => setForm((f) => ({ ...f, description: next.join(", ") }))}
              suggestions={services}
              allowCommas={false}
              invalid={Boolean(fieldIssue("description"))}
              describedBy={fieldIssue("description") ? "receivable-error-description" : undefined}
              emptyHint="Type a service name and press Enter."
            />
            <FieldError id="receivable-error-description" message={fieldIssue("description")} />
            {fieldIssue("description") ? null : <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">Printed on the collection invoice.</p>}
          </div>
          <div className="flex items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Bill every month?</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">Set it up as a recurring plan. It generates, sends and tracks each month&apos;s invoice.</p>
            </div>
            <button type="button" onClick={openRecurringPlanFromForm} className="shrink-0 rounded-xl border border-border px-3 py-2 text-xs font-semibold hover:bg-muted">Recurring invoicing</button>
          </div>
        </form>
      </ErpFormDialog>

      {detailId && !detail ? <ReceivableDetailSkeleton onClose={closeDetail} /> : null}
      {detailId && detail ? <ReceivableDetailDialog
        returnFocus={detailOpener} detail={detail} requestedInvoiceId={detailSelectedInvoiceId} onClose={closeDetail}
        canGenerate={canGenerate && !searchAssist} canManage={canManage && !searchAssist} canSend={canSend && !searchAssist} canRemind={canRemind && !searchAssist} canConfirmPayment={canConfirmPayment && !searchAssist} canViewClients={canViewClients}
        templates={invoiceTemplates} templatesLoading={templatesLoading} templateId={detailTemplateId} onTemplate={setDetailTemplateId}
        generating={detailGeneratePending} onGenerate={() => void generateInvoiceFromDetail()}
        onSend={openSendFromDetail} onPayment={(row) => setPaymentTargets([row])} onEdit={openEdit}
        selectedBillId={detailId} clientBills={billsOf(detailId ?? "")} onOpenBill={(id) => void switchDetailBill(id)}
        groupByType={receivableBillColumns({ standardGranted, billGranted, rentalGranted, backupGranted }).length > 1}
      /> : null}

      <ConfirmPaymentDialog
        open={paymentTargets.length > 0}
        onOpenChange={(o) => !o && setPaymentTargets([])}
        targets={paymentTargets.map((t) => ({
          id: t.id,
          referenceNo: t.referenceNo,
          partyName: t.partyName,
          outstanding: t.outstanding,
          phone: t.contactPhone,
        }))}
        pending={paymentSaving}
        variant="workspace"
        allowSettlement={settlementAllowed}
        onConfirm={async (input) => {
          if (paymentLock.current) return;
          paymentLock.current = true;
          setPaymentSaving(true);
          try {
            const res = await bulkMarkPaid(input);
            if (res.ok) {
              toast.success(res.message);
              setPaymentTargets([]);
              setSelected(new Set());
              await refresh();
              await reloadDetail();
            } else toast.error(res.message);
          } catch { toast.error("Could not record payment. Your entries are still here."); }
          finally { paymentLock.current = false; setPaymentSaving(false); }
        }}
      />

      <ReceivableMissingDetailsDialog target={missingTarget} onOpenChange={(open) => !open && setMissingTarget(null)} onSaved={() => void refresh()} />
      <AddToRecurringDialog
        open={recurringTargets.length > 0}
        onOpenChange={(o) => !o && setRecurringTargets([])}
        targets={recurringTargets}
        today={businessDateIso()}
        suggestions={services}
        onDone={async () => {
          setSelected(new Set());
          await refresh();
        }}
      />
      <GenerateInvoiceDialog
        variant="workspace"
        open={generateIds.length > 0}
        onOpenChange={(o) => !o && setGenerateIds([])}
        receivableIds={generateIds}
        preferredTemplateId={(() => {
          const typeId = rows.find((row) => row.id === generateIds[0])?.sourceInvoiceTemplateId ?? STANDARD_INVOICE_TEMPLATE_ID;
          return billTypeDefaults[typeId] ?? BUILTIN_BILL_TYPE_TEMPLATES[typeId];
        })()}
        selection={rows.filter((row) => generateIds.includes(row.id)).map((row) => ({ id: row.id, referenceNo: row.referenceNo, partyName: row.partyName, outstanding: row.outstanding }))}
        onDone={async () => {
          setGenerateIds([]);
          await refresh();
          await reloadDetail();
        }}
      />

      <SendInvoiceDialog
        variant="workspace"
        open={Boolean(sendTarget)}
        onOpenChange={(o) => !o && setSendTarget(null)}
        target={sendTarget}
        onDone={async () => {
          await refresh();
          await reloadDetail();
        }}
      />

      <ConfirmDialog
        open={Boolean(bulkDelete)}
        onOpenChange={(open) => { if (!open && !bulkDeleteLock.current) setBulkDelete(null); }}
        title={`Delete ${bulkDelete?.count.toLocaleString("en-PK") ?? ""} receivable${bulkDelete?.count === 1 ? "" : "s"}?`}
        description={`${bulkDelete?.scope === "selected" ? "The selected receivables" : "Every receivable matching the current filters"} will be removed from the active list. Linked invoices are kept. This cannot be undone from the list.`}
        confirmLabel={bulkDeleting ? "Deleting…" : `Delete ${bulkDelete?.count.toLocaleString("en-PK") ?? ""}`}
        confirmVariant="destructive"
        pending={bulkDeleting}
        dir="ltr"
        lang="en"
        onConfirm={runBulkDelete}
      />

      <ConfirmDialog
        open={deleteIds.length > 0}
        onOpenChange={(open) => { if (!open && !mutationLock.current) setDeleteIds([]); }}
        title={deleteIds.length > 1
          ? `Delete ${deleteIds.length} bills for ${rows.find((row) => row.id === deleteIds[0])?.partyName ?? "this client"}?`
          : `Delete ${rows.find((row) => row.id === deleteIds[0])?.partyName ?? "receivable"}?`}
        description="The record will be removed from the active list. Void any linked invoices first if needed."
        confirmLabel={pending ? "Deleting…" : "Delete receivable"}
        confirmVariant="destructive"
        pending={pending}
        dir="ltr"
        lang="en"
        onConfirm={() => {
          if (!deleteIds.length || mutationLock.current) return;
          const ids = deleteIds;
          mutationLock.current = true;
          startTransition(async () => {
            try {
              const deleted: string[] = [];
              let failure = "";
              for (const id of ids) {
                const result = await deleteReceivable(id);
                if (result.ok) deleted.push(id);
                else { failure = result.message; break; }
              }
              if (deleted.length) {
                toast.success(deleted.length === 1 ? "Receivable deleted." : `${deleted.length} bills deleted.`);
                setSelected((previous) => { const next = new Set(previous); deleted.forEach((id) => next.delete(id)); return next; });
              }
              if (failure) toast.error(failure);
              setDeleteIds([]);
              if (deleted.length) await refresh();
            } catch { toast.error("Could not delete this receivable. Please try again."); }
            finally { mutationLock.current = false; }
          });
        }}
      />

      {writeoff ? (
        <Dialog open onOpenChange={(open) => { if (!open && !mutationLock.current) setWriteoff(null); }}>
          <DialogContent closeButtonClassName="max-md:min-h-11 max-md:min-w-11" dir="ltr" lang="en" className={cn("flex flex-col gap-0 overflow-hidden rounded-[var(--radius-card)] p-0 sm:max-w-lg", MOBILE_DIALOG)}>
            <DialogHeader className={RECEIVABLE_DIALOG_HEADER}>
              <DialogTitle>Mark disputed</DialogTitle>
            </DialogHeader>
            <div className="min-h-0 flex-1 px-5 py-5"><label className="space-y-2 text-xs font-medium text-muted-foreground">Reason (required)<Input value={writeoffReason} onChange={(e) => setWriteoffReason(e.target.value)} className="min-h-11 rounded-xl" /></label></div>
            <DialogFooter className={RECEIVABLE_DIALOG_FOOTER}>
              <Button variant="outline" disabled={pending} onClick={() => setWriteoff(null)}>Cancel</Button>
              <Button
                disabled={pending || !writeoffReason.trim()}
                onClick={() => {
                  if (mutationLock.current) return;
                  mutationLock.current = true;
                  startTransition(async () => {
                    try {
                    let failure = "";
                    let done = 0;
                    for (const id of writeoff.ids) {
                      const res = await transitionReceivable({ id, to: writeoff.to, reason: writeoffReason.trim() });
                      if (res.ok) done += 1;
                      else { failure = res.message; break; }
                    }
                    if (done) {
                      toast.success(done === 1 ? "Receivable marked disputed." : `${done} bills marked disputed.`);
                      setWriteoff(null);
                      setWriteoffReason("");
                      await refresh();
                      await reloadDetail();
                    }
                    if (failure) toast.error(failure);
                    } catch { toast.error("Could not update this receivable. Your reason is still here."); }
                    finally { mutationLock.current = false; }
                  });
                }}
              >
                Confirm
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
