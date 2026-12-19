import type { ReceivableStatus } from "@/types/database";

/** Single source of truth for Collections status config (table, board, badges, charts, PDFs). */
export type ReceivableStatusConfig = {
  key: ReceivableStatus;
  label: string;
  /** Tailwind-safe hex fallback; prefer tokens where possible. */
  color: string;
  /** Soft background tint for badges/cards. */
  tint: string;
  description: string;
  /** Shown as a Kanban column (closed statuses live in the exceptions lane). */
  boardColumn: boolean;
};

export const RECEIVABLE_STATUSES: readonly ReceivableStatusConfig[] = [
  {
    key: "pending",
    label: "Pending",
    color: "#F5A524",
    tint: "rgba(245, 165, 36, 0.14)",
    description: "Owed, no invoice yet",
    boardColumn: true,
  },
  {
    key: "invoiced",
    label: "Invoice Ready",
    color: "#3B82F6",
    tint: "rgba(59, 130, 246, 0.12)",
    description: "PDF generated, not sent",
    boardColumn: true,
  },
  {
    key: "sent",
    label: "Sent",
    color: "#7C6CF0",
    tint: "rgba(124, 108, 240, 0.13)",
    description: "Delivered via WhatsApp/Email, awaiting response",
    boardColumn: true,
  },
  {
    key: "in_process",
    label: "Under Process",
    color: "#FB923C",
    tint: "rgba(251, 146, 60, 0.14)",
    description: "Acknowledged, partial payment, or payment processing",
    boardColumn: true,
  },
  {
    key: "paid",
    label: "Paid",
    color: "#22C55E",
    tint: "rgba(34, 197, 94, 0.13)",
    description: "Payment confirmed in full",
    boardColumn: true,
  },
  {
    key: "disputed",
    label: "Disputed",
    color: "#8B8FA3",
    tint: "rgba(139, 143, 163, 0.14)",
    description: "Client disputes the amount; needs review",
    boardColumn: false,
  },
  {
    key: "written_off",
    label: "Written Off",
    color: "#64748B",
    tint: "rgba(100, 116, 139, 0.14)",
    description: "Closed as uncollectable",
    boardColumn: false,
  },
] as const;

export const RECEIVABLE_STATUS_KEYS = RECEIVABLE_STATUSES.map((s) => s.key);

const statusMap = new Map(RECEIVABLE_STATUSES.map((s) => [s.key, s]));

export function statusConfig(status: string): ReceivableStatusConfig {
  return statusMap.get(status as ReceivableStatus) ?? RECEIVABLE_STATUSES[0];
}

export function isReceivableStatus(value: string): value is ReceivableStatus {
  return statusMap.has(value as ReceivableStatus);
}

/** Order used to detect forward vs backward board moves. */
const FORWARD_ORDER: ReceivableStatus[] = ["pending", "invoiced", "sent", "in_process", "paid"];

export function isBackwardMove(from: ReceivableStatus, to: ReceivableStatus): boolean {
  const a = FORWARD_ORDER.indexOf(from);
  const b = FORWARD_ORDER.indexOf(to);
  if (a === -1 || b === -1) return false; // moves to/from disputed & written_off are handled by role gates
  return b < a;
}

const BUSINESS_TIME_ZONE = "Asia/Karachi";

/** Calendar date in the business timezone. Due today is this date, not the host clock. */
export function businessDateIso(today = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(today);
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function calendarDaysBetween(dueDate: string, todayIso: string): number {
  const due = Date.parse(`${dueDate.slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(due) || Number.isNaN(today)) return 0;
  return Math.round((today - due) / 86_400_000);
}

/** Overdue is a computed flag, never a status. A due date of today is not overdue. */
export function isOverdue(row: { dueDate: string | null; status: string }, today = new Date()): boolean {
  if (!row.dueDate) return false;
  if (row.status === "paid" || row.status === "written_off") return false;
  return calendarDaysBetween(row.dueDate, businessDateIso(today)) > 0;
}

export function daysOverdue(dueDate: string | null, today = new Date()): number {
  if (!dueDate) return 0;
  return Math.max(0, calendarDaysBetween(dueDate, businessDateIso(today)));
}

export function outstandingOf(row: { amountTotal: number; amountPaid: number }): number {
  return Math.max(0, Number(row.amountTotal || 0) - Number(row.amountPaid || 0));
}

const AWAITING_PAYMENT_STATUSES = new Set<ReceivableStatus>(["invoiced", "sent", "in_process"]);

/** Owed and not fully paid — invoice sent, processing, or ready to send. */
export function isAwaitingPayment(row: { status: string; amountTotal: number; amountPaid: number }): boolean {
  if (!AWAITING_PAYMENT_STATUSES.has(row.status as ReceivableStatus)) return false;
  return outstandingOf(row) > 0.005;
}

export type AgeingBucket = "current" | "1-30" | "31-60" | "61-90" | "90+";

export function ageingBucket(dueDate: string | null, today = new Date()): AgeingBucket {
  const days = dueDate ? calendarDaysBetween(dueDate, businessDateIso(today)) : 0;
  if (days <= 0) return "current";
  if (days <= 30) return "1-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}
