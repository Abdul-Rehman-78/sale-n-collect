"use client";

import { useEffect, useRef, useState, useTransition, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Banknote, Check, Copy, Landmark, Pencil, Plus, Save, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { useI18n } from "@/components/language-provider";
import { saveCompanyBankAccountsAction } from "@/actions/company-bank-accounts";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  MAX_COMPANY_BANK_ACCOUNTS,
  moveCompanyBankAccount,
  sanitizeCompanyBankAccounts,
  validateCompanyBankAccounts,
  type CompanyBankAccount,
} from "@/lib/company-bank-accounts";
import { cn } from "@/lib/utils";

const CONTROL = "h-11 rounded-xl bg-[var(--color-field)] px-3 text-sm";

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `acct-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function emptyAccount(): CompanyBankAccount {
  return { id: newId(), bankName: "", accountTitle: "", accountNumber: "", iban: "" };
}

function isWalletName(bankName: string) {
  return /easypaisa|jazzcash|sadapay|nayapay/i.test(bankName);
}

/**
 * Account fields form a grid: Up/Down move to the same column one row up or down,
 * Left/Right move between columns at the text edge. Rows are numbered per account
 * (bank name = 0, title/number = 1, IBAN = 2), so Down from the last field of one
 * account lands on the bank name of the next account.
 */
function bankCellCaretAtEdge(input: HTMLInputElement, key: "ArrowLeft" | "ArrowRight") {
  const start = input.selectionStart;
  const end = input.selectionEnd;
  if (start == null || end == null) return false;
  const length = input.value.length;
  if (start === 0 && end === length) return true;
  if (key === "ArrowLeft") return start === 0 && end === 0;
  return start === length && end === length;
}

function handleBankFieldArrowKeys(event: ReactKeyboardEvent<HTMLFormElement>) {
  const { key } = event;
  if (key !== "ArrowUp" && key !== "ArrowDown" && key !== "ArrowLeft" && key !== "ArrowRight") return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
  const current = event.target;
  if (!(current instanceof HTMLInputElement) || !current.hasAttribute("data-bank-cell")) return;

  const cells = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>("input[data-bank-cell]"));
  const rowOf = (cell: HTMLInputElement) => Number(cell.dataset.bankRow);
  const colOf = (cell: HTMLInputElement) => Number(cell.dataset.bankCol);
  const byCol = (a: HTMLInputElement, b: HTMLInputElement) => colOf(a) - colOf(b);
  const row = rowOf(current);
  const col = colOf(current);
  let target: HTMLInputElement | undefined;

  if (key === "ArrowUp" || key === "ArrowDown") {
    const rows = [...new Set(cells.map(rowOf))].sort((a, b) => a - b);
    const nextRow = rows[rows.indexOf(row) + (key === "ArrowDown" ? 1 : -1)];
    if (nextRow === undefined) return;
    const inRow = cells.filter((cell) => rowOf(cell) === nextRow).sort(byCol);
    target = inRow.find((cell) => colOf(cell) === col) ?? inRow[inRow.length - 1];
  } else {
    if (!bankCellCaretAtEdge(current, key)) return;
    const inRow = cells.filter((cell) => rowOf(cell) === row).sort(byCol);
    target = inRow[inRow.indexOf(current) + (key === "ArrowRight" ? 1 : -1)];
  }

  if (!target) return;
  event.preventDefault();
  target.focus();
  const caret = key === "ArrowLeft" ? 0 : target.value.length;
  target.setSelectionRange(caret, caret);
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 md:size-9"
    >
      {done ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  );
}

function PriorityBadge({ index }: { index: number }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11px] font-semibold tracking-tight",
        index === 0 ? "bg-[var(--color-lime)] text-[#1d2b24]" : "bg-white/15 text-white",
      )}
    >
      {index === 0 ? "#1 · Primary" : `#${index + 1}`}
    </span>
  );
}

function EditPriorityBadge({ index }: { index: number }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11px] font-semibold tracking-tight",
        index === 0
          ? "bg-[var(--color-forest)] text-white"
          : "bg-muted text-muted-foreground",
      )}
    >
      {index === 0 ? "#1 · Primary" : `#${index + 1}`}
    </span>
  );
}

export function CompanyBankAccountsCard({
  initialAccounts,
  legacyText = "",
  canEdit,
  editing,
  onStartEdit,
  onStopEdit,
  onAccountsChange,
  onDirtyChange,
  requestDiscard,
}: {
  initialAccounts: CompanyBankAccount[];
  legacyText?: string;
  canEdit: boolean;
  editing: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onAccountsChange: (accounts: CompanyBankAccount[], bankDetailsText: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  requestDiscard: (proceed: () => void) => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [saved, setSaved] = useState<CompanyBankAccount[]>(initialAccounts);
  const [draft, setDraft] = useState<CompanyBankAccount[]>(initialAccounts);
  const [error, setError] = useState("");
  const [pending, startSave] = useTransition();
  const openedLocallyRef = useRef(false);

  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(saved);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!editing) {
      openedLocallyRef.current = false;
      setDraft(saved);
      setError("");
      return;
    }
    if (openedLocallyRef.current) {
      openedLocallyRef.current = false;
      return;
    }
    setDraft(saved.length === 0 ? [emptyAccount()] : saved);
    setError("");
  }, [editing, saved]);

  function openEditor(appendBlank: boolean) {
    if (!canEdit) return;
    openedLocallyRef.current = true;
    const next =
      saved.length === 0
        ? [emptyAccount()]
        : appendBlank && saved.length < MAX_COMPANY_BANK_ACCOUNTS
          ? [...saved, emptyAccount()]
          : saved;
    setDraft(next);
    setError("");
    onStartEdit();
  }

  function updateRow(id: string, patch: Partial<CompanyBankAccount>) {
    setDraft((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    setError("");
  }

  function moveDraft(index: number, direction: "up" | "down") {
    setDraft((rows) => moveCompanyBankAccount(rows, index, direction));
    setError("");
  }

  function removeDraft(id: string) {
    setDraft((rows) => rows.filter((row) => row.id !== id));
    setError("");
  }

  function cancelEdit() {
    const discard = () => {
      setDraft(saved);
      setError("");
      onDirtyChange(false);
      onStopEdit();
    };
    if (dirty) requestDiscard(discard);
    else discard();
  }

  function submitEdit(event: React.FormEvent) {
    event.preventDefault();
    const sanitized = sanitizeCompanyBankAccounts(draft);
    const message = validateCompanyBankAccounts(sanitized);
    if (message) {
      setError(message);
      return;
    }
    setError("");
    startSave(async () => {
      try {
        const res = await saveCompanyBankAccountsAction(sanitized);
        if (!res.ok) {
          setError(res.message);
          return;
        }
        setSaved(res.accounts);
        setDraft(res.accounts);
        onAccountsChange(res.accounts, res.bankDetails);
        onDirtyChange(false);
        onStopEdit();
        toast.success("Bank details saved");
        router.refresh({ feedback: "silent" });
      } catch {
        setError("Bank details could not be saved. Your changes are still here; try again.");
      }
    });
  }

  function reorderView(index: number, direction: "up" | "down") {
    if (!canEdit || pending) return;
    const prev = saved;
    const next = moveCompanyBankAccount(prev, index, direction);
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    setSaved(next);
    setDraft(next);
    startSave(async () => {
      try {
        const res = await saveCompanyBankAccountsAction(next);
        if (!res.ok) {
          setSaved(prev);
          setDraft(prev);
          toast.error(res.message);
          return;
        }
        setSaved(res.accounts);
        setDraft(res.accounts);
        onAccountsChange(res.accounts, res.bankDetails);
        toast.success("Bank priority updated");
        router.refresh({ feedback: "silent" });
      } catch {
        setSaved(prev);
        setDraft(prev);
        toast.error("Could not update bank priority.");
      }
    });
  }

  const full = draft.length >= MAX_COMPANY_BANK_ACCOUNTS;

  return (
    <section id="bank-details" className="min-w-0 scroll-mt-6 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60 text-[var(--color-ink)]">
          <Banknote className="size-5" strokeWidth={1.6} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold leading-tight">{t("company.bankDetails")}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Up to {MAX_COMPANY_BANK_ACCOUNTS} accounts · Shown in priority order when recording payments
          </p>
        </div>
        {canEdit && !editing ? (
          <button
            type="button"
            onClick={() => openEditor(false)}
            aria-label="Edit bank details"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] hover:bg-muted md:size-10"
          >
            <Pencil className="size-4" />
          </button>
        ) : null}
      </div>

      {!editing ? (
        saved.length === 0 ? (
          <div className="space-y-3">
            {legacyText.trim() ? (
              <div className="min-w-0 space-y-2 rounded-[20px] bg-[var(--color-forest)] p-4 text-white sm:p-5">
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-white/90 [overflow-wrap:anywhere]">
                  {legacyText.trim()}
                </p>
                <p className="text-xs text-white/70">
                  Save this as a structured account so it can be selected in Record payment.
                </p>
              </div>
            ) : null}
            {canEdit ? (
              <button
                type="button"
                onClick={() => openEditor(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-[var(--color-border)] px-3.5 text-sm font-medium hover:bg-muted md:min-h-9"
              >
                <Plus className="size-3.5" />
                Add bank account
              </button>
            ) : (
              !legacyText.trim() && <span className="text-sm text-muted-foreground">Not added</span>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {saved.map((account, index) => {
              const Icon = isWalletName(account.bankName) ? Smartphone : Landmark;
              return (
                <div
                  key={account.id}
                  className="min-w-0 space-y-3 rounded-[20px] bg-[var(--color-forest)] p-4 text-white sm:p-5"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                        <Icon className="size-4" strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <PriorityBadge index={index} />
                          <p className="min-w-0 break-words text-base font-semibold leading-tight sm:text-[17px]">
                            {account.bankName}
                          </p>
                        </div>
                        {account.accountTitle ? (
                          <p className="mt-1 break-words text-sm text-white/80 [overflow-wrap:anywhere]">
                            {account.accountTitle}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {canEdit && saved.length > 1 ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={index === 0 || pending}
                          onClick={() => reorderView(index, "up")}
                          aria-label={`Move ${account.bankName} up in priority`}
                          className="flex size-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:pointer-events-none disabled:opacity-35 md:size-8"
                        >
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === saved.length - 1 || pending}
                          onClick={() => reorderView(index, "down")}
                          aria-label={`Move ${account.bankName} down in priority`}
                          className="flex size-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:pointer-events-none disabled:opacity-35 md:size-8"
                        >
                          <ArrowDown className="size-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {account.accountNumber ? (
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white/70">Account Number</p>
                        <p dir="ltr" className="mt-0.5 break-all text-left text-[15px] font-semibold tabular-nums tracking-wide">
                          {account.accountNumber}
                        </p>
                      </div>
                      <CopyButton text={account.accountNumber.replace(/\s+/g, "")} label={`Copy account number for ${account.bankName}`} />
                    </div>
                  ) : null}

                  {account.iban ? (
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white/70">IBAN</p>
                        <p dir="ltr" className="mt-0.5 break-all text-left text-[15px] font-semibold tabular-nums tracking-wide">
                          {account.iban}
                        </p>
                      </div>
                      <CopyButton text={account.iban.replace(/\s+/g, "")} label={`Copy IBAN for ${account.bankName}`} />
                    </div>
                  ) : null}
                </div>
              );
            })}

            {canEdit && saved.length < MAX_COMPANY_BANK_ACCOUNTS ? (
              <button
                type="button"
                onClick={() => openEditor(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-[var(--color-border)] px-3.5 text-sm font-medium hover:bg-muted md:min-h-9"
              >
                <Plus className="size-3.5" />
                Add bank account ({saved.length}/{MAX_COMPANY_BANK_ACCOUNTS})
              </button>
            ) : null}
          </div>
        )
      ) : (
        <form noValidate onSubmit={submitEdit} onKeyDown={handleBankFieldArrowKeys} className="space-y-4">
          <fieldset disabled={pending} className="space-y-3">
            {draft.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-field)]/50 px-4 py-6 text-center text-sm text-muted-foreground">
                No bank accounts configured. Add an account below or save to clear all accounts.
              </div>
            ) : (
              draft.map((account, index) => (
                <div
                  key={account.id}
                  className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)]/50 p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <EditPriorityBadge index={index} />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0 || pending}
                        onClick={() => moveDraft(index, "up")}
                        aria-label={`Move account ${index + 1} up`}
                        className="flex size-10 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-35 md:size-8"
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === draft.length - 1 || pending}
                        onClick={() => moveDraft(index, "down")}
                        aria-label={`Move account ${index + 1} down`}
                        className="flex size-10 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-35 md:size-8"
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => removeDraft(account.id)}
                        aria-label={`Remove account ${index + 1}`}
                        className="flex size-10 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-muted-foreground hover:text-destructive md:size-8"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field className="sm:col-span-2">
                      <FieldLabel htmlFor={`bank-name-${account.id}`} className="text-sm">
                        Bank / wallet name
                      </FieldLabel>
                      <Input
                        id={`bank-name-${account.id}`}
                        data-bank-cell
                        data-bank-row={index * 3}
                        data-bank-col={0}
                        value={account.bankName}
                        maxLength={120}
                        placeholder="e.g. Meezan Bank, MCB Islamic, EasyPaisa"
                        onChange={(e) => updateRow(account.id, { bankName: e.target.value })}
                        className={CONTROL}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`account-title-${account.id}`} className="text-sm">
                        Account title <span className="font-normal text-muted-foreground">Optional</span>
                      </FieldLabel>
                      <Input
                        id={`account-title-${account.id}`}
                        data-bank-cell
                        data-bank-row={index * 3 + 1}
                        data-bank-col={0}
                        value={account.accountTitle}
                        maxLength={120}
                        placeholder="e.g. Company Name"
                        onChange={(e) => updateRow(account.id, { accountTitle: e.target.value })}
                        className={CONTROL}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`account-number-${account.id}`} className="text-sm">
                        Account number
                      </FieldLabel>
                      <Input
                        id={`account-number-${account.id}`}
                        data-bank-cell
                        data-bank-row={index * 3 + 1}
                        data-bank-col={1}
                        dir="ltr"
                        value={account.accountNumber}
                        maxLength={120}
                        placeholder="e.g. 0123456789012345"
                        onChange={(e) => updateRow(account.id, { accountNumber: e.target.value })}
                        className={CONTROL}
                      />
                    </Field>
                    <Field className="sm:col-span-2">
                      <FieldLabel htmlFor={`account-iban-${account.id}`} className="text-sm">
                        IBAN <span className="font-normal text-muted-foreground">Optional</span>
                      </FieldLabel>
                      <Input
                        id={`account-iban-${account.id}`}
                        data-bank-cell
                        data-bank-row={index * 3 + 2}
                        data-bank-col={0}
                        dir="ltr"
                        value={account.iban}
                        maxLength={64}
                        placeholder="e.g. PK00XXXX0000000000000000"
                        onChange={(e) => updateRow(account.id, { iban: e.target.value })}
                        className={CONTROL}
                      />
                    </Field>
                  </div>
                </div>
              ))
            )}
          </fieldset>

          <p className="text-xs text-muted-foreground">
            Priority #1 is pre-selected in Record payment and used on collection invoices &amp; WhatsApp payment messages.
          </p>

          {error ? (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={full || pending}
              onClick={() => setDraft((rows) => [...rows, emptyAccount()])}
              className="min-h-11 w-full rounded-full px-4 sm:w-auto"
            >
              <Plus className="size-4" />
              {full ? `Maximum ${MAX_COMPANY_BANK_ACCOUNTS} accounts` : "Add bank account"}
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={cancelEdit}
                className="min-h-11 w-full rounded-full px-5 sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending || !dirty}
                className="min-h-11 w-full gap-2 rounded-full px-5 sm:w-auto"
              >
                <Save className="size-4" />
                {pending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
