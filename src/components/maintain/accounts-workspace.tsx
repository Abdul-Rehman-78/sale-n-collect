"use client";

import { KpiSegments } from "@/components/ui/kpi";
import { useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  ChevronDown,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  applyAccountTemplate,
  createAccount,
  deleteAccount,
  importAccounts,
  updateAccount,
} from "@/actions/accounts";
import { downloadTextFile } from "@/components/import/csv-import-dialogs";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import {
  ACCOUNT_CSV_HEADERS,
  ACCOUNT_TEMPLATE_OPTIONS,
  ACCOUNT_TYPES,
  accountTypeMeta,
  isSystemAccountCode,
  orderAccounts,
  suggestAccountCode,
  validateAccountCode,
  type AccountTemplateId,
  type AccountTypeMeta,
  type ChartAccount,
} from "@/lib/accounts";
import { parseCsv } from "@/lib/csv/tabular-file";
import { cn } from "@/lib/utils";

type FilterId = "all" | AccountTypeMeta["id"];

type FormState = {
  id: string | null;
  type: AccountTypeMeta["id"];
  name: string;
  /** null = follow the suggested next free code. */
  code: string | null;
  parentId: string;
};

const BLANK_FORM: FormState = { id: null, type: "asset", name: "", code: null, parentId: "" };

const FIELD =
  "h-12 rounded-[14px] border-[var(--color-border-subtle)] bg-[var(--color-field)] px-4 text-[15px] shadow-none md:text-[15px]";
const SECTION_LABEL = "text-[13px] font-semibold text-foreground/80";

function csvCell(value: string) {
  // Spreadsheet apps run cells that start with these characters as formulas.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Chart of Accounts: type tiles that filter, one grouped list, and a side panel to add or edit an account
 * (a dialog below `lg`). With no accounts it starts from a template instead.
 */
export function AccountsWorkspace({
  accounts,
  canCreate,
  canUpdate,
  canDelete,
}: {
  accounts: ChartAccount[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<FormState>(BLANK_FORM);
  const [formError, setFormError] = useState("");
  const [formOk, setFormOk] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ChartAccount | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [startedManually, setStartedManually] = useState(false);
  const [template, setTemplate] = useState<AccountTemplateId>("trading");
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  const counts = useMemo(() => {
    const byType: Record<string, number> = {};
    for (const a of accounts) byType[a.type] = (byType[a.type] ?? 0) + 1;
    return byType;
  }, [accounts]);

  const q = query.trim().toLowerCase();
  const groups = useMemo(
    () =>
      ACCOUNT_TYPES.filter((t) => filter === "all" || filter === t.id)
        .map((meta) => {
          let rows = orderAccounts(accounts, meta.id);
          if (q) rows = rows.filter((a) => a.name.toLowerCase().includes(q) || a.code.includes(q));
          return { meta, rows };
        })
        .filter((g) => g.rows.length > 0),
    [accounts, filter, q],
  );

  const childCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of accounts) if (a.parentId) map.set(a.parentId, (map.get(a.parentId) ?? 0) + 1);
    return map;
  }, [accounts]);

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const editing = form.id ? (accounts.find((a) => a.id === form.id) ?? null) : null;
  const editingIsSystem = Boolean(editing && isSystemAccountCode(editing.code));
  const formMeta = accountTypeMeta(form.type);
  const suggested = suggestAccountCode(
    accounts.filter((a) => a.id !== form.id),
    form.type,
    form.parentId || null,
  );
  const codeValue = form.code ?? suggested;
  const canUsePanel = canCreate || canUpdate;

  function patchForm(next: Partial<FormState>) {
    setForm((current) => ({ ...current, ...next }));
    setFormError("");
    setFormOk("");
  }

  function openNew() {
    setForm(BLANK_FORM);
    setFormError("");
    setFormOk("");
    focusPanel();
  }

  function openEdit(account: ChartAccount) {
    setForm({
      id: account.id,
      type: accountTypeMeta(account.type).id,
      name: account.name,
      code: account.code,
      parentId: account.parentId ?? "",
    });
    setFormError("");
    setFormOk("");
    focusPanel();
  }

  function focusPanel() {
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      // Defer past DropdownMenu's close focus-restoration so the name input keeps focus.
      window.setTimeout(() => {
        panelRef.current?.querySelector<HTMLInputElement>("input[data-account-name]")?.focus();
      }, 40);
    } else {
      setDialogOpen(true);
    }
  }

  function submit() {
    const trimmedName = form.name.trim();
    const trimmedCode = codeValue.trim();
    if (!trimmedName) {
      setFormError("Give the account a name.");
      setFormOk("");
      return;
    }
    if (!editingIsSystem) {
      const codeError = validateAccountCode(trimmedCode, form.type);
      if (codeError) {
        setFormError(codeError);
        setFormOk("");
        return;
      }
      if (accounts.some((a) => a.code === trimmedCode && a.id !== form.id)) {
        setFormError(`Code ${trimmedCode} is already in use.`);
        setFormOk("");
        return;
      }
    }

    const payload = {
      name: trimmedName,
      code: trimmedCode,
      type: form.type,
      parentId: form.parentId || null,
    };
    const wasEditing = Boolean(form.id);
    const savedType = form.type;
    startTransition(async () => {
      const result = form.id ? await updateAccount(form.id, payload) : await createAccount(payload);
      if (!result.ok) {
        setFormError(result.message);
        setFormOk("");
        return;
      }
      setFormError("");
      setFormOk(wasEditing ? `Saved ${trimmedCode} · ${trimmedName}` : `Added ${trimmedCode} · ${trimmedName}`);
      setCollapsed((current) => ({ ...current, [savedType]: false }));
      if (filter !== "all" && filter !== savedType) {
        setFilter(savedType);
      }
      setForm(BLANK_FORM);
      setDialogOpen(false);
      toast.success(wasEditing ? "Account updated" : `Added ${trimmedCode} · ${trimmedName}`);
    });
  }

  async function confirmDelete() {
    const target = pendingDelete;
    if (!target || deleting) return;
    setDeleting(true);
    try {
      const result = await deleteAccount(target.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (form.id === target.id) setForm(BLANK_FORM);
      setFormOk("");
      setFormError("");
      toast.success(`Deleted ${target.code} · ${target.name}`);
    } finally {
      setDeleting(false);
    }
  }

  function exportCsv() {
    const lines = [
      ACCOUNT_CSV_HEADERS.join(","),
      ...accounts
        .slice()
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
        .map((a) => [a.code, a.name, a.type].map(csvCell).join(",")),
    ];
    downloadTextFile(`${lines.join("\r\n")}\r\n`, "chart-of-accounts.csv");
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseCsv(await file.text());
    if (!parsed.ok) {
      toast.error(parsed.message);
      return;
    }
    const headers = parsed.headers.map((h) => h.trim().toLowerCase());
    const col = (name: string) => headers.indexOf(name);
    if (col("code") < 0 || col("name") < 0 || col("type") < 0) {
      toast.error(`The CSV needs these columns: ${ACCOUNT_CSV_HEADERS.join(", ")}.`);
      return;
    }
    const rows = parsed.rows.map((r) => ({
      code: r[col("code")] ?? "",
      name: r[col("name")] ?? "",
      type: r[col("type")] ?? "",
    }));
    startTransition(async () => {
      const result = await importAccounts(rows);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      const skipped = result.skipped.length;
      const summary = `Imported ${result.created} account${result.created === 1 ? "" : "s"}${
        skipped ? `, skipped ${skipped} (first: line ${result.skipped[0]!.line}, ${result.skipped[0]!.reason})` : ""
      }`;
      if (result.created === 0 && skipped > 0) {
        toast.error(summary);
      } else {
        toast.success(summary);
      }
    });
  }

  function useTemplate() {
    startTransition(async () => {
      const result = await applyAccountTemplate(template);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`Added ${result.created} accounts from the template`);
    });
  }

  const csvInput = (
    <input
      ref={fileRef}
      type="file"
      accept=".csv,text/csv"
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(event) => {
        void importFile(event.target.files?.[0]);
        event.target.value = "";
      }}
    />
  );

  if (accounts.length === 0 && !startedManually) {
    return (
      <>
        {csvInput}
        <EmptyChart
          canCreate={canCreate}
          pending={pending}
          template={template}
          onTemplate={setTemplate}
          onUseTemplate={useTemplate}
          onImport={() => fileRef.current?.click()}
          onManual={() => setStartedManually(true)}
        />
      </>
    );
  }

  const renderPanel = (heading: (text: string) => ReactNode) => (
    <AccountForm
      heading={heading}
      form={form}
      meta={formMeta}
      accounts={accounts}
      suggested={suggested}
      codeValue={codeValue}
      editingIsSystem={editingIsSystem}
      error={formError}
      ok={formOk}
      pending={pending}
      canSubmit={form.id ? canUpdate : canCreate}
      onPatch={patchForm}
      onSubmit={submit}
      onCancelEdit={() => {
        setForm(BLANK_FORM);
        setFormError("");
      }}
    />
  );

  return (
    <div className="flex flex-col gap-4 md:gap-6 md:[zoom:0.9]">
      {csvInput}

      {canCreate ? (
        <Button
          type="button"
          onClick={openNew}
          className="h-13 w-full rounded-2xl text-base font-semibold lg:hidden"
        >
          New account
          <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden />
        </Button>
      ) : null}

      {/* Type tiles (md+) filter the list; phones get the same filter as scrolling chips. */}
      <KpiSegments
        size="sm"
        className="hidden md:grid"
        label="Filter by account type"
        active={filter}
        onSelect={(id) => setFilter(id)}
        segments={[
          { id: "all", label: "All accounts", value: accounts.length, tone: "info" },
          ...ACCOUNT_TYPES.map((meta) => ({ id: meta.id, label: meta.label, value: counts[meta.id] ?? 0, tone: "neutral" as const, dotClass: meta.dot })),
        ]}
      />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          aria-pressed={filter === "all"}
          onClick={() => setFilter("all")}
          className={cn(
            "inline-flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold",
            filter === "all"
              ? "bg-foreground text-background"
              : "bg-card text-foreground ring-1 ring-[var(--color-border-subtle)]",
          )}
        >
          All · {accounts.length}
        </button>
        {ACCOUNT_TYPES.map((meta) => (
          <button
            key={meta.id}
            type="button"
            aria-pressed={filter === meta.id}
            onClick={() => setFilter(meta.id)}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-foreground",
              filter === meta.id
                ? cn(meta.tint, "ring-2", meta.ring)
                : "bg-card ring-1 ring-[var(--color-border-subtle)]",
            )}
          >
            <span className={cn("size-[9px] rounded-full", meta.dot)} />
            {meta.label} · {counts[meta.id] ?? 0}
          </button>
        ))}
      </div>

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <section className="w-full min-w-0 flex-1 overflow-hidden rounded-3xl bg-card ring-1 ring-[var(--color-border-subtle)]">
          <div className="flex flex-wrap items-center gap-2.5 p-3 md:p-4 md:px-5">
            <label className="flex h-12 min-w-0 flex-1 basis-0 items-center gap-2.5 rounded-2xl bg-[var(--color-field)] px-3.5 ring-1 ring-[var(--color-border-subtle)] md:h-[46px] md:basis-56 md:rounded-full md:px-4">
              <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
              <input
                type="search"
                aria-label="Search accounts"
                placeholder="Search by code or name"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>
            {canCreate ? (
              <Button
                type="button"
                variant="outline"
                aria-label="Import CSV"
                disabled={pending}
                onClick={() => fileRef.current?.click()}
                className="size-12 gap-2 rounded-2xl px-0 shadow-none md:h-[46px] md:w-auto md:rounded-[14px] md:px-4 md:text-sm md:font-semibold"
              >
                <ArrowDownToLine className="size-[18px] md:size-[17px]" strokeWidth={2} aria-hidden />
                <span className="hidden md:inline">Import</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              aria-label="Export CSV"
              onClick={exportCsv}
              className="size-12 gap-2 rounded-2xl px-0 shadow-none md:h-[46px] md:w-auto md:rounded-[14px] md:px-4 md:text-sm md:font-semibold"
            >
              <ArrowUpFromLine className="size-[18px] md:size-[17px]" strokeWidth={2} aria-hidden />
              <span className="hidden md:inline">Export</span>
            </Button>
          </div>

          <div className="hidden grid-cols-[84px_minmax(0,1fr)_64px_40px] gap-x-3 border-t border-[var(--color-border-subtle)] bg-muted/50 px-5 py-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase md:grid">
            <span>Code</span>
            <span>Account</span>
            <span>Normal</span>
            <span />
          </div>

          {groups.map(({ meta, rows }) => {
            const open = Boolean(q) || !collapsed[meta.id];
            return (
              <div key={meta.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setCollapsed((current) => ({ ...current, [meta.id]: !current[meta.id] }))}
                  className={cn(
                    "flex min-h-[52px] w-full items-center gap-3 border-t border-[var(--color-border-subtle)] px-4 text-start md:px-5",
                    meta.tint,
                  )}
                >
                  <ChevronDown
                    className={cn("size-[18px] transition-transform duration-150", meta.strong, !open && "-rotate-90")}
                    strokeWidth={2.4}
                    aria-hidden
                  />
                  <span className={cn("text-[15px] font-bold", meta.strong)}>{meta.label}</span>
                  <span
                    className={cn(
                      "rounded-full bg-card px-2 py-0.5 text-xs font-semibold max-md:hidden",
                      meta.strong,
                    )}
                  >
                    {rows.length}
                  </span>
                  <span className="flex-1" />
                  <span className="text-xs text-foreground/70 tabular-nums md:text-[13px]">
                    {meta.range[0]}–{meta.range[1]}
                  </span>
                </button>
                {open
                  ? rows.map((account) => {
                      const system = isSystemAccountCode(account.code);
                      const isChild = Boolean(account.parentId);
                      const parent = account.parentId ? accountById.get(account.parentId) : undefined;
                      const orphanedBySearch = Boolean(q && parent && !rows.some((r) => r.id === parent.id));
                      const subs = childCount.get(account.id) ?? 0;
                      return (
                        <div
                          key={account.id}
                          className={cn(
                            "grid min-h-[60px] grid-cols-[52px_minmax(0,1fr)_44px] items-center gap-x-3 border-t border-[var(--color-border-subtle)] ps-4 pe-2 md:min-h-14 md:grid-cols-[84px_minmax(0,1fr)_64px_40px] md:px-5",
                            isChild && !orphanedBySearch && "max-md:ps-11",
                          )}
                        >
                          <span
                            className={cn(
                              "justify-self-start rounded-lg px-2.5 py-1 text-[13px] font-semibold tabular-nums max-md:w-[52px] max-md:px-0 max-md:text-center",
                              meta.tint,
                              meta.strong,
                            )}
                          >
                            {account.code}
                          </span>
                          <span className="flex min-w-0 flex-col md:block">
                            <span className="flex min-w-0 items-center gap-2.5 md:ps-2">
                              {isChild && !orphanedBySearch ? (
                                <span className="hidden size-1.5 shrink-0 rounded-full bg-muted-foreground/60 md:block" />
                              ) : null}
                              <span className="truncate text-[15px] font-medium">{account.name}</span>
                              {orphanedBySearch && parent ? (
                                <span className="hidden shrink-0 truncate text-xs text-muted-foreground md:inline">
                                  in {parent.code} · {parent.name}
                                </span>
                              ) : null}
                              {system ? (
                                <>
                                  <span className="hidden shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-[3px] text-[11px] font-semibold text-muted-foreground md:inline-flex">
                                    <Lock className="size-[11px]" strokeWidth={2.4} aria-hidden />
                                    System
                                  </span>
                                  <Lock
                                    className="size-3 shrink-0 text-muted-foreground md:hidden"
                                    strokeWidth={2.4}
                                    role="img"
                                    aria-label="System account"
                                  />
                                </>
                              ) : null}
                            </span>
                            <span className="text-xs text-muted-foreground md:hidden">
                              {meta.normal}
                              {orphanedBySearch && parent ? ` · in ${parent.code} ${parent.name}` : ""}
                              {subs > 0 ? ` · ${subs} sub-account${subs === 1 ? "" : "s"}` : ""}
                            </span>
                          </span>
                          <span className="hidden text-[13px] text-muted-foreground md:block">{meta.normal}</span>
                          {canUpdate || canDelete ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label={`Actions for ${account.name}`}
                                    className="grid size-11 place-items-center rounded-xl text-muted-foreground hover:bg-muted md:size-10"
                                  />
                                }
                              >
                                <MoreVertical className="size-[18px]" aria-hidden />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                {canUpdate ? (
                                  <DropdownMenuItem onClick={() => openEdit(account)}>
                                    <Pencil aria-hidden />
                                    Edit
                                  </DropdownMenuItem>
                                ) : null}
                                {canUpdate && canDelete ? <DropdownMenuSeparator /> : null}
                                {canDelete ? (
                                  <DropdownMenuItem
                                    variant="destructive"
                                    disabled={system}
                                    onClick={() => setPendingDelete(account)}
                                  >
                                    <Trash2 aria-hidden />
                                    {system ? "Delete (system)" : "Delete"}
                                  </DropdownMenuItem>
                                ) : null}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : (
                            <span />
                          )}
                        </div>
                      );
                    })
                  : null}
              </div>
            );
          })}

          {groups.length === 0 ? (
            <div className="border-t border-[var(--color-border-subtle)] px-5 py-12 text-center text-[15px] text-muted-foreground">
              No accounts match that search.
            </div>
          ) : null}
        </section>

        {canUsePanel ? (
          <aside
            ref={panelRef}
            className="hidden w-full max-w-[440px] shrink-0 flex-col gap-[18px] rounded-3xl bg-card p-6 ring-1 ring-[var(--color-border-subtle)] lg:sticky lg:top-4 lg:flex lg:max-h-[calc((100dvh-2rem)/0.9)] lg:w-[400px] lg:self-start lg:overflow-y-auto xl:w-[420px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {renderPanel((text) => (
              <h2 className="text-lg font-bold">{text}</h2>
            ))}
          </aside>
        ) : null}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          className="flex max-h-dvh flex-col gap-[18px] overflow-y-auto p-5 max-md:inset-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none md:max-w-md md:rounded-3xl md:p-6 md:[zoom:0.9]"
          showCloseButton
        >
          <DialogDescription className="sr-only">Add or edit a Chart of Accounts entry.</DialogDescription>
          {renderPanel((text) => (
            <DialogTitle className="text-lg font-bold">{text}</DialogTitle>
          ))}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
        title="Delete this account?"
        description={
          pendingDelete
            ? `${pendingDelete.code} · ${pendingDelete.name} will be removed from your chart. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete account"
        confirmVariant="destructive"
        pending={pending || deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}


function AccountForm({
  form,
  meta,
  accounts,
  suggested,
  codeValue,
  editingIsSystem,
  error,
  ok,
  pending,
  canSubmit,
  onPatch,
  onSubmit,
  onCancelEdit,
  heading,
}: {
  heading: (text: string) => ReactNode;
  form: FormState;
  meta: AccountTypeMeta;
  accounts: ChartAccount[];
  suggested: string;
  codeValue: string;
  editingIsSystem: boolean;
  error: string;
  ok: string;
  pending: boolean;
  canSubmit: boolean;
  onPatch: (next: Partial<FormState>) => void;
  onSubmit: () => void;
  onCancelEdit: () => void;
}) {
  const uid = useId();
  const editing = Boolean(form.id);
  const editingHasChildren = Boolean(form.id && accounts.some((c) => c.parentId === form.id));
  const typeLocked = editingIsSystem || editingHasChildren;
  const parentOptions = [
    { value: "none", label: "Top level" },
    ...accounts
      .filter(
        (a) =>
          a.type === form.type &&
          !a.parentId &&
          a.id !== form.id &&
          // An account that already has sub-accounts cannot become one itself.
          !editingHasChildren,
      )
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
      .map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
  ];

  if (!editing && !canSubmit) {
    return (
      <div className="flex flex-col gap-3">
        {heading("Edit accounts")}
        <p className="text-sm leading-relaxed text-muted-foreground">
          Choose Edit from any account’s menu to rename or regroup it.
        </p>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-[18px]"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {heading(editing ? "Edit account" : "New account")}

      <div className="flex flex-col gap-2.5">
        <div className={SECTION_LABEL}>Type</div>
        <div className="flex flex-wrap gap-2">
          {ACCOUNT_TYPES.map((t) => {
            const on = t.id === form.type;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                disabled={typeLocked}
                onClick={() => onPatch({ type: t.id, code: null, parentId: "" })}
                className={cn(
                  "inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-50",
                  on ? cn(t.tint, "ring-2", t.ring) : "bg-[var(--color-field)] ring-1 ring-[var(--color-border-subtle)]",
                )}
              >
                <span className={cn("size-[9px] rounded-full", t.dot)} />
                {t.label}
              </button>
            );
          })}
        </div>
        <p className="text-[13px] leading-[1.45] text-muted-foreground">
          {meta.hint} Codes {meta.range[0]}–{meta.range[1]}.
        </p>
        {editingHasChildren ? (
          <p className="text-[13px] leading-[1.45] text-muted-foreground">
            Move or delete its sub-accounts before changing the type.
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${uid}-name`} className={SECTION_LABEL}>
          Account name
        </label>
        <Input
          id={`${uid}-name`}
          data-account-name
          className={FIELD}
          placeholder="e.g. Petty Cash"
          value={form.name}
          maxLength={120}
          onChange={(event) => onPatch({ name: event.target.value })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className={SECTION_LABEL} id={`${uid}-parent-label`}>
          Group under <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <ErpDropdown
          size="lg"
          matchTriggerWidth
          disabled={editingIsSystem}
          aria-label="Group under"
          value={form.parentId || "none"}
          options={parentOptions}
          onChange={(value) => onPatch({ parentId: value === "none" ? "" : value, code: null })}
          className="h-12 rounded-[14px]"
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${uid}-code`} className={SECTION_LABEL}>
          Account code
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            id={`${uid}-code`}
            className={cn(FIELD, "w-32 font-semibold tabular-nums")}
            inputMode="numeric"
            value={codeValue}
            disabled={editingIsSystem}
            onChange={(event) => onPatch({ code: event.target.value.replace(/\D/g, "").slice(0, 6) })}
          />
          <span className="text-[13px] text-muted-foreground">
            Next free: <strong className="font-semibold text-foreground tabular-nums">{suggested}</strong>
          </span>
          {form.code !== null && form.code !== suggested && !editingIsSystem ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => onPatch({ code: null })}
              className="h-9 rounded-[10px] bg-[#E6E1FA] px-3 text-[13px] font-semibold text-[#3B2D8A] hover:bg-[#DAD3F6] dark:bg-[#2A2447] dark:text-[#C9BEFF]"
            >
              Use it
            </Button>
          ) : null}
        </div>
        {editingIsSystem ? (
          <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <Lock className="size-3.5 shrink-0" aria-hidden />
            Invoices, cash and payroll post to this account by code, so only the name can change.
          </p>
        ) : null}
      </div>

      <div className={cn("flex items-center gap-3 rounded-[18px] px-4 py-3.5", meta.tint)}>
        <span
          className={cn("rounded-lg bg-card px-2.5 py-1 text-[13px] font-bold tabular-nums", meta.strong)}
        >
          {codeValue}
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">
          {form.name.trim() || "Account name"}
        </span>
        <span className={cn("shrink-0 text-xs font-semibold", meta.strong)}>
          {meta.single} · {meta.normal}-normal
        </span>
      </div>

      {error ? (
        <div role="alert" className="text-[13px] font-semibold text-destructive">
          {error}
        </div>
      ) : null}
      {ok ? (
        <div role="status" className="text-[13px] font-semibold text-[#0F5C45] dark:text-[#8DE0C1]">
          {ok}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          disabled={pending || !canSubmit}
          className="h-[52px] w-full gap-2 rounded-full text-base font-semibold"
        >
          {editing ? "Save changes" : "Save account"}
          {editing ? null : <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden />}
        </Button>
        {editing ? (
          <Button type="button" variant="ghost" onClick={onCancelEdit} className="h-11 w-full rounded-full text-sm">
            Cancel edit
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function EmptyChart({
  canCreate,
  pending,
  template,
  onTemplate,
  onUseTemplate,
  onImport,
  onManual,
}: {
  canCreate: boolean;
  pending: boolean;
  template: AccountTemplateId;
  onTemplate: (id: AccountTemplateId) => void;
  onUseTemplate: () => void;
  onImport: () => void;
  onManual: () => void;
}) {
  const uid = useId();
  const blurbs: Record<string, string> = {
    asset: "Cash, bank, receivables, inventory",
    liability: "Payables, taxes owed, salaries due",
    equity: "Capital and retained earnings",
    income: "Sales and other revenue",
    expense: "Cost of goods, pay, rent, utilities",
  };

  return (
    <section className="flex flex-wrap gap-8 rounded-3xl bg-card p-5 ring-1 ring-[var(--color-border-subtle)] md:gap-10 md:p-10 md:[zoom:0.9]">
      <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-5">
        <span className="self-start rounded-full bg-[#E3F5A8] px-3 py-1.5 text-[13px] font-semibold text-[#3F5A00] dark:bg-[#35400F] dark:text-[#D2EE82]">
          No accounts yet
        </span>
        <h1 className="text-[28px] leading-[1.15] font-bold tracking-tight md:text-4xl">
          Start with a ready-made chart, then make it yours
        </h1>
        <p className="max-w-[520px] text-base leading-relaxed text-muted-foreground">
          Pick the template closest to how you trade. You can rename, regroup or add accounts afterwards.
        </p>

        <div role="radiogroup" aria-label="Chart template" className="mt-1 flex flex-col gap-2.5">
          {ACCOUNT_TEMPLATE_OPTIONS.map((option) => {
            const on = template === option.id;
            return (
              <label
                key={option.id}
                className={cn(
                  "flex cursor-pointer items-start gap-3.5 rounded-[18px] px-[18px] py-4",
                  on
                    ? "bg-[#F3F0FD] ring-2 ring-[#6B4EFF] dark:bg-[#2A2447]"
                    : "bg-card ring-1 ring-[var(--color-border-subtle)]",
                )}
              >
                <input
                  type="radio"
                  name={`${uid}-template`}
                  checked={on}
                  onChange={() => onTemplate(option.id)}
                  className="mt-1 size-[18px] shrink-0 accent-[#6B4EFF]"
                />
                <span className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2.5 text-base font-semibold">
                    {option.title}
                    {option.recommended ? (
                      <span className="rounded-full bg-foreground px-2 py-[3px] text-[11px] font-semibold text-background">
                        Recommended
                      </span>
                    ) : null}
                  </span>
                  <span className="text-sm leading-[1.45] text-muted-foreground">{option.description}</span>
                </span>
              </label>
            );
          })}
        </div>

        {canCreate ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={pending}
              onClick={onUseTemplate}
              className="h-[52px] gap-2.5 rounded-full px-6 text-base font-semibold max-md:w-full"
            >
              Use this template
              <ArrowRight className="size-[18px]" strokeWidth={2.2} aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onImport}
              className="h-[52px] gap-2 rounded-full px-5 text-[15px] font-semibold shadow-none"
            >
              <ArrowDownToLine className="size-[17px]" strokeWidth={2} aria-hidden />
              Import CSV
            </Button>
            <button
              type="button"
              onClick={onManual}
              className="h-[52px] cursor-pointer px-3 text-[15px] font-semibold text-[#3B2D8A] underline underline-offset-4 dark:text-[#C9BEFF]"
            >
              Add one account manually
            </button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Ask an admin to set up the chart of accounts.</p>
        )}
      </div>

      <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-3.5 rounded-[20px] bg-[var(--color-field)] p-5 md:p-6">
        <div className="text-[13px] font-semibold tracking-wider text-muted-foreground uppercase">
          How accounts are organised
        </div>
        {ACCOUNT_TYPES.map((meta) => (
          <div key={meta.id} className="flex items-stretch gap-3.5 rounded-2xl bg-card px-4 py-3.5">
            <span className={cn("w-1.5 shrink-0 rounded-full", meta.dot)} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <strong className={cn("text-[15px]", meta.strong)}>{meta.label}</strong>
                <span className="text-[13px] text-muted-foreground tabular-nums">
                  {meta.range[0]}–{meta.range[1]}
                </span>
              </div>
              <span className="text-sm text-foreground/80">{blurbs[meta.id]}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
