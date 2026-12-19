import type { ReactNode } from "react";
import { bankStatementSlug } from "@/lib/bank-statement/slug";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CheckCheck, Landmark, Wallet } from "lucide-react";
import type { BankStatementDashboard } from "@/lib/bank-statement/dashboard";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const panel = "min-w-0 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

const dateLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

function Drilldown({ href, className, children, label }: { href?: string; className?: string; children: ReactNode; label?: string }) {
  return href ? (
    <Link href={href} className={cn(focus, className)} aria-label={label}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

function CashMetric({
  title,
  amount,
  hint,
  href,
  featured,
  overdue,
  icon: Icon,
  chip,
  share,
}: {
  chip?: { label: string; tone: "good" | "violet" | "warn" };
  share?: number;
  title: string;
  amount: number;
  hint: string;
  href?: string;
  featured?: boolean;
  overdue?: boolean;
  icon: typeof Wallet;
}) {
  return (
    <Drilldown
      href={href}
      label={`${title}: ${pkr(amount)}. ${hint}`}
      className={cn(
        "@container flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-3 md:min-h-36 md:p-5",
        featured ? "erp-card-tone-lime col-span-3 bg-[var(--color-lime)] md:col-span-1" : "bg-card",
        href && "group transition-shadow duration-150 hover:shadow-sm motion-reduce:transition-none",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium leading-snug text-[var(--color-ink-2)] md:text-[13px]">{title}</p>
        {chip ? (
          <span
            className={cn(
              "hidden shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold md:inline-flex",
              chip.tone === "good" && "bg-[var(--color-lime)] text-[var(--color-ink-solid)]",
              chip.tone === "violet" && "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]",
              chip.tone === "warn" && "bg-destructive/10 text-destructive",
            )}
          >
            {chip.tone === "good" ? <CheckCheck className="size-3" aria-hidden /> : null}
            {chip.label}
          </span>
        ) : (
          <Icon aria-hidden className={cn("hidden size-4 shrink-0 md:block", overdue ? "text-destructive" : "text-[var(--color-ink-2)]")} strokeWidth={1.6} />
        )}
      </div>
      <p
        className={cn(
          "font-medium leading-tight tracking-[-0.035em] tabular-nums",
          featured ? "text-[28px]" : "text-[clamp(0.6875rem,calc(100cqi/7),1.875rem)]",
          "md:text-[clamp(1rem,calc(100cqi/8),1.875rem)]",
          overdue && "text-destructive",
        )}
      >
        <span className={cn("me-1 text-[0.55em] tracking-normal", !featured && "max-md:mb-0.5 max-md:block max-md:text-[10px]")}>Rs</span>
        <span className="whitespace-nowrap">{new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(amount)}</span>
      </p>
      {share !== undefined ? (
        <div className="hidden items-center gap-2 md:flex" role="img" aria-label={`${Math.round(share)}%`}>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-field)]">
            <div
              className={cn("h-full rounded-full", featured ? "bg-[var(--color-forest)]" : "bg-[var(--color-violet-deep)]")}
              style={{ width: `${Math.min(100, Math.max(share > 0 ? 3 : 0, share))}%` }}
            />
          </div>
          <span className="text-[11px] tabular-nums text-[var(--color-ink-2)]">{Math.round(share)}%</span>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-1 text-[10px] leading-snug text-[var(--color-ink-2)] md:text-xs">
        <span>{hint}</span>
        {href ? <ArrowUpRight className="hidden size-3.5 shrink-0 md:block" aria-hidden /> : null}
      </div>
    </Drilldown>
  );
}

function SectionHeading({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-5 pb-4 md:px-5">
      <div className="min-w-0">
        <h2 className="text-base font-semibold tracking-tight text-[var(--color-ink)]">{title}</h2>
        {detail ? <p className="mt-1 text-xs text-muted-foreground">{detail}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Bank statement KPI cards and monthly activity panels. */
export function BankStatementDashboardView({ data }: { data: BankStatementDashboard }) {
  const largestMonth = Math.max(...data.months.flatMap((month) => [month.collected, month.paidOut]), 1);
  const largestClient = Math.max(...data.topClients.map((client) => client.amount), 1);

  return (
    <div className="space-y-4">
      <div className="grid min-w-0 grid-cols-3 gap-2 md:grid-cols-2 md:gap-3 xl:grid-cols-4">
        <CashMetric title="Collected (Cr)" amount={data.collected} hint={`${data.creditCount.toLocaleString("en-PK")} credits`} icon={ArrowDownLeft} featured />
        <CashMetric title="Paid out (Dr)" amount={data.paidOut} hint="Money out of the bank" icon={ArrowUpRight} />
        <CashMetric
          title="Closing balance"
          amount={data.latestBalance ?? 0}
          hint={data.latestBalanceDate ? `as of ${dateLabel(data.latestBalanceDate)}` : "No balance yet"}
          icon={Landmark}
        />
        <CashMetric
          title="Waiting to apply"
          amount={data.waitingAmount}
          hint={`${data.waitingCount.toLocaleString("en-PK")} credits · ${data.matchedPercent}% matched to receivables`}
          icon={Wallet}
          overdue={data.waitingCount > 0}
          href="/collections/bank-statements?tab=statements"
        />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <section className={panel} aria-label="Collected and paid out by month">
          <SectionHeading title="Collected vs paid out" detail="By month, from applied and pending statements" />
          {data.months.length ? (
            <div className="space-y-3 px-4 pb-5 md:px-5">
              {data.months.map((month) => (
                <div key={month.month}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--color-ink-2)]">{month.label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {pkr(month.collected)} in · {pkr(month.paidOut)} out
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--color-field)]" aria-hidden>
                    <div className="h-full rounded-full bg-[var(--color-forest)]" style={{ width: `${(month.collected / largestMonth) * 100}%` }} />
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--color-field)]" aria-hidden>
                    <div className="h-full rounded-full bg-[var(--color-violet-deep)]" style={{ width: `${(month.paidOut / largestMonth) * 100}%` }} />
                  </div>
                </div>
              ))}
              <p className="flex gap-4 pt-1 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--color-forest)]" />Collected</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--color-violet-deep)]" />Paid out</span>
              </p>
            </div>
          ) : (
            <p className="px-5 pb-8 text-center text-sm text-muted-foreground">Upload a statement to see the months here.</p>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          <section className={panel} aria-label="Top clients">
            <SectionHeading title="Top clients" detail="Credits by client read from the description" />
            {data.topClients.length ? (
              <div className="space-y-2.5 px-4 pb-4 md:px-5">
                {data.topClients.map((client) => (
                  <div key={client.name}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate text-[var(--color-ink-2)]" title={client.name}>{client.name} <span className="text-muted-foreground">({client.count})</span></span>
                      <span className="whitespace-nowrap font-medium tabular-nums">{pkr(client.amount)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-field)]" aria-hidden>
                      <div className="h-full rounded-full bg-[var(--color-violet-deep)]" style={{ width: `${(client.amount / largestClient) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-5 pb-8 text-center text-sm text-muted-foreground">No clients found yet.</p>
            )}
          </section>

          <section className={panel} aria-label="Recent statements">
            <SectionHeading title="Recent activity" detail="Latest uploads and applies" />
            {data.recent.length ? (
              <ul className="divide-y divide-[var(--color-border-subtle)] px-2 pb-2">
                {data.recent.map((item) => (
                  <li key={item.id}>
                    <Link href={`/collections/bank-statements/${bankStatementSlug(item.title)}`} className={cn("flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-[var(--color-field)]")}>
                      <CheckCheck className="mt-0.5 size-4 shrink-0 text-[var(--color-forest)]" aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium" title={item.title}>{item.title}</span>
                        <span className="block text-[11px] text-muted-foreground">{item.detail} · {dateLabel(item.at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-8 text-center text-sm text-muted-foreground">No statements yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
