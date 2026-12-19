/**
 * Per-company Collection Board layout: order, names and visibility of the columns, plus custom columns.
 * Built-in columns are the receivable statuses and Monthly. A custom column is a lane a receivable is
 * placed in with `Receivable.boardStage`; its status and every workflow rule are left alone.
 */
/** "attention" is the computed Attention needed lane. It is always the first column. */
export const BOARD_BUILTIN_KEYS = ["attention", "pending", "invoiced", "sent", "in_process", "paid", "disputed", "monthly", "recurring", "bank_statement"] as const;
const ATTENTION_KEY = "attention";
/** `AppSetting` key that stores a company's board layout. */
export const BOARD_LAYOUT_SETTING_KEY = "collections_board_layout";
export const MAX_BOARD_COLUMNS = 20;
export const MAX_BOARD_LABEL_LENGTH = 30;
export const CUSTOM_COLUMN_PATTERN = /^c_[a-z0-9]{4,12}$/;

export type BoardLayoutColumn = { key: string; label: string; hidden: boolean };
/** `removedBuiltIns`: built-in columns the company deleted. They are not added back when the layout loads. */
export type BoardLayout = { columns: BoardLayoutColumn[]; removedBuiltIns?: string[] };

/** The built-in bank lane is never listed; the Monthly lane was retired for Recurring Invoicing. Moved bank receivables use the company's "Bank statements" column instead. */
const HIDDEN_BUILTIN_KEYS = new Set<string>(["bank_statement", "monthly"]);

/** Colours handed to custom columns in turn. */
export const CUSTOM_COLUMN_COLORS = ["#2563EB", "#C2410C", "#7C3AED", "#BE185D", "#0E7490", "#4D7C0F"] as const;

export const isCustomColumnKey = (key: string) => CUSTOM_COLUMN_PATTERN.test(key);
export const isBuiltInColumnKey = (key: string) => (BOARD_BUILTIN_KEYS as readonly string[]).includes(key);

export function newCustomColumnKey(): string {
  const random = Math.random().toString(36).slice(2, 8).padEnd(6, "0");
  return `c_${random}`;
}

export function customColumnColor(key: string): string {
  let sum = 0;
  for (const char of key) sum += char.charCodeAt(0);
  return CUSTOM_COLUMN_COLORS[sum % CUSTOM_COLUMN_COLORS.length]!;
}

/** Default labels come from the caller so this file stays free of the status table. */
export function defaultBoardLayout(labels: Record<string, string>): BoardLayout {
  return { columns: BOARD_BUILTIN_KEYS.filter((key) => !HIDDEN_BUILTIN_KEYS.has(key)).map((key) => ({ key, label: labels[key] ?? key, hidden: false })) };
}

const cleanLabel = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_BOARD_LABEL_LENGTH) : "");

/**
 * Always usable: custom keys valid and unique, built-in columns present once unless the company deleted them,
 * and at least one column visible when any column is left.
 */
export function sanitizeBoardLayout(input: unknown, labels: Record<string, string>): BoardLayout {
  const source = input && typeof input === "object" ? (input as { columns?: unknown; removedBuiltIns?: unknown }) : {};
  const raw = source.columns;
  const removedBuiltIns = (Array.isArray(source.removedBuiltIns) ? source.removedBuiltIns : [])
    .filter((key): key is string => typeof key === "string" && isBuiltInColumnKey(key));
  const removed = new Set<string>(removedBuiltIns);
  const seen = new Set<string>();
  const columns: BoardLayoutColumn[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const key = typeof entry.key === "string" ? entry.key : "";
    if (seen.has(key) || HIDDEN_BUILTIN_KEYS.has(key) || !(isBuiltInColumnKey(key) || isCustomColumnKey(key))) continue;
    const label = cleanLabel(entry.label) || (isBuiltInColumnKey(key) ? labels[key] ?? key : "");
    if (!label) continue;
    seen.add(key);
    columns.push({ key, label, hidden: entry.hidden === true });
    if (columns.length >= MAX_BOARD_COLUMNS) break;
  }
  // Built-in columns a saved layout predates are added back, unless the company deleted them.
  // Attention needed goes to the left, the rest to the right.
  for (const key of BOARD_BUILTIN_KEYS) {
    if (seen.has(key) || removed.has(key) || HIDDEN_BUILTIN_KEYS.has(key)) continue;
    const column = { key, label: labels[key] ?? key, hidden: false };
    if (key === ATTENTION_KEY) columns.unshift(column);
    else columns.push(column);
  }
  if (columns.length > 0 && columns.every((column) => column.hidden)) columns[0] = { ...columns[0]!, hidden: false };
  return { columns, removedBuiltIns: [...removed] };
}

export function parseBoardLayout(stored: string | null | undefined, labels: Record<string, string>): BoardLayout {
  if (!stored) return defaultBoardLayout(labels);
  try {
    return sanitizeBoardLayout(JSON.parse(stored), labels);
  } catch {
    return defaultBoardLayout(labels);
  }
}

/** A message when the layout cannot be saved, else null. Labels must be unique, ignoring case. */
export function boardLayoutProblem(layout: BoardLayout): string | null {
  const names = new Set<string>();
  for (const column of layout.columns) {
    const name = column.label.trim().toLowerCase();
    if (!name) return "Every column needs a name.";
    if (names.has(name)) return `Two columns are called “${column.label}”. Give each column its own name.`;
    names.add(name);
  }
  if (layout.columns.length > MAX_BOARD_COLUMNS) return `Keep up to ${MAX_BOARD_COLUMNS} columns.`;
  if (layout.columns.every((column) => column.hidden)) return "Keep at least one column visible.";
  return null;
}
