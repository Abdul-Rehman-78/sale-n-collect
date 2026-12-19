"use client";

import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ChevronDown, Inbox, Pencil, Trash2 } from "lucide-react";
import { deleteParties } from "@/actions/parties";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useDragSelect } from "@/components/collections/use-drag-select";
import {
  COLLECTIONS_ROW_FOCUS,
  COLLECTIONS_SELECTION_CLEAR_BTN,
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TOOLBAR_BTN,
  COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsSelectionBar,
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  CollectionsTablePagination,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  SelectPop,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { PLATFORM_DEFAULT_PAGE_SIZE } from "@/components/platform/platform-list-toolbar";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import { PartyEditDialog, type EditablePartyRow } from "@/components/maintain/party-edit-dialog";
import { PartyContactListCell } from "@/components/maintain/party-contact-list-cell";
import { PartyAvatar } from "@/components/collections/party-avatar";
import {
  FilterChip,
  type PartyCollectionsSummary,
  type PartyFilter,
} from "@/components/maintain/party-workspace-shared";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { partyTaxDisplay } from "@/lib/format";
import { partyIssues, partyIssueSummary } from "@/lib/party-readiness";
import { cn } from "@/lib/utils";

type PartyField = { name: string; label: string };

/** Columns that hold codes or numbers: keep them on one line so they don't break mid-number. */
const NO_WRAP_FIELDS = new Set(["ntn", "cnic", "strn", "registrationType", "province", "houseNo", "monthlyRent"]);

/** Optional columns are hidden until ticked in the Columns menu. */
const OPTIONAL_FIELDS = [
  "nameUr",
  "contactName",
  "cnic",
  "strn",
  "email",
  "meterNo",
  "monthlyRent",
] as const;
type OptionalField = (typeof OPTIONAL_FIELDS)[number];

/** Optional columns the directory adds on top of the form fields. Client-only and rental-only ones are filtered in the table. */
const EXTRA_OPTIONAL_FIELDS: PartyField[] = [
  { name: "email", label: "Email" },
  { name: "meterNo", label: "Meter no./phase" },
  { name: "monthlyRent", label: "Monthly rent" },
];

/** Phone shows under the name, so it has no column of its own. */
const HIDDEN_COLUMNS = new Set(["phone"]);

function formatMonthlyRentCell(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "";
  const n = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, "").trim());
  if (!Number.isFinite(n) || n <= 0) return "";
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function formatCellValue(fieldName: string, raw: unknown): string {
  if (fieldName === "monthlyRent") {
    return formatMonthlyRentCell(raw);
  }
  const text = String(raw ?? "");
  if (fieldName === "ntn" || fieldName === "cnic" || fieldName === "strn") {
    return partyTaxDisplay(fieldName, text);
  }
  return text;
}

/**
 * Directory of customers or vendors using the shared Collections table shell
 * (sticky toolbar + connected table body + sweep-in selection highlight + bottom pagination),
 * with a Record-Payment-style modal when clicking a client/vendor name.
 */
export function PartyListTable({
  fields,
  rows: serverRows,
  kind,
  label,
  canEdit = false,
  canDelete = false,
  initialActiveId,
  collectionsSummaryByParty,
  canViewCollections = false,
  rentalBillEnabled = false,
  utilityBillEnabled = false,
  filter,
  onFilterChange,
  tabs,
}: {
  fields: PartyField[];
  rows: Record<string, unknown>[];
  kind: "customer" | "vendor";
  label: string;
  canEdit?: boolean;
  canDelete?: boolean;
  initialActiveId?: string | null;
  collectionsSummaryByParty?: Record<string, PartyCollectionsSummary>;
  canViewCollections?: boolean;
  rentalBillEnabled?: boolean;
  utilityBillEnabled?: boolean;
  filter: PartyFilter;
  onFilterChange: (filter: PartyFilter) => void;
  /** The Directory | Quick add switch, drawn at the top of the sticky toolbar. */
  tabs: ReactNode;
}) {
  // Saved records are shown at once, so reopening a client never waits on the server refresh.
  const [saved, setSaved] = useState<Record<string, Record<string, unknown>>>({});
  const rows = useMemo(
    () => serverRows.map((row) => (saved[String(row.id)] ? { ...row, ...saved[String(row.id)] } : row)),
    [serverRows, saved],
  );
  const [editing, setEditing] = useState<EditablePartyRow | null>(() => {
    if (!initialActiveId) return null;
    const match = serverRows.find((row) => String(row.id) === initialActiveId);
    return match ? (match as EditablePartyRow) : null;
  });
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [pageSizeValue, setPageSizeValue] = useState<string>(PLATFORM_DEFAULT_PAGE_SIZE);
  const pageSize = Math.max(1, Number(pageSizeValue) || 25);
  const [page, setPage] = useState<number>(() => {
    if (!initialActiveId) return 1;
    const index = serverRows.findIndex((row) => String(row.id) === initialActiveId);
    return index >= 0 ? Math.floor(index / Number(PLATFORM_DEFAULT_PAGE_SIZE)) + 1 : 1;
  });
  const [prevResetKey, setPrevResetKey] = useState(() => `${filter}:${deferredQuery}`);
  const resetKey = `${filter}:${deferredQuery}`;
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    if (page !== 1) setPage(1);
  }
  /** Ids waiting for the delete confirmation card, plus the label shown in it. */
  const [pendingDelete, setPendingDelete] = useState<{ ids: string[]; label: string } | null>(null);

  function askDelete(row: Record<string, unknown>) {
    setPendingDelete({ ids: [String(row.id)], label: String(row.name ?? "this record") });
  }
  // Every optional column is shown by default; the Columns menu can hide any of them.
  const [optionalOn, setOptionalOn] = useState<Record<OptionalField, boolean>>({
    nameUr: true,
    contactName: true,
    cnic: true,
    strn: true,
    email: true,
    meterNo: true,
    monthlyRent: true,
  });
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const allFields = useMemo(() => {
    const extras = EXTRA_OPTIONAL_FIELDS.filter(
      (extra) =>
        !fields.some((field) => field.name === extra.name) &&
        (extra.name !== "meterNo" || kind === "customer") &&
        (extra.name !== "monthlyRent" || (kind === "customer" && rentalBillEnabled)),
    );
    return [...fields, ...extras];
  }, [fields, kind, rentalBillEnabled]);
  const optionalFields = allFields.filter((field): field is PartyField & { name: OptionalField } =>
    (OPTIONAL_FIELDS as readonly string[]).includes(field.name),
  );
  const visible = allFields.filter(
    (field) =>
      !HIDDEN_COLUMNS.has(field.name) &&
      (!(OPTIONAL_FIELDS as readonly string[]).includes(field.name) || optionalOn[field.name as OptionalField]),
  );

  const counts = useMemo(() => {
    let registered = 0;
    let unregistered = 0;
    let fix = 0;
    for (const row of rows) {
      if (String(row.registrationType ?? "Registered") === "Unregistered") unregistered += 1;
      else registered += 1;
      if (partyIssues(row).length > 0) fix += 1;
    }
    return { all: rows.length, registered, unregistered, fix };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase();
    return rows.filter((row) => {
      const type = String(row.registrationType ?? "Registered");
      if (filter === "registered" && type === "Unregistered") return false;
      if (filter === "unregistered" && type !== "Unregistered") return false;
      if (filter === "fix" && partyIssues(row).length === 0) return false;
      if (!needle) return true;
      if (String(row.email ?? "").toLowerCase().includes(needle)) return true;
      return fields.some((field) => {
        const val = String(row[field.name] ?? "").toLowerCase();
        if (val.includes(needle)) return true;
        if (field.name === "ntn" || field.name === "cnic" || field.name === "strn") {
          return formatCellValue(field.name, row[field.name]).toLowerCase().includes(needle);
        }
        return false;
      });
    });
  }, [deferredQuery, fields, filter, rows]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = useMemo(
    () => filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRows, pageSize, safePage],
  );

  const rowIds = useMemo(() => rows.map((row) => String(row.id)), [rows]);
  const pageRowIds = useMemo(() => pageRows.map((row) => String(row.id)), [pageRows]);
  // Press a row's checkbox and drag up or down to paint the selection across rows (desktop mouse).
  const { dragging, bindCheckboxCell, consumeClick } = useDragSelect({
    orderedIds: pageRowIds,
    isSelected: (id) => selected.has(id),
    onApply: (updates) =>
      setSelected((prev) => {
        const next = new Set(prev);
        for (const [id, on] of updates) {
          if (on) next.add(id);
          else next.delete(id);
        }
        return next;
      }),
    enabled: true,
  });
  const selectedCount = rowIds.filter((id) => selected.has(id)).length;
  const pageSelectedCount = pageRowIds.filter((id) => selected.has(id)).length;

  function askBulkDelete() {
    const ids = rowIds.filter((id) => selected.has(id));
    if (ids.length === 0) return;
    setPendingDelete({ ids, label: "" });
  }

  async function runDelete(ids: string[]) {
    setDeleting(true);
    const result = await deleteParties(ids, kind);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }

    const { deletedIds, failed } = result;
    if (deletedIds.length > 0) {
      toast.success(deletedIds.length === 1 ? "Record deleted" : `${deletedIds.length} deleted`);
    }
    if (failed.length > 0) {
      const firstMessage = failed[0]?.message;
      toast.error(`${failed.length} kept. ${firstMessage ?? "Could not delete."}`);
    }
    const deletedSet = new Set(deletedIds);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of deletedSet) next.delete(id);
      return next;
    });
    if (deletedIds.length > 0) router.refresh();
  }

  const deleteNoun = kind === "customer" ? "client" : "vendor";
  const deleteTitle = pendingDelete
    ? pendingDelete.label
      ? `Delete ${pendingDelete.label}?`
      : `Delete ${pendingDelete.ids.length} selected ${pendingDelete.ids.length === 1 ? deleteNoun : `${deleteNoun}s`}?`
    : "";
  const allSelected = pageRowIds.length > 0 && pageSelectedCount === pageRowIds.length;
  const someSelected = pageSelectedCount > 0 && !allSelected;

  function toggleOptional(name: OptionalField) {
    setOptionalOn((prev) => ({ ...prev, [name]: !prev[name] }));
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of pageRowIds) next.delete(id);
      } else {
        for (const id of pageRowIds) next.add(id);
      }
      return next;
    });
  }

  function openRow(row: Record<string, unknown>) {
    setEditing(row as EditablePartyRow);
  }

  function emptyCopy() {
    return rows.length === 0
      ? "No records yet. Use Quick add to create some."
      : "Nothing matches that filter yet.";
  }

  const noun = label.toLowerCase();
  const chips: { id: PartyFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "registered", label: "Registered", count: counts.registered },
    { id: "unregistered", label: "Unregistered", count: counts.unregistered },
    { id: "fix", label: "Needs attention", count: counts.fix },
  ];

  return (
    <section className="min-w-0" aria-label={`${label} directory`}>
      <CollectionsTableStickyBar>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {tabs}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
              <PlatformSearchField
                value={query}
                onChange={setQuery}
                placeholder={rentalBillEnabled ? "Search name, property no., NTN, phone" : "Search name, NTN, phone"}
                aria-label={`Search ${noun}`}
                inputClassName={cn(COLLECTIONS_TOOLBAR_SEARCH_INPUT, "focus-visible:ring-0")}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <FilterChip
                  key={chip.id}
                  label={chip.label}
                  count={chip.count}
                  on={filter === chip.id}
                  onClick={() => onFilterChange(chip.id)}
                />
              ))}
            </div>
            {optionalFields.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button type="button" variant="outline" className={cn(COLLECTIONS_TOOLBAR_BTN, "ml-auto gap-1.5")} />
                  }
                >
                  Columns
                  <ChevronDown className="size-3.5" aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Optional columns</DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  {optionalFields.map((field) => (
                    <DropdownMenuCheckboxItem
                      key={field.name}
                      checked={optionalOn[field.name]}
                      closeOnClick={false}
                      onCheckedChange={() => toggleOptional(field.name)}
                    >
                      {field.label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>

        {selectedCount > 0 ? (
          <CollectionsSelectionBar
            className="flex flex-wrap items-center justify-between gap-2.5"
            aria-label="Actions for selected records"
          >
            <div className="flex items-baseline gap-2.5 ps-1">
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {selectedCount.toLocaleString("en-PK")} selected
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                className={COLLECTIONS_SELECTION_CLEAR_BTN}
                onClick={() => setSelected(new Set())}
              >
                Clear
              </Button>
              {canDelete ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  aria-busy={deleting}
                  className={COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN}
                  onClick={askBulkDelete}
                >
                  <Trash2 className="size-4" aria-hidden />
                  {deleting ? "Deleting…" : "Delete"}
                </Button>
              ) : null}
            </div>
          </CollectionsSelectionBar>
        ) : null}
      </CollectionsTableStickyBar>

      {pageRows.length === 0 ? (
        <CollectionsTableStateBox className="flex flex-col items-center gap-3 px-5 py-14 text-center">
          <Inbox className="size-7 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <p className="font-medium">{rows.length === 0 ? `No ${noun} yet` : `No matching ${noun}`}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{emptyCopy()}</p>
          {filter !== "all" || query ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-xl"
              onClick={() => {
                setQuery("");
                onFilterChange("all");
              }}
            >
              Reset filters
            </Button>
          ) : null}
        </CollectionsTableStateBox>
      ) : (
        <>
          {/* Desktop table (md+) */}
          <CollectionsTableBodyShell dragging={dragging} minWidth={850} ariaLabel={`${label} directory`}>
            {/* Transparent header: the table's gray thead fill had square corners under the rounded toolbar. */}
            <thead className="!bg-transparent">
              <tr>
                <th scope="col" className={COLLECTIONS_TABLE_CHECK_HEAD}>
                  <Checkbox
                    checked={allSelected}
                    indeterminate={someSelected}
                    disabled={pageRowIds.length === 0}
                    aria-label="Select all records on this page"
                    onCheckedChange={toggleAll}
                  />
                </th>
                {visible.map((field) => (
                  <th
                    key={field.name}
                    scope="col"
                    className={cn(
                      COLLECTIONS_TABLE_HEAD,
                      field.name === "name" && "min-w-52",
                      field.name === "monthlyRent" && "text-right",
                    )}
                  >
                    {field.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => {
                const id = String(row.id);
                const isSelected = selected.has(id);
                const inlineIssues = partyIssues(row).filter(
                  (issue) => issue !== "province" && issue !== "address",
                );
                const name = String(row.name ?? "");
                const isRegistered = String(row.registrationType ?? "Registered") !== "Unregistered";
                return (
                  <tr
                    key={id}
                    data-row-id={id}
                    aria-selected={isSelected}
                    className={collectionsTableRowClass(isSelected)}
                  >
                    <td className={COLLECTIONS_TABLE_CHECK_CELL} {...bindCheckboxCell(id)}>
                      <SelectPop selected={isSelected}>
                        <Checkbox
                          checked={isSelected}
                          aria-label={`Select ${name || "record"}`}
                          onCheckedChange={() => {
                            if (consumeClick()) return;
                            toggleRow(id);
                          }}
                        />
                      </SelectPop>
                    </td>
                    {visible.map((field) => {
                      const value = formatCellValue(field.name, row[field.name]);
                      if (field.name === "name") {
                        return (
                          <td key={field.name} className={cn(COLLECTIONS_TABLE_CELL, "max-w-72")}>
                            <button
                              type="button"
                              onClick={() => openRow(row)}
                              className={cn(
                                COLLECTIONS_ROW_FOCUS,
                                "flex min-h-11 w-full items-center gap-3 text-left hover:underline",
                              )}
                            >
                              <PartyAvatar name={name} phone={String(row.phone ?? "")} />
                              <span className="min-w-0 space-y-0.5">
                                <span className="line-clamp-2 block font-medium leading-5">{name}</span>
                                <span className="block whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                                  {String(row.phone || "No phone")}
                                </span>
                              </span>
                            </button>
                          </td>
                        );
                      }
                      if (field.name === "email" || field.name === "ccEmails" || field.name === "whatsapp") {
                        const extraEmails = Array.isArray(row.additionalEmails) ? (row.additionalEmails as string[]) : [];
                        const values =
                          field.name === "email"
                            ? [String(row.email ?? ""), ...extraEmails]
                            : field.name === "ccEmails"
                              ? (Array.isArray(row.ccEmails) ? (row.ccEmails as string[]) : [])
                              : [String(row.phone ?? "")];
                        return (
                          <td key={field.name} className={cn(COLLECTIONS_TABLE_CELL, "max-w-64")}>
                            <PartyContactListCell values={values} label={field.label} />
                          </td>
                        );
                      }
                      if (field.name === "registrationType") {
                        return (
                          <td key={field.name} className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                            <CollectionsStatusPill
                              label={isRegistered ? "Registered" : "Unregistered"}
                              tone={isRegistered ? "success" : "warning"}
                            />
                          </td>
                        );
                      }
                      if (field.name === "address") {
                        return (
                          <td key={field.name} className={cn(COLLECTIONS_TABLE_CELL, "min-w-[170px] max-w-[260px]")}>
                            <div className="flex flex-col gap-0.5">
                              <span className="line-clamp-2 text-[13px] leading-5 [overflow-wrap:anywhere]">
                                {value || <span className="text-muted-foreground">No address on file</span>}
                              </span>
                              {inlineIssues.length > 0 ? (
                                <span className="text-destructive inline-flex items-center gap-1 text-xs font-medium">
                                  <AlertTriangle className="size-3 shrink-0" aria-hidden />
                                  {partyIssueSummary(inlineIssues)}
                                </span>
                              ) : null}
                            </div>
                          </td>
                        );
                      }
                      const cnicFallback =
                        field.name === "ntn" && !value && Boolean(row.cnic) && !optionalOn.cnic
                          ? formatCellValue("cnic", row.cnic)
                          : "";
                      return (
                        <td
                          key={field.name}
                          dir={field.name === "nameUr" ? "auto" : undefined}
                          className={cn(
                            COLLECTIONS_TABLE_CELL,
                            field.name === "nameUr" && "min-w-[100px] max-w-[160px] [overflow-wrap:anywhere]",
                            NO_WRAP_FIELDS.has(field.name) && "whitespace-nowrap tabular-nums",
                            field.name === "monthlyRent" && "text-right font-medium",
                          )}
                        >
                          {cnicFallback ? (
                            <span className="inline-flex items-center gap-1.5">
                              <span>{cnicFallback}</span>
                              <span className="text-muted-foreground text-[11px] font-medium">CNIC</span>
                            </span>
                          ) : (
                            value || (NO_WRAP_FIELDS.has(field.name) || OPTIONAL_FIELDS.includes(field.name as OptionalField) ? "—" : "")
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </CollectionsTableBodyShell>

          {/* Mobile stacked cards (< md) */}
          <PlatformMobileCardList className="rounded-t-none border-t-0">
            {pageRows.map((row) => {
              const id = String(row.id);
              const isSelected = selected.has(id);
              const name = String(row.name ?? "");
              const isRegistered = String(row.registrationType ?? "Registered") !== "Unregistered";
              const inlineIssues = partyIssues(row).filter(
                (issue) => issue !== "province" && issue !== "address",
              );
              return (
                <article
                  key={id}
                  className={cn("space-y-3 p-4", isSelected && "bg-[var(--color-violet-soft)]/25")}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex min-h-11 items-center">
                      <Checkbox
                        checked={isSelected}
                        aria-label={`Select ${name || "record"}`}
                        onCheckedChange={() => toggleRow(id)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openRow(row)}
                      className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left")}
                    >
                      <PartyAvatar name={name} phone={String(row.phone ?? "")} />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-medium">{name}</span>
                        <span className="mt-0.5 block whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                          {String(row.phone || "No phone")}
                        </span>
                      </span>
                    </button>
                    <CollectionsStatusPill
                      label={isRegistered ? "Registered" : "Unregistered"}
                      tone={isRegistered ? "success" : "warning"}
                      className="mt-1 shrink-0"
                    />
                  </div>

                  {optionalOn.nameUr && row.nameUr ? (
                    <p dir="auto" className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                      {String(row.nameUr)}
                    </p>
                  ) : null}
                  {optionalOn.contactName && row.contactName ? (
                    <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                      Attn: {String(row.contactName)}
                    </p>
                  ) : null}
                  {inlineIssues.length > 0 ? (
                    <p className="text-destructive inline-flex items-center gap-1 text-xs font-medium">
                      <AlertTriangle className="size-3 shrink-0" aria-hidden />
                      {partyIssueSummary(inlineIssues)}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[var(--color-border-subtle)] pt-2.5 text-xs">
                    {rentalBillEnabled ? (
                      <>
                        <div>
                          <p className="text-muted-foreground text-[11px]">Monthly rent</p>
                          <p className="mt-0.5 font-medium tabular-nums">
                            {formatCellValue("monthlyRent", row.monthlyRent) || "—"}
                          </p>
                        </div>
                      </>
                    ) : null}
                    <div>
                      <p className="text-muted-foreground text-[11px]">
                        {!row.ntn && row.cnic && !optionalOn.cnic ? "CNIC" : "NTN"}
                      </p>
                      <p className="mt-0.5 tabular-nums">
                        {formatCellValue("ntn", row.ntn) ||
                          (!optionalOn.cnic && row.cnic ? formatCellValue("cnic", row.cnic) : "") ||
                          "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-[11px]">Province</p>
                      <p className="mt-0.5">{String(row.province || "—")}</p>
                    </div>
                    {optionalOn.cnic ? (
                      <div>
                        <p className="text-muted-foreground text-[11px]">CNIC</p>
                        <p className="mt-0.5 tabular-nums">{formatCellValue("cnic", row.cnic) || "—"}</p>
                      </div>
                    ) : null}
                    {optionalOn.strn ? (
                      <div>
                        <p className="text-muted-foreground text-[11px]">STRN</p>
                        <p className="mt-0.5 tabular-nums">{formatCellValue("strn", row.strn) || "—"}</p>
                      </div>
                    ) : null}
                    {optionalOn.email ? (
                      <div className="col-span-2">
                        <p className="text-muted-foreground text-[11px]">Email</p>
                        <p className="mt-0.5 [overflow-wrap:anywhere]">{String(row.email || "—")}</p>
                      </div>
                    ) : null}
                    {optionalOn.meterNo && kind === "customer" ? (
                      <div>
                        <p className="text-muted-foreground text-[11px]">Meter no.</p>
                        <p className="mt-0.5 tabular-nums">{String(row.meterNo || "—")}</p>
                      </div>
                    ) : null}
                    <div className="col-span-2">
                      <p className="text-muted-foreground text-[11px]">Address</p>
                      <p className="mt-0.5 [overflow-wrap:anywhere]">{String(row.address || "No address on file")}</p>
                    </div>
                  </div>

                  {canEdit || canDelete ? (
                    <div className="flex items-center gap-2">
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 flex-1 rounded-xl"
                          onClick={() => setEditing(row as EditablePartyRow)}
                          aria-label={`Edit ${name || "record"}`}
                        >
                          <Pencil className="size-3.5" aria-hidden />
                          Edit
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={deleting}
                          onClick={() => askDelete(row)}
                          aria-label={`Delete ${name || "record"}`}
                          className="text-destructive hover:text-destructive min-h-11 flex-1 rounded-xl"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </PlatformMobileCardList>
        </>
      )}

      {filteredRows.length > 0 ? (
        <CollectionsTablePagination
          page={safePage}
          pageSize={pageSize}
          total={filteredRows.length}
          onPage={setPage}
          onPageSize={(next) => {
            setPageSizeValue(next);
            setPage(1);
          }}
        />
      ) : null}

      <PartyEditDialog
        key={editing?.id ?? "none"}
        kind={kind}
        row={editing ? ((rows.find((r) => String(r.id) === editing.id) as EditablePartyRow | undefined) ?? editing) : null}
        canEdit={canEdit}
        canDelete={canDelete}
        onDelete={askDelete}
        collectionsSummary={editing ? collectionsSummaryByParty?.[editing.id] : undefined}
        canViewCollections={canViewCollections}
        rentalBillEnabled={rentalBillEnabled}
        utilityBillEnabled={utilityBillEnabled}
        onSaved={(party) => setSaved((prev) => ({ ...prev, [party.id]: party }))}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={deleteTitle}
        description="This cannot be undone. The record is removed from your list."
        confirmLabel="Slide to delete"
        confirmVariant="destructive"
        slideToConfirm
        pending={deleting}
        onConfirm={async () => {
          if (pendingDelete) await runDelete(pendingDelete.ids);
          setPendingDelete(null);
        }}
      />
    </section>
  );
}
