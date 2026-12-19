/**
 * Chart of Accounts rules shared by the server actions and the Chart of Accounts workspace.
 * Pure data and helpers only, so client components can import it.
 */

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export type AccountTypeMeta = {
  id: AccountType;
  label: string;
  single: string;
  /** Inclusive code range this type lives in. */
  range: readonly [number, number];
  /** Debit-normal types grow with debits. */
  normal: "Debit" | "Credit";
  hint: string;
  /** Tailwind classes: light and dark tint / strong ink / dot, so the page works in both themes. */
  tint: string;
  strong: string;
  dot: string;
  ring: string;
};

export const ACCOUNT_TYPES: readonly AccountTypeMeta[] = [
  {
    id: "asset",
    label: "Assets",
    single: "Asset",
    range: [1000, 1999],
    normal: "Debit",
    hint: "Things the company owns or is owed: cash, bank, stock, receivables.",
    tint: "bg-[#E6E1FA] dark:bg-[#2A2447]",
    strong: "text-[#4B35B8] dark:text-[#C9BEFF]",
    dot: "bg-[#7B61FF]",
    ring: "ring-[#4B35B8] dark:ring-[#C9BEFF]",
  },
  {
    id: "liability",
    label: "Liabilities",
    single: "Liability",
    range: [2000, 2999],
    normal: "Credit",
    hint: "What the company owes: suppliers, taxes payable, salaries due.",
    tint: "bg-[#FFE7C7] dark:bg-[#40301A]",
    strong: "text-[#8A4B00] dark:text-[#FFC980]",
    dot: "bg-[#E58A00]",
    ring: "ring-[#8A4B00] dark:ring-[#FFC980]",
  },
  {
    id: "equity",
    label: "Equity",
    single: "Equity",
    range: [3000, 3999],
    normal: "Credit",
    hint: "The owners’ stake: capital and retained earnings.",
    tint: "bg-[#D5EEE6] dark:bg-[#17362D]",
    strong: "text-[#0F5C45] dark:text-[#8DE0C1]",
    dot: "bg-[#1E9E76]",
    ring: "ring-[#0F5C45] dark:ring-[#8DE0C1]",
  },
  {
    id: "income",
    label: "Income",
    single: "Income",
    range: [4000, 4999],
    normal: "Credit",
    hint: "Revenue earned from sales and other sources.",
    tint: "bg-[#E3F5A8] dark:bg-[#35400F]",
    strong: "text-[#3F5A00] dark:text-[#D2EE82]",
    dot: "bg-[#8DB600]",
    ring: "ring-[#3F5A00] dark:ring-[#D2EE82]",
  },
  {
    id: "expense",
    label: "Expenses",
    single: "Expense",
    range: [5000, 5999],
    normal: "Debit",
    hint: "Costs of running the business: stock sold, pay, rent, utilities.",
    tint: "bg-[#FAD9DF] dark:bg-[#43202A]",
    strong: "text-[#A3243F] dark:text-[#FFA9BB]",
    dot: "bg-[#E0476A]",
    ring: "ring-[#A3243F] dark:ring-[#FFA9BB]",
  },
] as const;

export function accountTypeMeta(type: string): AccountTypeMeta {
  return ACCOUNT_TYPES.find((t) => t.id === type) ?? ACCOUNT_TYPES[0]!;
}

export function isAccountType(value: string): value is AccountType {
  return ACCOUNT_TYPES.some((t) => t.id === value);
}

/**
 * Codes that posting, cash and payroll look up by number (see `posting.ts`, `masters.ts`, `hr.ts`).
 * They stay in the chart: the code and delete are locked, the name can still change.
 */
export const SYSTEM_ACCOUNT_CODES: ReadonlySet<string> = new Set([
  "1000",
  "1010",
  "1100",
  "1200",
  "2000",
  "2100",
  "4000",
  "5000",
  "5100",
]);

export function isSystemAccountCode(code: string): boolean {
  return SYSTEM_ACCOUNT_CODES.has(code);
}

export type ChartAccount = {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
};

/** Parents first (by code), each followed by its sub-accounts (by code). */
export function orderAccounts<T extends ChartAccount>(rows: T[], type: string): T[] {
  const ofType = rows.filter((r) => r.type === type);
  const ids = new Set(ofType.map((r) => r.id));
  const byCode = (a: T, b: T) => a.code.localeCompare(b.code, undefined, { numeric: true });
  const tops: T[] = [];
  const childrenByParent = new Map<string, T[]>();

  for (const row of ofType) {
    if (!row.parentId || !ids.has(row.parentId)) {
      tops.push(row);
    } else {
      const list = childrenByParent.get(row.parentId);
      if (list) list.push(row);
      else childrenByParent.set(row.parentId, [row]);
    }
  }

  tops.sort(byCode);
  const out: T[] = [];
  for (const top of tops) {
    out.push(top);
    const children = childrenByParent.get(top.id);
    if (children) {
      children.sort(byCode);
      for (const child of children) out.push(child);
    }
  }
  return out;
}

/** Next free code inside the type's inclusive range: sub-accounts step by 10 from parent, top-level by 100. */
export function suggestAccountCode(rows: ChartAccount[], type: string, parentId: string | null): string {
  const meta = accountTypeMeta(type);
  const [minCode, maxCode] = meta.range;
  const taken = new Set(rows.map((r) => r.code));
  const ofType = rows.filter((r) => r.type === type);

  if (parentId) {
    const parent = rows.find((r) => r.id === parentId);
    const parentNum = Number(parent?.code);
    const family = [parent, ...rows.filter((r) => r.parentId === parentId)]
      .map((r) => Number(r?.code))
      .filter((n) => Number.isFinite(n));
    const start = Math.max(minCode, (family.length ? Math.max(...family) : minCode) + 10);
    for (let n = start; n <= maxCode; n += 10) {
      if (!taken.has(String(n))) return String(n);
    }
    if (Number.isFinite(parentNum)) {
      const familyMax = Math.min(maxCode, parentNum + 99);
      for (let n = Math.max(minCode, parentNum + 1); n <= familyMax; n += 1) {
        if (!taken.has(String(n))) return String(n);
      }
    }
  } else {
    const tops = ofType
      .filter((r) => !r.parentId)
      .map((r) => Number(r.code))
      .filter((n) => Number.isFinite(n));
    const max = tops.length ? Math.max(...tops) : minCode - 100;
    const ideal = (Math.floor(max / 100) + 1) * 100;
    for (let n = Math.max(minCode, ideal); n <= maxCode; n += 10) {
      if (!taken.has(String(n))) return String(n);
    }
    for (let n = minCode; n <= maxCode; n += 100) {
      if (!taken.has(String(n))) return String(n);
    }
  }

  for (let n = minCode; n <= maxCode; n += 10) {
    if (!taken.has(String(n))) return String(n);
  }
  for (let n = minCode; n <= maxCode; n += 1) {
    if (!taken.has(String(n))) return String(n);
  }
  return String(minCode);
}

export function validateAccountCode(code: string, type: string): string | null {
  if (!/^\d{3,6}$/.test(code)) return "Enter a numeric code of 3 to 6 digits.";
  const meta = accountTypeMeta(type);
  const n = Number(code);
  if (n < meta.range[0] || n > meta.range[1]) {
    return `${meta.label} codes run ${meta.range[0]}–${meta.range[1]}.`;
  }
  return null;
}

export type AccountTemplateId = "trading" | "services" | "manufacturing";

type TemplateRow = { code: string; name: string; type: AccountType; parent?: string };

const TRADING: TemplateRow[] = [
  { code: "1000", name: "Cash in Hand", type: "asset" },
  { code: "1010", name: "Bank — Current Account", type: "asset" },
  { code: "1100", name: "Accounts Receivable", type: "asset" },
  { code: "1200", name: "Inventory", type: "asset" },
  { code: "1300", name: "Sales Tax Receivable", type: "asset" },
  { code: "1500", name: "Fixed Assets", type: "asset" },
  { code: "1510", name: "Furniture & Fixtures", type: "asset", parent: "1500" },
  { code: "1520", name: "Computers & Equipment", type: "asset", parent: "1500" },
  { code: "2000", name: "Accounts Payable", type: "liability" },
  { code: "2100", name: "Sales Tax Payable", type: "liability" },
  { code: "2110", name: "Withholding Tax Payable", type: "liability" },
  { code: "2200", name: "Salaries Payable", type: "liability" },
  { code: "3000", name: "Owner’s Capital", type: "equity" },
  { code: "3100", name: "Retained Earnings", type: "equity" },
  { code: "4000", name: "Sales Revenue", type: "income" },
  { code: "4100", name: "Other Income", type: "income" },
  { code: "5000", name: "Cost of Goods Sold", type: "expense" },
  { code: "5100", name: "Salaries & Wages", type: "expense" },
  { code: "5200", name: "Rent", type: "expense" },
  { code: "5300", name: "Utilities", type: "expense" },
  { code: "5400", name: "Bank Charges", type: "expense" },
];

const SERVICES: TemplateRow[] = TRADING.filter((r) => r.code !== "1200").map((r) =>
  r.code === "4000"
    ? { ...r, name: "Service Revenue" }
    : r.code === "5000"
      ? { ...r, name: "Direct Costs" }
      : r,
);

const MANUFACTURING: TemplateRow[] = [
  ...TRADING,
  { code: "1210", name: "Raw Material", type: "asset", parent: "1200" },
  { code: "1220", name: "Work in Progress", type: "asset", parent: "1200" },
  { code: "1230", name: "Finished Goods", type: "asset", parent: "1200" },
  { code: "5010", name: "Direct Labour", type: "expense" },
  { code: "5020", name: "Factory Overheads", type: "expense" },
].sort((a, b) => Number(a.code) - Number(b.code)) as TemplateRow[];

export const ACCOUNT_TEMPLATES: Record<AccountTemplateId, TemplateRow[]> = {
  trading: TRADING,
  services: SERVICES,
  manufacturing: MANUFACTURING,
};

export const ACCOUNT_TEMPLATE_OPTIONS: {
  id: AccountTemplateId;
  title: string;
  description: string;
  recommended?: boolean;
}[] = [
  {
    id: "trading",
    title: "Trading & distribution",
    description: "Stock, receivables, sales tax and cost of goods sold. Fits most FBR-registered sellers.",
    recommended: true,
  },
  {
    id: "services",
    title: "Services",
    description: "No inventory. Fees, retainers, payroll and tax accounts.",
  },
  {
    id: "manufacturing",
    title: "Manufacturing",
    description: "Raw material, work in progress and finished goods on top of the trading set.",
  },
];

export const ACCOUNT_CSV_HEADERS = ["code", "name", "type"] as const;
