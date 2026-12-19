"use client";

import { useMemo, useState } from "react";
import { AppLink as Link } from "@/components/loading/app-link";
import {
  AlertTriangle,
  ChevronDown,
  LayoutGrid,
  List as ListIcon,
  Check,
  Search,
} from "lucide-react";
import { companyTabHref } from "@/lib/superadmin-nav";
import { cn } from "@/lib/utils";
import { normalizeNtn } from "@/lib/format";
import { PlatformListFooter } from "@/components/platform/platform-list-footer";
import { PLATFORM_DEFAULT_PAGE_SIZE } from "@/components/platform/platform-list-toolbar";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { daysUntilNextPayment, type BillingCycle } from "@/lib/superadmin-company-ops";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { CompanyAvatar } from "@/components/superadmin/company-avatar";
import { CompanyCreateForm } from "@/components/superadmin/company-create-form";
import {
  CompanyActiveToggleButton,
  CompanyEnterButton,
} from "@/components/superadmin/company-row-actions";
import type { CompanyFbrPhase, CompanyRowFbrTone } from "@/lib/superadmin-company-ops";

const FILTER_CONTROL =
  "h-10 w-[9.25rem] shrink-0 rounded-full border-0 bg-card px-3 text-sm font-medium";

const PAYMENT_FILTER_OPTIONS = [
  { value: "all", label: "Payment: All" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
  { value: "overdue", label: "Overdue" },
  { value: "due_soon", label: "Due soon" },
  { value: "no_payment", label: "No payment" },
] as const;

const ADDED_FILTER_OPTIONS = [
  { value: "all", label: "Added: All" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last year" },
] as const;

const USERS_FILTER_OPTIONS = [
  { value: "all", label: "Users: All" },
  { value: "1", label: "1 user" },
  { value: "2-5", label: "2–5 users" },
  { value: "6-15", label: "6–15 users" },
  { value: "16+", label: "16+ users" },
] as const;

const SORT_OPTIONS = [
  { value: "name", label: "Sort: Name" },
  { value: "stage_desc", label: "Furthest along" },
  { value: "recent_desc", label: "Recent activity" },
  { value: "docs_desc", label: "Most documents" },
  { value: "sales_desc", label: "Sales (high)" },
  { value: "sales_asc", label: "Sales (low)" },
  { value: "purchases_desc", label: "Purchases (high)" },
  { value: "purchases_asc", label: "Purchases (low)" },
  { value: "users_desc", label: "Users (high)" },
  { value: "users_asc", label: "Users (low)" },
  { value: "added_desc", label: "Newest added" },
  { value: "added_asc", label: "Oldest added" },
] as const;

type PaymentFilter = (typeof PAYMENT_FILTER_OPTIONS)[number]["value"];
type AddedFilter = (typeof ADDED_FILTER_OPTIONS)[number]["value"];
type UsersFilter = (typeof USERS_FILTER_OPTIONS)[number]["value"];
type SortKey = (typeof SORT_OPTIONS)[number]["value"];

export type SuperadminCompanyRow = {
  id: string;
  name: string;
  tenantId: string;
  ntn: string;
  strn: string;
  email: string;
  phone: string;
  active: boolean;
  /** Whether the company has an uploaded logo (shown as its avatar in the table). */
  hasLogo: boolean;
  userCount: number;
  adminCount: number;
  userEmails: string[];
  addedDate: string | null;
  billingCycle: BillingCycle;
  lastPaidAt: string | null;
  amountPaid: number | null;
  salesTotal: number;
  purchaseTotal: number;
  documentCount: number;
  fiscalizedCount: number;
  fbrEnvironment: string | null;
  fbrTokenSaved: boolean;
  fbrPhase: CompanyFbrPhase;
  fbrRowTone: CompanyRowFbrTone;
  lastActivity?: string;
};

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function companyMatchesQuery(company: SuperadminCompanyRow, rawQuery: string) {
  const needle = rawQuery.trim().toLowerCase();
  if (!needle) return true;
  const ntnCompact = digitsOnly(normalizeNtn(company.ntn));
  const ntnNeedle = digitsOnly(needle);
  const phoneCompact = digitsOnly(company.phone);
  const phoneNeedle = digitsOnly(needle);

  const haystacks = [
    company.name,
    company.tenantId,
    company.ntn,
    company.strn,
    company.email,
    company.phone,
    ...company.userEmails,
  ];

  if (haystacks.some((part) => part && part.toLowerCase().includes(needle))) return true;
  if (ntnNeedle.length >= 3 && ntnCompact.includes(ntnNeedle)) return true;
  if (phoneNeedle.length >= 4 && phoneCompact.includes(phoneNeedle)) return true;
  return false;
}

function isWithinAddedDays(iso: string | null, days: number) {
  if (!iso?.trim()) return false;
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d >= start && d <= end;
}

function matchesUsersFilter(count: number, filter: UsersFilter) {
  switch (filter) {
    case "1":
      return count === 1;
    case "2-5":
      return count >= 2 && count <= 5;
    case "6-15":
      return count >= 6 && count <= 15;
    case "16+":
      return count >= 16;
    default:
      return true;
  }
}

function matchesPaymentFilter(
  company: Pick<SuperadminCompanyRow, "billingCycle" | "lastPaidAt">,
  filter: PaymentFilter
) {
  if (filter === "all") return true;
  if (filter === "monthly") return company.billingCycle === "monthly";
  if (filter === "yearly") return company.billingCycle === "yearly";
  if (filter === "no_payment") return !company.lastPaidAt?.trim();
  const days = daysUntilNextPayment(company.lastPaidAt, company.billingCycle);
  if (filter === "overdue") return days !== null && days < 0;
  if (filter === "due_soon") return days !== null && days >= 0 && days <= 14;
  return true;
}

function sortCompanies(rows: SuperadminCompanyRow[], sort: SortKey) {
  const list = [...rows];
  const byName = (a: SuperadminCompanyRow, b: SuperadminCompanyRow) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  const stageOf = (c: SuperadminCompanyRow) => stageIndex(c.fbrPhase);
  switch (sort) {
    case "stage_desc":
      return list.sort((a, b) => stageOf(b) - stageOf(a) || byName(a, b));
    case "recent_desc":
      return list.sort(
        (a, b) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "") || byName(a, b)
      );
    case "docs_desc":
      return list.sort((a, b) => b.documentCount - a.documentCount || byName(a, b));
    case "sales_desc":
      return list.sort((a, b) => b.salesTotal - a.salesTotal || byName(a, b));
    case "sales_asc":
      return list.sort((a, b) => a.salesTotal - b.salesTotal || byName(a, b));
    case "purchases_desc":
      return list.sort((a, b) => b.purchaseTotal - a.purchaseTotal || byName(a, b));
    case "purchases_asc":
      return list.sort((a, b) => a.purchaseTotal - b.purchaseTotal || byName(a, b));
    case "users_desc":
      return list.sort((a, b) => b.userCount - a.userCount || byName(a, b));
    case "users_asc":
      return list.sort((a, b) => a.userCount - b.userCount || byName(a, b));
    case "added_desc":
      return list.sort((a, b) => {
        const ad = a.addedDate ?? "";
        const bd = b.addedDate ?? "";
        if (ad !== bd) return bd.localeCompare(ad);
        return byName(a, b);
      });
    case "added_asc":
      return list.sort((a, b) => {
        const ad = a.addedDate ?? "9999-12-31";
        const bd = b.addedDate ?? "9999-12-31";
        if (ad !== bd) return ad.localeCompare(bd);
        return byName(a, b);
      });
    default:
      return list.sort(byName);
  }
}

type StageId = 0 | 1 | 2 | 3;

const STAGES: {
  id: StageId;
  label: string;
  bar: string;
  pill: string;
  dot: string;
}[] = [
  {
    id: 0,
    label: "Not started",
    bar: "#F28B82",
    pill: "bg-red-500/10 text-red-700 dark:text-red-300",
    dot: "bg-red-500",
  },
  {
    id: 1,
    label: "Testing",
    bar: "#8AB8F2",
    pill: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
    dot: "bg-blue-500",
  },
  {
    id: 2,
    label: "Sandbox done",
    bar: "#F2C85B",
    pill: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  {
    id: 3,
    label: "Live",
    bar: "#8BE0A6",
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
];



function stageIndex(phase: CompanyFbrPhase): StageId {
  switch (phase) {
    case "live":
      return 3;
    case "sandbox_done":
      return 2;
    case "sandbox_in_progress":
      return 1;
    default:
      return 0;
  }
}


function agoLabel(iso?: string | null) {
  if (!iso) return { ago: "No activity", date: "—" };
  const date = iso.slice(0, 10);
  const ms = Date.now() - Date.parse(iso);
  if (ms >= 0 && ms < 3600000) {
    const m = Math.floor(ms / 60000);
    return { ago: m < 1 ? "Just now" : `${m} min ago`, date };
  }
  const then = Date.parse(`${date}T00:00:00Z`);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const n = Math.max(0, Math.round((today - then) / 86400000));
  if (n === 0) return { ago: "Today", date };
  if (n === 1) return { ago: "Yesterday", date };
  return { ago: `${n} days ago`, date };
}

function envLabel(env: string | null) {
  if (!env) return "—";
  return env.charAt(0).toUpperCase() + env.slice(1).toLowerCase();
}

const CELL_GRID =
  "grid grid-cols-[minmax(220px,1.8fr)_160px_64px_130px_100px_100px_132px] gap-4";

function StageSteps({ stage, className }: { stage: StageId; className?: string }) {
  return (
    <span className={cn("flex gap-[3px]", className)} aria-hidden>
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className="h-[5px] flex-1 rounded-[3px]"
          style={{ background: stage >= n ? STAGES[n].bar : undefined }}
          data-empty={stage >= n ? undefined : ""}
        />
      ))}
    </span>
  );
}

function StagePill({ stage }: { stage: StageId }) {
  const meta = STAGES[stage];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-[7px] rounded-full px-2.5 py-1 text-[13px] font-semibold",
        meta.pill
      )}
    >
      <span className={cn("size-[7px] rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

const STEP_TRACK = "[&>[data-empty]]:bg-[var(--color-border-subtle)]";

export function SuperadminCompaniesList({ companies }: { companies: SuperadminCompanyRow[] }) {
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | StageId>("all");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [addedFilter, setAddedFilter] = useState<AddedFilter>("all");
  const [usersFilter, setUsersFilter] = useState<UsersFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [view, setView] = useState<"list" | "cards">("list");
  const [moreFilters, setMoreFilters] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(PLATFORM_DEFAULT_PAGE_SIZE);

  const totals = useMemo(() => {
    const counts: Record<StageId, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
    let docs = 0;
    let fisc = 0;
    let users = 0;
    let admins = 0;
    for (const c of companies) {
      counts[stageIndex(c.fbrPhase)]++;
      docs += c.documentCount;
      fisc += c.fiscalizedCount;
      users += c.userCount;
      admins += c.adminCount;
    }
    return { counts, docs, fisc, users, admins };
  }, [companies]);

  const filtered = useMemo(() => {
    const addedDays = addedFilter === "all" ? null : Number.parseInt(addedFilter, 10);
    const narrowed = companies.filter((company) => {
      if (stageFilter !== "all" && stageIndex(company.fbrPhase) !== stageFilter) return false;
      if (!companyMatchesQuery(company, query)) return false;
      if (!matchesPaymentFilter(company, paymentFilter)) return false;
      if (!matchesUsersFilter(company.userCount, usersFilter)) return false;
      if (addedDays != null && !isWithinAddedDays(company.addedDate, addedDays)) return false;
      return true;
    });
    return sortCompanies(narrowed, sortKey);
  }, [companies, query, stageFilter, paymentFilter, addedFilter, usersFilter, sortKey]);

  const hasActiveFilters =
    query.trim() !== "" ||
    stageFilter !== "all" ||
    paymentFilter !== "all" ||
    addedFilter !== "all" ||
    usersFilter !== "all";

  const pageSizeNum = Number(pageSize);
  const size = Number.isFinite(pageSizeNum) && pageSizeNum > 0 ? pageSizeNum : 25;
  const totalPages = Math.max(1, Math.ceil(filtered.length / size) || 1);
  const safePage = Math.min(Math.max(1, page), totalPages);
  const rows = filtered.slice((safePage - 1) * size, safePage * size);

  const total = companies.length;
  const fiscRate = totals.docs ? Math.round((totals.fisc / totals.docs) * 100) : 0;
  const idle = totals.counts[0];

  function pickStage(next: "all" | StageId) {
    setStageFilter(next);
    setPage(1);
  }

  function clearAll() {
    setQuery("");
    setStageFilter("all");
    setPaymentFilter("all");
    setAddedFilter("all");
    setUsersFilter("all");
    setPage(1);
  }

  const chips: { id: "all" | StageId; label: string; count: number }[] = [
    { id: "all", label: "All", count: total },
    ...STAGES.map((s) => ({ id: s.id, label: s.label, count: totals.counts[s.id] })),
  ];

  const showCards = view === "cards";
  const listVisibility = showCards ? "hidden" : "hidden md:block";
  const cardVisibility = showCards ? "grid" : "grid md:hidden";

  return (
    <div className="flex flex-col gap-5">
      {/* header */}
      <h1 className="sr-only">Companies</h1>
      <SuperadminHeaderActions>
          <label className="relative hidden w-[300px] max-w-full min-w-0 md:block">
            <span className="sr-only">Search companies by name, NTN, email, or phone</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              placeholder="Search name, NTN or tenant ID"
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              className="h-10 w-full rounded-full border-0 bg-card pr-4 pl-11 text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-violet-500 text-sm"
            />
          </label>
        <CompanyCreateForm triggerClassName="inline-flex h-10 items-center gap-2.5 rounded-full bg-foreground px-5 text-sm font-semibold text-background transition-transform active:scale-[0.97]" />
      </SuperadminHeaderActions>

      {/* hero */}
      <section aria-label="Platform overview" className="flex flex-wrap gap-4">
        <div className="flex min-w-0 flex-[1.7_1_420px] flex-col gap-5 rounded-[24px] bg-[var(--color-forest)] p-5 text-[var(--color-on-forest)] sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold tracking-[0.08em] uppercase opacity-80">
                Onboarding pipeline
              </span>
              <div className="flex items-baseline gap-2.5">
                <span className="text-[52px] leading-none font-semibold tracking-tight tabular-nums sm:text-6xl">
                  {total}
                </span>
                <span className="text-base opacity-80">companies on the platform</span>
              </div>
            </div>
            <span className="hidden pt-1 text-right text-[13px] opacity-80 sm:block">
              Select a stage to filter the list
            </span>
          </div>

          <div
            role="img"
            aria-label="Companies by onboarding stage"
            className="flex h-4 gap-1 sm:h-5"
          >
            {STAGES.map((s) => (
              <div
                key={s.id}
                className="min-w-3 rounded-[10px] transition-[opacity,flex-grow] duration-200"
                style={{
                  flex: totals.counts[s.id] > 0 ? `${totals.counts[s.id]} 1 0px` : "0 0 12px",
                  background: s.bar,
                  opacity: stageFilter === "all" || stageFilter === s.id ? 1 : 0.25,
                }}
              />
            ))}
          </div>

          <div className="-mx-2 -mb-2 grid grid-cols-4 gap-1 sm:gap-2">
            {STAGES.map((s) => {
              const active = stageFilter === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickStage(active ? "all" : s.id)}
                  className={cn(
                    "flex min-w-0 flex-col gap-0.5 rounded-2xl px-2 py-2.5 text-left transition-colors hover:bg-white/10 sm:px-3",
                    active && "bg-white/15"
                  )}
                >
                  <span className="flex items-center gap-2 text-[11px] opacity-90 sm:text-[13px]">
                    <span
                      className="size-2 flex-none rounded-full"
                      style={{ background: s.bar }}
                    />
                    <span className="truncate">{s.label}</span>
                  </span>
                  <span className="text-xl font-semibold tracking-tight tabular-nums sm:text-[26px]">
                    {totals.counts[s.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-[1.2_1_340px] flex-col gap-4">
          <div className="flex flex-wrap gap-4">
            <div className="flex min-w-0 flex-[1_1_150px] flex-col gap-1.5 rounded-[24px] bg-card p-5">
              <span className="text-[13px] font-medium text-muted-foreground">Documents</span>
              <span className="text-4xl leading-[1.1] font-semibold tracking-tight tabular-nums">
                {totals.docs}
              </span>
              <div className="mt-1.5 h-2 overflow-hidden rounded bg-[var(--color-border-subtle)]">
                <div
                  className="h-full rounded bg-violet-600"
                  style={{ width: `${fiscRate}%` }}
                />
              </div>
              <span className="text-[13px] text-muted-foreground tabular-nums">
                {totals.fisc} fiscalized · {fiscRate}%
              </span>
            </div>
            <div className="flex min-w-0 flex-[1_1_150px] flex-col gap-1.5 rounded-[24px] bg-card p-5">
              <span className="text-[13px] font-medium text-muted-foreground">Team members</span>
              <span className="text-4xl leading-[1.1] font-semibold tracking-tight tabular-nums">
                {totals.users}
              </span>
              <span className="mt-3.5 text-[13px] text-muted-foreground tabular-nums">
                {totals.admins} admins across {total} companies
              </span>
            </div>
          </div>

          {idle > 0 ? (
            <div className="flex flex-wrap items-center gap-4 rounded-[24px] bg-[var(--color-lime)] px-5 py-5 text-[#14130F]">
              <div className="flex size-11 flex-none items-center justify-center rounded-[14px] bg-[#14130F]">
                <AlertTriangle className="size-[22px] text-[var(--color-lime)]" aria-hidden />
              </div>
              <div className="flex min-w-[160px] flex-1 flex-col gap-0.5">
                <span className="text-base font-semibold">
                  {idle} {idle === 1 ? "company hasn’t" : "companies haven’t"} started FBR setup
                </span>
                <span className="text-[13px] text-[#14130F]/70">
                  No tokens saved yet, so they can’t fiscalize invoices.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  pickStage(0);
                  setSortKey("name");
                }}
                className="h-10 rounded-full bg-[#14130F] px-[18px] text-sm font-semibold text-white transition-transform active:scale-[0.97]"
              >
                Show them
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* toolbar */}
      <section aria-label="Filters" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative block md:hidden max-w-full min-w-0 flex-[1_1_260px] md:max-w-[360px]">
            <span className="sr-only">Search companies by name, NTN, email, or phone</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              placeholder="Search name, NTN or tenant ID"
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              className="h-12 w-full rounded-[14px] border-0 bg-card pr-4 pl-11 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-violet-500 md:rounded-full md:text-[15px]"
            />
          </label>

          <div
            role="group"
            aria-label="Stage"
            className="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] max-md:order-last max-md:w-full md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
          >
            {chips.map((chip) => {
              const on = stageFilter === chip.id;
              return (
                <button
                  key={String(chip.id)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pickStage(chip.id)}
                  className={cn(
                    "flex h-11 flex-none items-center gap-2 rounded-[14px] px-3.5 text-sm font-semibold transition-colors md:h-10 md:rounded-full",
                    on
                      ? "bg-foreground text-background"
                      : "bg-card text-foreground hover:bg-[var(--color-border-subtle)]"
                  )}
                >
                  {chip.label}
                  <span
                    className={cn(
                      "rounded-full px-[7px] py-px text-xs font-semibold tabular-nums",
                      on ? "bg-background/20 text-background" : "bg-background text-muted-foreground"
                    )}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="hidden flex-1 md:block" />

          <button
            type="button"
            aria-expanded={moreFilters}
            onClick={() => setMoreFilters((v) => !v)}
            className="hidden h-12 items-center gap-2 rounded-full bg-card px-5 text-sm font-semibold md:inline-flex"
          >
            Filters
            <ChevronDown
              className={cn("size-4 transition-transform", moreFilters && "rotate-180")}
              aria-hidden
            />
          </button>
          <ErpDropdown
            value={sortKey}
            aria-label="Sort companies"
            options={[...SORT_OPTIONS]}
            onChange={(value) => {
              setSortKey(value as SortKey);
              setPage(1);
            }}
            className={cn(FILTER_CONTROL, "hidden h-12 md:flex")}
            size="md"
            compact
            truncateLabel
          />
          <div
            role="group"
            aria-label="View"
            className="hidden gap-0.5 rounded-full bg-card p-1 md:flex"
          >
            {(
              [
                { id: "list", label: "List view", Icon: ListIcon },
                { id: "cards", label: "Card view", Icon: LayoutGrid },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={cn(
                  "flex size-10 items-center justify-center rounded-full transition-colors",
                  view === id ? "bg-foreground text-background" : "text-foreground"
                )}
              >
                <Icon className="size-[18px]" aria-hidden />
              </button>
            ))}
          </div>
        </div>

        {moreFilters ? (
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            <ErpDropdown
              value={paymentFilter}
              aria-label="Payment filter"
              options={[...PAYMENT_FILTER_OPTIONS]}
              onChange={(value) => {
                setPaymentFilter(value as PaymentFilter);
                setPage(1);
              }}
              className={FILTER_CONTROL}
              size="md"
              compact
              truncateLabel
            />
            <ErpDropdown
              value={addedFilter}
              aria-label="Added date filter"
              options={[...ADDED_FILTER_OPTIONS]}
              onChange={(value) => {
                setAddedFilter(value as AddedFilter);
                setPage(1);
              }}
              className={FILTER_CONTROL}
              size="md"
              compact
              truncateLabel
            />
            <ErpDropdown
              value={usersFilter}
              aria-label="Users filter"
              options={[...USERS_FILTER_OPTIONS]}
              onChange={(value) => {
                setUsersFilter(value as UsersFilter);
                setPage(1);
              }}
              className={FILTER_CONTROL}
              size="md"
              compact
              truncateLabel
            />
          </div>
        ) : null}
      </section>

      {/* list view (md+) */}
      <section
        aria-label="Companies"
        className={cn("overflow-x-auto rounded-[24px] bg-card", listVisibility)}
      >
        <div className="min-w-[980px]">
          <div
            className={cn(
              CELL_GRID,
              "border-b border-[var(--color-border-subtle)] px-6 pt-[18px] pb-3 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase"
            )}
          >
            <span>Company</span>
            <span>Onboarding</span>
            <span>Team</span>
            <span>Documents</span>
            <span>FBR</span>
            <span>Last active</span>
            <span className="sr-only">Actions</span>
          </div>
          {rows.map((company) => {
            const stage = stageIndex(company.fbrPhase);
            const open = openId === company.id;
            const { ago, date } = agoLabel(company.lastActivity);
            const fiscW = company.documentCount
              ? Math.round((company.fiscalizedCount / company.documentCount) * 100)
              : 0;
            const steps = [
              { label: "FBR tokens saved", done: company.fbrTokenSaved || stage >= 1 },
              { label: "Sandbox testing completed", done: stage >= 2 },
              { label: "Live on production", done: stage >= 3 },
            ];
            return (
              <div
                key={company.id}
                className={cn(
                  "border-b border-[var(--color-border-subtle)] last:border-b-0",
                  !company.active && "opacity-75"
                )}
              >
                <div
                  className={cn(
                    CELL_GRID,
                    "items-center px-6 py-3.5 transition-colors hover:bg-[var(--color-border-subtle)]/30"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <Link
                      href={`/superadmin/companies/${company.tenantId}`}
                      className="flex min-w-0 items-center gap-3.5 rounded-xl"
                    >
                      <CompanyAvatar
                        name={company.name}
                        index={companies.indexOf(company)}
                        logoTenantId={company.hasLogo ? company.tenantId : null}
                      />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[15px] leading-tight font-semibold hover:underline">
                          {company.name}
                        </span>
                        <span className="text-[13px] text-muted-foreground tabular-nums">
                          NTN {company.ntn || "—"}
                        </span>
                      </span>
                    </Link>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={`${open ? "Collapse" : "Expand"} ${company.name} details`}
                      onClick={() => setOpenId(open ? null : company.id)}
                      className="flex size-8 flex-none items-center justify-center rounded-full hover:bg-[var(--color-border-subtle)]"
                    >
                      <ChevronDown
                        className={cn(
                          "size-4 text-muted-foreground transition-transform",
                          open && "rotate-180"
                        )}
                        aria-hidden
                      />
                    </button>
                  </div>
                  <div className="flex flex-col items-start gap-2">
                    <StagePill stage={stage} />
                    <StageSteps stage={stage} className={cn("w-24", STEP_TRACK)} />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-semibold tabular-nums">
                      {company.userCount}
                    </span>
                    <span className="text-[13px] text-muted-foreground">
                      {company.adminCount} {company.adminCount === 1 ? "admin" : "admins"}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[15px] font-semibold tabular-nums">
                      {company.documentCount}{" "}
                      <span className="text-[13px] font-normal text-muted-foreground">
                        · {company.fiscalizedCount} fiscalized
                      </span>
                    </span>
                    <span className="block h-[5px] overflow-hidden rounded-[3px] bg-[var(--color-border-subtle)]">
                      <span
                        className="block h-full rounded-[3px] bg-violet-600"
                        style={{ width: `${fiscW}%` }}
                      />
                    </span>
                  </div>
                  <Link
                    href={companyTabHref(company.tenantId, "fbr")}
                    className="flex flex-col gap-0.5 hover:underline"
                  >
                    <span className="text-sm font-semibold">{envLabel(company.fbrEnvironment)}</span>
                    <span className="text-[13px] text-muted-foreground">
                      {company.fbrTokenSaved ? "Token saved" : "No token"}
                    </span>
                  </Link>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{ago}</span>
                    <span className="text-[13px] text-muted-foreground tabular-nums">{date}</span>
                  </div>
                  <div className="flex justify-end">
                    <CompanyEnterButton
                      tenantId={company.tenantId}
                      companyName={company.name}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--color-forest)] pr-3.5 pl-4 text-sm font-semibold text-[var(--color-on-forest)] transition-[transform,filter] hover:brightness-90 active:scale-[0.97] disabled:opacity-60"
                    />
                  </div>
                </div>

                {open ? (
                  <div className="flex flex-wrap gap-4 bg-[var(--color-border-subtle)]/20 px-6 pt-1 pb-6 pl-[82px]">
                    <div className="flex min-w-[260px] flex-[1.2_1_260px] flex-col gap-3.5 rounded-[20px] border border-[var(--color-border-subtle)] bg-card px-5 py-[18px]">
                      <span className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                        FBR setup
                      </span>
                      {steps.map((step) => (
                        <div key={step.label} className="flex items-center gap-3">
                          <span
                            className={cn(
                              "flex size-6 flex-none items-center justify-center rounded-full border-2",
                              step.done
                                ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]"
                                : "border-muted-foreground/40"
                            )}
                          >
                            {step.done ? <Check className="size-3" strokeWidth={3.5} aria-hidden /> : null}
                          </span>
                          <span
                            className={cn(
                              "text-sm",
                              step.done ? "font-semibold" : "font-medium text-muted-foreground"
                            )}
                          >
                            {step.label}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex min-w-[220px] flex-[1_1_220px] flex-col gap-3 rounded-[20px] border border-[var(--color-border-subtle)] bg-card px-5 py-[18px]">
                      <span className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                        Workspace
                      </span>
                      {[
                        ["Tenant ID", company.tenantId],
                        ["Sign-in", company.active ? "Active" : "Inactive"],
                        ["Environment", envLabel(company.fbrEnvironment)],
                        ["Last active", ago],
                      ].map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-3 text-sm">
                          <span className="text-muted-foreground">{k}</span>
                          <span
                            className={cn(
                              "text-right font-semibold break-all tabular-nums",
                              k === "Sign-in" &&
                                (company.active
                                  ? "text-emerald-700 dark:text-emerald-300"
                                  : "text-muted-foreground")
                            )}
                          >
                            {v}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex min-w-[220px] flex-[1_1_220px] flex-col justify-center gap-2">
                      <CompanyEnterButton
                        tenantId={company.tenantId}
                        companyName={company.name}
                        label="Enter company"
                        className="flex h-11 items-center justify-center gap-2 rounded-[14px] bg-[var(--color-forest)] text-sm font-semibold text-[var(--color-on-forest)] hover:brightness-90 disabled:opacity-60"
                      />
                      <Link
                        href={companyTabHref(company.tenantId, "fbr")}
                        className="flex h-11 items-center justify-center rounded-[14px] border border-[var(--color-border-subtle)] bg-card text-sm font-semibold hover:bg-[var(--color-border-subtle)]/40"
                      >
                        FBR settings
                      </Link>
                      <Link
                        href={`/superadmin/companies/${company.tenantId}`}
                        className="flex h-11 items-center justify-center rounded-[14px] border border-[var(--color-border-subtle)] bg-card text-sm font-semibold hover:bg-[var(--color-border-subtle)]/40"
                      >
                        Profile &amp; billing
                      </Link>
                      <CompanyActiveToggleButton
                        tenantId={company.tenantId}
                        companyName={company.name}
                        active={company.active}
                        className={cn(
                          "h-11 rounded-[14px] border bg-card text-sm font-semibold",
                          company.active
                            ? "border-red-300/60 text-red-700 hover:bg-red-500/10 dark:text-red-300"
                            : "border-[var(--color-border-subtle)] hover:bg-[var(--color-border-subtle)]/40"
                        )}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* card view (always on phones) */}
      <section
        aria-label="Companies"
        className={cn(
          "grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] sm:gap-4",
          cardVisibility
        )}
      >
        {rows.map((company) => {
          const stage = stageIndex(company.fbrPhase);
          const { ago } = agoLabel(company.lastActivity);
          return (
            <article
              key={company.id}
              className={cn(
                "flex min-w-0 flex-col gap-3.5 rounded-[22px] bg-card p-4 sm:gap-[18px] sm:rounded-3xl sm:p-[22px]",
                !company.active && "opacity-75"
              )}
            >
              <div className="flex items-center gap-3">
                <CompanyAvatar
                  name={company.name}
                  index={companies.indexOf(company)}
                  logoTenantId={company.hasLogo ? company.tenantId : null}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link
                    href={`/superadmin/companies/${company.tenantId}`}
                    className="text-base leading-tight font-semibold hover:underline"
                  >
                    {company.name}
                  </Link>
                  <span className="text-[13px] text-muted-foreground tabular-nums">
                    NTN {company.ntn || "—"}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2.5">
                <StagePill stage={stage} />
                <StageSteps stage={stage} className={cn("w-[84px]", STEP_TRACK)} />
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-[14px] bg-background/70 px-3 py-2.5 text-center">
                {[
                  ["Users", company.userCount],
                  ["Documents", company.documentCount],
                  ["Fiscalized", company.fiscalizedCount],
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col">
                    <span className="text-lg font-semibold tabular-nums">{v}</span>
                    <span className="text-[11px] text-muted-foreground">{k}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="flex-1 text-[13px] text-muted-foreground">
                  {envLabel(company.fbrEnvironment)} · {ago}
                </span>
                <CompanyActiveToggleButton
                  tenantId={company.tenantId}
                  companyName={company.name}
                  active={company.active}
                  className="h-11 rounded-xl border border-[var(--color-border-subtle)] px-3 text-[13px] font-semibold text-muted-foreground"
                />
                <CompanyEnterButton
                  tenantId={company.tenantId}
                  companyName={company.name}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--color-forest)] px-[18px] text-sm font-semibold text-[var(--color-on-forest)] hover:brightness-90 disabled:opacity-60"
                />
              </div>
            </article>
          );
        })}
      </section>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-[24px] bg-card px-6 py-12 text-center">
          <span className="text-lg font-semibold">
            {hasActiveFilters ? "No companies match" : "No companies yet"}
          </span>
          {hasActiveFilters ? (
            <>
              <span className="text-sm text-muted-foreground">
                Try another search or clear the filters.
              </span>
              <button
                type="button"
                onClick={clearAll}
                className="mt-2 h-10 rounded-full bg-foreground px-5 text-sm font-semibold text-background"
              >
                Clear filters
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <PlatformListFooter page={safePage} pageSize={size} total={filtered.length} onPage={setPage} />
    </div>
  );
}
