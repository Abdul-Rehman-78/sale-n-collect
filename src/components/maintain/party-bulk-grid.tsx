"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ClipboardEvent,
  type ReactNode,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, CheckCircle2, ClipboardPaste, Plus, X } from "lucide-react";
import { bulkSavePartyRows, type BulkPartyRowInput } from "@/actions/party-bulk";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd, PartySegmented } from "@/components/maintain/party-workspace-shared";
import { PK_PROVINCE_OPTIONS } from "@/lib/pk-provinces";
import { formatCnicInputAsYouType, formatNtnInputAsYouType, formatStrnInputAsYouType } from "@/lib/format";
import { formatDisplayPhoneInput } from "@/lib/phone";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";
import { PARTY_ISSUE_LONG, partyIssues } from "@/lib/party-readiness";
import type { PartyCsvKind } from "@/lib/party-csv-headers";
import { partySchema } from "@/lib/validations/party";
import { cn } from "@/lib/utils";

/** Stands in for the empty choice in a dropdown, since an empty value can't be selected. */
const NONE = "__none__";

type FieldKey = keyof BulkPartyRowInput;
type OptionalKey = "nameUr" | "cnic" | "strn" | "contactName" | "houseNo" | "monthlyRent" | "email" | "meterNo";
const GRID_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"];

type Option = { value: string; label: string };

type Column = {
  key: FieldKey;
  label: string;
  width: string;
  /** Faint example shown inside empty text cells, so the expected format is visible. */
  placeholder?: string;
  /** Longest value the cell accepts, e.g. 11 digits or +92 and 10 digits. */
  maxLength?: number;
  inputMode?: "numeric" | "decimal" | "tel";
  options?: Option[];
  /** Two-option column drawn as a toggle instead of a dropdown. */
  segmented?: boolean;
  /** Optional columns are hidden until the user ticks them in the Columns menu. */
  optional?: OptionalKey;
  /** Shown only for customers when Monthly Rental Bill is enabled for the company. */
  rentalOnly?: boolean;
  /** Shown only in the client grid, not vendors. */
  customerOnly?: boolean;
  /** Long text: the cell grows taller and wraps instead of scrolling sideways. */
  wrap?: boolean;
  /** Fixed width sized to the content; the column does not stretch and the space goes to wider columns. */
  fit?: boolean;
};

const REGISTRATION_OPTIONS: Option[] = [
  { value: "Registered", label: "Reg." },
  { value: "Unregistered", label: "Unreg." },
];

const PROVINCE_OPTIONS: Option[] = [{ value: "", label: "Province" }, ...PK_PROVINCE_OPTIONS];

const COLUMNS: Column[] = [
  // Compulsory columns first, optional ones (ticked in the Columns menu) after them.
  { key: "name", label: "Name *", width: "min-w-[11rem]", placeholder: "e.g. abc traders", wrap: true },
  { key: "ntn", label: "NTN", width: "w-[7.25rem]", fit: true, placeholder: "1234567-8", inputMode: "numeric" },
  { key: "registrationType", label: "Registration", width: "min-w-[8.5rem]", options: REGISTRATION_OPTIONS, segmented: true },
  { key: "province", label: "Province", width: "min-w-[9.5rem]", options: PROVINCE_OPTIONS },
  { key: "phone", label: "Phone", width: "w-[12.25rem]", fit: true, placeholder: "+92 300 1234567", inputMode: "tel", maxLength: 24 },
  { key: "address", label: "Address", width: "min-w-[11rem]", placeholder: "Address", wrap: true },
  { key: "houseNo", label: "Property no.", width: "w-[8rem]", fit: true, placeholder: "e.g. C63", maxLength: 100, optional: "houseNo", rentalOnly: true },
  { key: "monthlyRent", label: "Monthly rent", width: "w-[8.5rem]", fit: true, placeholder: "e.g. 125000", inputMode: "decimal", optional: "monthlyRent", rentalOnly: true },
  { key: "nameUr", label: "Urdu name", width: "min-w-[8rem]", placeholder: "اردو نام", optional: "nameUr", wrap: true },
  { key: "contactName", label: "Contact reference", width: "min-w-[11rem]", placeholder: "e.g. Mr. ABC", optional: "contactName", wrap: true },
  { key: "cnic", label: "CNIC", width: "min-w-[8.75rem]", placeholder: "13 digits", inputMode: "numeric", maxLength: 15, optional: "cnic" },
  { key: "strn", label: "STRN", width: "min-w-[9.5rem]", placeholder: "13 digits", inputMode: "numeric", maxLength: 17, optional: "strn" },
  { key: "email", label: "Email", width: "min-w-[14rem]", placeholder: "e.g. abc@mail.com", optional: "email", maxLength: 254 },
  { key: "meterNo", label: "Meter no.", width: "min-w-[9rem]", placeholder: "e.g. 1234567", optional: "meterNo", maxLength: 50, customerOnly: true },
];

const OPTIONAL_COLUMNS = COLUMNS.filter((column) => column.optional);

/** Text cell that grows in height as its content wraps, so long names and addresses stay fully visible. */
function WrapCell(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { value } = props;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

function detectPhoneBadge(value: string): { code: "PK" | "SA" | "INTL"; title: string } | null {
  const trimmed = value.trim();
  if (trimmed.startsWith("+92")) return { code: "PK", title: "Pakistan (+92)" };
  if (trimmed.startsWith("+966")) return { code: "SA", title: "Saudi Arabia (+966)" };
  if (/^\+\d/.test(trimmed)) return { code: "INTL", title: "International" };
  return null;
}

const INITIAL_ROWS = 5;
const BULK_ADD_ROWS = 10;

type GridRow = {
  id: number;
  values: BulkPartyRowInput;
};

/**
 * empty: nothing typed. ready: complete. warn: saves, but misses details FBR invoices need.
 * fix: would be rejected, so it is held back until corrected.
 */
type RowStatus = "empty" | "ready" | "warn" | "fix";

function sanitizeRentCell(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  return `${cleaned.slice(0, dotIdx)}.${cleaned.slice(dotIdx + 1).replace(/\./g, "").slice(0, 2)}`;
}

function emptyValues(): BulkPartyRowInput {
  return {
    name: "",
    nameUr: "",
    contactName: "",
    houseNo: "",
    monthlyRent: "",
    email: "",
    meterNo: "",
    ntn: "",
    cnic: "",
    strn: "",
    registrationType: "Registered",
    province: "",
    phone: "",
    address: "",
  };
}

/** Registration always has a value (it defaults to Registered), so it doesn't count as content. */
function hasContent(values: BulkPartyRowInput) {
  return Object.entries(values).some(([key, value]) => key !== "registrationType" && (value ?? "").trim() !== "");
}

function checkRow(
  kind: PartyCsvKind,
  values: BulkPartyRowInput,
  showRentalColumns: boolean,
): { status: RowStatus; message: string } {
  if (!hasContent(values)) return { status: "empty", message: "" };
  if (!values.name.trim()) return { status: "fix", message: "Name is required" };
  const parsed = partySchema.safeParse({
    kind,
    ...values,
    houseNo: showRentalColumns ? (values.houseNo ?? "") : undefined,
    monthlyRent: showRentalColumns && (values.monthlyRent ?? "").trim() !== "" ? values.monthlyRent : undefined,
  });
  if (!parsed.success) {
    return { status: "fix", message: parsed.error.issues[0]?.message || "Check this row" };
  }
  const issues = partyIssues(values);
  if (issues.length > 0) {
    return { status: "warn", message: issues.map((issue) => PARTY_ISSUE_LONG[issue]).join(" · ") };
  }
  return { status: "ready", message: "" };
}

/**
 * Excel-style entry for many customers or vendors at once.
 * Arrow keys move between cells, Enter moves down, and multi-cell paste from Excel fills the grid.
 * Every row is checked as it is typed, and a summary row above the grid shows what will save.
 */
export function PartyBulkGrid({
  kind,
  label,
  tabs,
  rentalBillEnabled = false,
  onSavableCount,
}: {
  kind: PartyCsvKind;
  label: string;
  /** The Directory | Quick add switch, drawn at the top of the card. */
  tabs: ReactNode;
  /** When true for customers, shows Property no. and Monthly rent columns. */
  rentalBillEnabled?: boolean;
  /** Reports how many rows can be saved, so the tab badge stays current. */
  onSavableCount?: (count: number) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const idRef = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ row: number; col: number } | null>(null);
  const [optionalOn, setOptionalOn] = useState<Record<OptionalKey, boolean>>({
    nameUr: false,
    cnic: false,
    strn: false,
    contactName: false,
    houseNo: false,
    monthlyRent: false,
    email: false,
    meterNo: false,
  });
  const showRentalColumns = kind === "customer" && rentalBillEnabled;
  const columns = COLUMNS.filter(
    (column) =>
      (!column.rentalOnly || showRentalColumns) &&
      (!column.customerOnly || kind === "customer") &&
      (!column.optional || optionalOn[column.optional]),
  );
  const noun = kind === "customer" ? "client" : "vendor";
  const nouns = `${noun}s`;

  function newRow(values: BulkPartyRowInput = emptyValues()): GridRow {
    idRef.current += 1;
    return { id: idRef.current, values };
  }

  const [rows, setRows] = useState<GridRow[]>(() =>
    Array.from({ length: INITIAL_ROWS }, () => newRow()),
  );

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    focusCell(target.row, target.col);
  }, [rows]);

  function focusCell(row: number, col: number) {
    const el = gridRef.current?.querySelector<HTMLElement>(
      `[data-grid-row="${row}"][data-grid-col="${col}"]`,
    );
    const target = el?.matches("input, textarea")
      ? el
      : (el?.querySelector<HTMLElement>('button[aria-pressed="true"]') ?? el?.querySelector<HTMLElement>("button"));
    target?.focus();
  }

  function toggleOptional(key: OptionalKey) {
    setOptionalOn((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  /** Hidden optional columns are not saved, so their values are cleared at save time. */
  function saveValues(values: BulkPartyRowInput): BulkPartyRowInput {
    return {
      ...values,
      nameUr: optionalOn.nameUr ? values.nameUr : "",
      contactName: optionalOn.contactName ? values.contactName : "",
      houseNo: showRentalColumns && optionalOn.houseNo ? (values.houseNo ?? "") : "",
      monthlyRent: showRentalColumns && optionalOn.monthlyRent ? (values.monthlyRent ?? "") : "",
      cnic: optionalOn.cnic ? values.cnic : "",
      strn: optionalOn.strn ? values.strn : "",
      email: optionalOn.email ? values.email : "",
      meterNo: kind === "customer" && optionalOn.meterNo ? (values.meterNo ?? "") : "",
    };
  }

  function updateValue(id: number, key: FieldKey, value: string) {
    const next =
      key === "strn"
        ? formatStrnInputAsYouType(value)
        : key === "cnic"
          ? formatCnicInputAsYouType(value)
          : key === "ntn"
            ? formatNtnInputAsYouType(value)
            : key === "phone"
              ? formatDisplayPhoneInput(value)
              : key === "monthlyRent"
                ? sanitizeRentCell(value)
                : value;
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, values: { ...row.values, [key]: next } } : row)),
    );
  }

  function addRows(count: number) {
    setRows((prev) => [...prev, ...Array.from({ length: count }, () => newRow())]);
  }

  function removeRow(id: number) {
    setRows((prev) => {
      const remaining = prev.filter((row) => row.id !== id);
      return remaining.length > 0 ? remaining : [newRow()];
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>, row: number, col: number) {
    if (event.nativeEvent.isComposing) return;
    // Dropdowns have no text caret, so Left and Right always move to the next cell.
    const field = event.currentTarget;
    const caret =
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;
    const atStart = !caret || (caret.selectionStart === 0 && caret.selectionEnd === 0);
    const atEnd =
      !caret || (caret.selectionStart === caret.value.length && caret.selectionEnd === caret.value.length);

    switch (event.key) {
      case "ArrowDown":
        if (row < rows.length - 1) {
          event.preventDefault();
          focusCell(row + 1, col);
        }
        break;
      case "ArrowUp":
        if (row > 0) {
          event.preventDefault();
          focusCell(row - 1, col);
        }
        break;
      case "ArrowLeft":
        if (atStart && col > 0) {
          event.preventDefault();
          focusCell(row, col - 1);
        }
        break;
      case "ArrowRight":
        if (atEnd && col < columns.length - 1) {
          event.preventDefault();
          focusCell(row, col + 1);
        }
        break;
      case "Enter":
        event.preventDefault();
        if (row < rows.length - 1) {
          focusCell(row + 1, col);
        } else {
          pendingFocus.current = { row: row + 1, col };
          addRows(1);
        }
        break;
      default:
        break;
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLElement>, row: number, col: number) {
    const text = event.clipboardData.getData("text/plain");
    // A single value pastes normally; only tab or newline text is treated as a block from Excel.
    if (!/[\t\n\r]/.test(text)) return;
    event.preventDefault();

    const lines = text.replace(/\r/g, "").split("\n");
    if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    const matrix = lines.map((line) => line.split("\t"));

    setRows((prev) => {
      const next = prev.map((item) => ({ ...item, values: { ...item.values } }));
      matrix.forEach((cells, offset) => {
        const target = row + offset;
        while (next.length <= target) next.push(newRow());
        cells.forEach((value, step) => {
          const column = columns[col + step];
          if (!column) return;
          const trimmed = value.trim();
          if (column.options) {
            // Dropdown cells only take a listed value, matched without regard to case or the short label.
            const lower = trimmed.toLowerCase();
            const match = column.options.find(
              (option) =>
                option.value !== "" &&
                (option.value.toLowerCase() === lower || option.label.toLowerCase().replace(/\.$/, "") === lower),
            );
            if (match) next[target]!.values[column.key] = match.value;
            return;
          }
          const formatted =
            column.key === "strn"
              ? formatStrnInputAsYouType(trimmed)
              : column.key === "cnic"
                ? formatCnicInputAsYouType(trimmed)
                : column.key === "ntn" && trimmed.replace(/\D/g, "").length <= 8
                  ? formatNtnInputAsYouType(trimmed)
                  : column.key === "phone"
                    ? formatDisplayPhoneInput(trimmed)
                    : column.key === "monthlyRent"
                      ? sanitizeRentCell(trimmed)
                      : trimmed;
          next[target]!.values[column.key] = formatted;
        });
      });
      return next;
    });
  }

  /** Every row's check result, recomputed as the grid changes. */
  const checks = useMemo(
    () =>
      rows.map((row) =>
        checkRow(
          kind,
          {
            ...row.values,
            nameUr: optionalOn.nameUr ? row.values.nameUr : "",
            contactName: optionalOn.contactName ? row.values.contactName : "",
            houseNo: showRentalColumns && optionalOn.houseNo ? (row.values.houseNo ?? "") : "",
            monthlyRent: showRentalColumns && optionalOn.monthlyRent ? (row.values.monthlyRent ?? "") : "",
            cnic: optionalOn.cnic ? row.values.cnic : "",
            strn: optionalOn.strn ? row.values.strn : "",
            email: optionalOn.email ? row.values.email : "",
            meterNo: kind === "customer" && optionalOn.meterNo ? (row.values.meterNo ?? "") : "",
          },
          showRentalColumns,
        ),
      ),
    [kind, optionalOn, rows, showRentalColumns],
  );
  const readyCount = checks.filter((check) => check.status === "ready").length;
  const warnCount = checks.filter((check) => check.status === "warn").length;
  const fixCount = checks.filter((check) => check.status === "fix").length;
  const emptyCount = checks.filter((check) => check.status === "empty").length;
  const savable = readyCount + warnCount;

  useEffect(() => {
    onSavableCount?.(savable + fixCount);
  }, [fixCount, onSavableCount, savable]);

  function handleSave() {
    const submitted = rows
      .map((row, rowIndex) => ({ row, rowIndex, values: saveValues(row.values), check: checks[rowIndex]! }))
      .filter((item) => item.check.status === "ready" || item.check.status === "warn");
    if (submitted.length === 0) {
      toast.error("Enter at least one record first.");
      return;
    }

    startTransition(async () => {
      const result = await bulkSavePartyRows(
        kind,
        submitted.map((item) => item.values),
      );
      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      const savedIds = new Set<number>();
      const problems: { rowNumber: number; message: string }[] = [];
      for (const item of result.results) {
        const source = submitted[item.index];
        if (!source) continue;
        if (item.status === "created") savedIds.add(source.row.id);
        else problems.push({ rowNumber: source.rowIndex + 1, message: item.message });
      }

      setRows((prev) => {
        const kept = prev.filter((row) => !savedIds.has(row.id));
        return kept.length > 0 ? kept : Array.from({ length: INITIAL_ROWS }, () => newRow());
      });

      if (result.created > 0) {
        toast.success(`${result.created} ${label.toLowerCase()} saved.`);
        router.refresh();
      }
      if (problems.length > 0) {
        const shown = problems.slice(0, 3).map((problem) => `Row ${problem.rowNumber}: ${problem.message}`);
        if (problems.length > shown.length) shown.push(`and ${problems.length - shown.length} more`);
        toast.warning(`${problems.length} row${problems.length === 1 ? "" : "s"} not saved`, {
          description: shown.join("\n"),
        });
      }
    });
  }

  const total = Math.max(1, rows.length);
  const readyPct = Math.round((savable / total) * 100);
  const fixPct = Math.round((fixCount / total) * 100);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-2.5 rounded-[20px] bg-[var(--color-forest)] px-5 py-4 text-white lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-wider text-[#bfe3cf] uppercase">Ready to save</span>
            {warnCount > 0 ? (
              <span className="text-[11px] text-[#f6e2b4]">{warnCount} incomplete</span>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl leading-none font-bold tracking-tight tabular-nums">{savable}</span>
              <span className="text-xs text-[#d6efe0]">{savable === 1 ? `${noun} ready` : `${nouns} ready`}</span>
            </div>
            <Button
              type="button"
              onClick={handleSave}
              disabled={pending || savable === 0}
              className="h-9 shrink-0 rounded-xl border-0 bg-[#d9edbf] px-3.5 text-xs font-semibold text-[#131313] hover:bg-[#e6f4d1] disabled:opacity-45"
            >
              {pending ? "Saving…" : savable === 0 ? "Nothing to save" : `Save ${savable} ${savable === 1 ? noun : nouns}`}
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden>
              <div className="bg-[#d9edbf] transition-all" style={{ width: `${readyPct}%` }} />
              <div className="bg-[#f6b3a8] transition-all" style={{ width: `${fixPct}%` }} />
            </div>
            <div className="flex flex-wrap gap-x-3.5 gap-y-0.5 text-[11px] text-[#d6efe0]">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-[#d9edbf]" aria-hidden />
                {savable} ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-[#f6b3a8]" aria-hidden />
                {fixCount} need a fix
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-white/40" aria-hidden />
                {emptyCount} empty
              </span>
            </div>
          </div>
        </div>

        <div className="bg-card flex flex-col justify-between gap-2.5 rounded-[20px] border px-5 py-4 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex items-center gap-2">
              <ClipboardPaste className="size-4 shrink-0 text-[var(--color-violet-deep)]" aria-hidden />
              <span className="text-sm font-bold">Paste from Excel</span>
            </div>
            <span className="text-muted-foreground text-xs">Paste into first Name cell</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {columns.map((item) => item.label.replace(" *", "")).map((column, index) => (
              <span
                key={column}
                className={cn(
                  "inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-semibold",
                  index === 0
                    ? "bg-[var(--color-violet-soft)] text-[#3d2a9c]"
                    : "bg-muted text-foreground/80",
                )}
              >
                {column}
              </span>
            ))}
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px]">
            <span className="inline-flex items-center gap-1">
              <Kbd>Enter</Kbd> next row
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>←</Kbd>
              <Kbd>→</Kbd> cells
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> rows
            </span>
          </div>
        </div>

        <div className="bg-card flex flex-col justify-between gap-2 rounded-[20px] border px-5 py-4 lg:col-span-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-[var(--color-forest)]" aria-hidden />
            <span className="text-sm font-bold">What counts as ready</span>
          </div>
          <div className="text-muted-foreground flex flex-col gap-1 text-xs leading-snug">
            <p>
              <span className="text-foreground font-semibold">Save:</span> Name only (warnings still save).
            </p>
            <p>
              <span className="text-foreground font-semibold">FBR:</span> Province, address &amp; 7-digit NTN or 13-digit CNIC.
            </p>
          </div>
        </div>
      </div>

      <section className="bg-card w-full min-w-0 overflow-hidden rounded-3xl border">
        <div className="flex flex-wrap items-center justify-between gap-3.5 px-6 py-5 max-md:px-4">
          {tabs}
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="outline" className="h-11 rounded-2xl" />}>
                Columns
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Optional columns</DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                {OPTIONAL_COLUMNS.filter(
                  (column) =>
                    (!column.rentalOnly || showRentalColumns) && (!column.customerOnly || kind === "customer"),
                ).map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.key}
                    checked={optionalOn[column.optional!]}
                    closeOnClick={false}
                    onCheckedChange={() => toggleOptional(column.optional!)}
                  >
                    {column.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <p className="text-muted-foreground px-2 pt-2 pb-1 text-xs leading-relaxed">
                  Shown only when ticked. Hidden columns are left blank on save.
                </p>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button type="button" variant="outline" className="h-11 gap-2 rounded-2xl" onClick={() => addRows(1)}>
              <Plus className="size-4" aria-hidden />
              Add row
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-2 rounded-2xl"
              onClick={() => addRows(BULK_ADD_ROWS)}
            >
              <Plus className="size-4" aria-hidden />
              Add {BULK_ADD_ROWS} rows
            </Button>
          </div>
        </div>

        <div ref={gridRef} className="party-grid-scroll max-w-full overflow-x-scroll overflow-y-hidden">
          <table className="w-full table-auto border-collapse text-sm">
            <thead className="bg-muted/40 text-left">
              <tr className="border-y">
                <th className="w-12 py-3 pr-1 pl-6 text-center text-xs font-semibold tracking-wide uppercase">#</th>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    className="text-muted-foreground px-2 py-3 text-xs font-semibold tracking-wide whitespace-nowrap uppercase"
                  >
                    {column.label}
                  </th>
                ))}
                <th className="w-12 px-2 py-3 pr-4" aria-label="Remove row" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => {
                const check = checks[rowIndex]!;
                return (
                  <FragmentRow key={row.id}>
                    <tr className={cn("transition-colors hover:bg-muted/20", check.message ? "" : "border-b")}>
                      <td className="pt-3 pr-1 pb-2 pl-6 text-center align-top">
                        {check.status === "ready" ? (
                          <span
                            role="img"
                            aria-label="Ready"
                            className="inline-flex size-6 items-center justify-center rounded-full bg-[#e0f0e6] text-[#115c3a] dark:bg-[#1f3d30] dark:text-[#cdebd6]"
                          >
                            <Check className="size-3.5" aria-hidden />
                          </span>
                        ) : check.status === "warn" ? (
                          <span
                            role="img"
                            aria-label="Saves, but incomplete"
                            className="inline-flex size-6 items-center justify-center rounded-full bg-[#fdf0d2] text-[#724600] dark:bg-[#4a3a17] dark:text-[#f6e2b4]"
                          >
                            <AlertTriangle className="size-3.5" aria-hidden />
                          </span>
                        ) : check.status === "fix" ? (
                          <span
                            role="img"
                            aria-label="Needs a fix"
                            className="inline-flex size-6 items-center justify-center rounded-full bg-[#fde3de] text-[#9a2b1d] dark:bg-[#4a2420] dark:text-[#f6c9c1]"
                          >
                            <AlertTriangle className="size-3.5" aria-hidden />
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs tabular-nums">{rowIndex + 1}</span>
                        )}
                      </td>
                      {columns.map((column, colIndex) => (
                        <td
                          key={column.key}
                          className="px-1 py-1.5 align-top"
                          style={
                            column.key === "name" || column.key === "address" ? { minWidth: "11rem" } : undefined
                          }
                        >
                          {column.options && column.segmented ? (
                            // Capture phase: the grid handles arrows and Enter before the buttons do.
                            <div
                              data-grid-row={rowIndex}
                              data-grid-col={colIndex}
                              className={cn(column.width, "w-full")}
                              onKeyDownCapture={(event) => {
                                if (!GRID_KEYS.includes(event.key)) return;
                                event.preventDefault();
                                event.stopPropagation();
                                handleKeyDown(event, rowIndex, colIndex);
                              }}
                            >
                              <PartySegmented
                                ariaLabel={`${column.label} row ${rowIndex + 1}`}
                                value={row.values[column.key] ?? ""}
                                options={column.options}
                                onChange={(value) => updateValue(row.id, column.key, value)}
                                buttonClassName="min-h-9"
                              />
                            </div>
                          ) : column.options ? (
                            // Capture phase: the grid handles arrows and Enter before the menu does.
                            <div
                              data-grid-row={rowIndex}
                              data-grid-col={colIndex}
                              className={cn(column.width, "w-full")}
                              onKeyDownCapture={(event) => {
                                if (!GRID_KEYS.includes(event.key)) return;
                                // Keys pressed inside the open menu (rendered in a portal) belong to the menu.
                                if (!event.currentTarget.contains(event.target as Node)) return;
                                const trigger = event.currentTarget.querySelector<HTMLButtonElement>("button");
                                const open = trigger?.getAttribute("aria-expanded") === "true";
                                if (open) return;
                                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                  // Up and Down open the dropdown so its options can be picked from the keyboard.
                                  event.preventDefault();
                                  event.stopPropagation();
                                  trigger?.click();
                                  return;
                                }
                                event.stopPropagation();
                                handleKeyDown(event, rowIndex, colIndex);
                              }}
                            >
                              <ErpDropdown
                                size="sm"
                                className="h-9 min-h-9 w-full rounded-md text-sm"
                                matchTriggerWidth
                                aria-label={`${column.label} row ${rowIndex + 1}`}
                                value={row.values[column.key] || NONE}
                                options={column.options.map((option) => ({
                                  value: option.value || NONE,
                                  label: option.label,
                                }))}
                                onChange={(value) => updateValue(row.id, column.key, value === NONE ? "" : value)}
                              />
                            </div>
                          ) : column.wrap ? (
                            <WrapCell
                              data-grid-row={rowIndex}
                              data-grid-col={colIndex}
                              aria-label={`${column.label} row ${rowIndex + 1}`}
                              value={row.values[column.key] ?? ""}
                              onChange={(event) => updateValue(row.id, column.key, event.target.value)}
                              onKeyDown={(event) => handleKeyDown(event, rowIndex, colIndex)}
                              suppressHydrationWarning
                              onPaste={(event) => handlePaste(event, rowIndex, colIndex)}
                              placeholder={column.placeholder}
                              autoComplete="off"
                              spellCheck={false}
                              dir={column.key === "nameUr" ? "auto" : undefined}
                              className={cn(
                                column.width,
                                "min-h-9 w-full min-w-0 resize-none overflow-hidden rounded-xl border bg-transparent px-2.5 py-1.5 leading-5 break-words whitespace-pre-wrap outline-none focus:border-ring focus:bg-background",
                              )}
                            />
                          ) : column.key === "phone" ? (
                            (() => {
                              const phoneValue = row.values.phone;
                              const badge = detectPhoneBadge(phoneValue);
                              const phoneInvalid = Boolean(phoneValue.trim()) && partyPhoneLengthIssue(phoneValue) !== null;
                              return (
                                <div className={cn(column.width, "relative")}>
                                  <input
                                    data-grid-row={rowIndex}
                                    data-grid-col={colIndex}
                                    aria-label={`${column.label} row ${rowIndex + 1}`}
                                    aria-invalid={phoneInvalid || undefined}
                                    value={phoneValue}
                                    onChange={(event) => updateValue(row.id, column.key, event.target.value)}
                                    onKeyDown={(event) => handleKeyDown(event, rowIndex, colIndex)}
                                    // suppressHydrationWarning: form-filler extensions add attributes such as fdprocessedid before hydration.
                                    suppressHydrationWarning
                                    onPaste={(event) => handlePaste(event, rowIndex, colIndex)}
                                    inputMode={column.inputMode}
                                    placeholder={column.placeholder}
                                    maxLength={column.maxLength}
                                    autoComplete="off"
                                    spellCheck={false}
                                    className={cn(
                                      "h-9 w-full min-w-0 rounded-xl border bg-transparent pl-2.5 tabular-nums outline-none focus:bg-background",
                                      badge ? "pr-12" : "pr-2.5",
                                      phoneInvalid
                                        ? "border-destructive/70 focus:border-destructive"
                                        : "focus:border-ring",
                                    )}
                                  />
                                  {badge ? (
                                    <span
                                      title={badge.title}
                                      className={cn(
                                        "pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-md px-1.5 py-0.5 text-[10px] leading-none font-bold tracking-wide",
                                        badge.code === "PK"
                                          ? "bg-[#e0f0e6] text-[#115c3a] dark:bg-[#1f3d30] dark:text-[#cdebd6]"
                                          : badge.code === "SA"
                                            ? "bg-[var(--color-violet-soft)] text-[#3d2a9c] dark:bg-[#3a3170] dark:text-[#e4defb]"
                                            : "bg-muted text-muted-foreground",
                                      )}
                                    >
                                      {badge.code}
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })()
                          ) : (
                            <input
                              data-grid-row={rowIndex}
                              data-grid-col={colIndex}
                              aria-label={`${column.label} row ${rowIndex + 1}`}
                              value={row.values[column.key] ?? ""}
                              onChange={(event) => updateValue(row.id, column.key, event.target.value)}
                              onKeyDown={(event) => handleKeyDown(event, rowIndex, colIndex)}
                              // suppressHydrationWarning: form-filler extensions add attributes such as fdprocessedid before hydration.
                              suppressHydrationWarning
                              onPaste={(event) => handlePaste(event, rowIndex, colIndex)}
                              inputMode={column.inputMode}
                              placeholder={column.placeholder}
                              maxLength={column.maxLength}
                              autoComplete="off"
                              spellCheck={false}
                              className={`${column.width} h-9 ${column.fit ? "" : "w-full "}min-w-0 rounded-xl border bg-transparent px-2.5 tabular-nums outline-none focus:border-ring focus:bg-background`}
                            />
                          )}
                        </td>
                      ))}
                      <td className="py-1.5 pr-4 pl-1 text-center align-top">
                        <button
                          type="button"
                          suppressHydrationWarning
                          onClick={() => removeRow(row.id)}
                          className="text-muted-foreground hover:text-foreground inline-flex size-9 cursor-pointer items-center justify-center rounded-lg"
                          aria-label={`Remove row ${rowIndex + 1}`}
                        >
                          <X className="size-4" aria-hidden />
                        </button>
                      </td>
                    </tr>
                    {check.message ? (
                      <tr className="border-b">
                        <td />
                        <td colSpan={columns.length + 1} className="pr-4 pb-2.5 pl-2.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 text-xs font-semibold",
                              check.status === "fix"
                                ? "text-[#9a2b1d] dark:text-[#f6c9c1]"
                                : "text-[#724600] dark:text-[#f6e2b4]",
                            )}
                          >
                            <AlertTriangle className="size-3 shrink-0" aria-hidden />
                            {check.status === "warn" ? "Saves, but: " : ""}
                            {check.message}
                          </span>
                        </td>
                      </tr>
                    ) : null}
                  </FragmentRow>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground px-6 py-4 text-[13px] max-md:px-4">
          Rows left blank are ignored. Hidden columns are not saved.
        </p>
      </section>
    </div>
  );
}

/** Groups a row with its message line under one key without adding a DOM wrapper. */
function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
