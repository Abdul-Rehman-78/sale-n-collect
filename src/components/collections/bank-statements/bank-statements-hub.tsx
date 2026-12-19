"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronDown, CircleAlert, Clock, FileText, Landmark, Plus, Upload } from "lucide-react";
import { uploadBankStatement, type BankStatementListRow } from "@/actions/bank-statements";
import { DeleteStatementButton, BANK_STATEMENT_ACCEPT } from "@/components/collections/bank-statements/bank-statements-workspace";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import type { BankStatementDashboard } from "@/lib/bank-statement/dashboard";
import { groupStatementsByFileName } from "@/lib/bank-statement/group";
import { bankStatementSlug } from "@/lib/bank-statement/slug";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
const INK = "text-[var(--color-ink)]";
const MUTED = "text-[#5E5D58] dark:text-muted-foreground";
const FOREST = "#1F4D3B";
const VIOLET = "var(--color-violet)";

const int = (n: number) => Math.round(n).toLocaleString("en-PK");
const dec = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n));
};
const dayNum = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

const card = "rounded-[24px] bg-card";
const href = (row: Pick<BankStatementListRow, "fileName">) => `/collections/bank-statements/${bankStatementSlug(row.fileName)}`;

type Filter = "all" | "review" | "applied";

export function BankStatementsHub({
  dashboard,
  statements,
  canUpload,
  canDelete,
  today,
  credits,
}: {
  dashboard: BankStatementDashboard;
  statements: BankStatementListRow[];
  canUpload: boolean;
  canDelete: boolean;
  /** Calendar date (YYYY-MM-DD) in the company time zone. */
  today: string;
  credits: ReactNode;
}) {
  const groups = useMemo(() => groupStatementsByFileName(statements), [statements]);
  const usable = groups.filter((g) => g.primary.status !== "failed");
  const review = groups.filter((g) => g.primary.status === "needs_review");
  const applied = groups.filter((g) => g.primary.status === "applied");
  const failedAttempts = statements.filter((s) => s.status === "failed").length;
  const firstReview = review[0]?.primary ?? null;

  return (
    <div className="erp-english-only-pane erp-main-safe-bottom mx-auto -mt-3 flex w-full min-w-0 max-w-[1240px] flex-col gap-4 md:gap-5" dir="ltr" lang="en">
      <AppHeaderSlot>{credits}</AppHeaderSlot>
      <div className="flex justify-end md:hidden">{credits}</div>

      <UploadAndPipeline
        canUpload={canUpload}
        uploaded={groups.length}
        read={usable.length}
        failedAttempts={failedAttempts}
        review={review.length}
        reviewRows={review.reduce((s, g) => s + g.primary.rowCount, 0)}
        applied={applied.length}
        appliedRows={applied.reduce((s, g) => s + g.primary.rowCount, 0)}
      />

      <Kpis d={dashboard} today={today} statementCount={groups.length} />

      <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <FlowChart months={dashboard.months} />
          <Coverage statements={usable.map((g) => g.primary)} today={today} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Attention d={dashboard} row={firstReview} reviewCount={review.length} />
          <TopClients d={dashboard} reviewRow={firstReview} />
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <StatementList groups={groups} canDelete={canDelete} />
        <Activity d={dashboard} />
      </div>
    </div>
  );
}

/* ───────────────────────── upload + pipeline ───────────────────────── */

function UploadAndPipeline(p: {
  canUpload: boolean;
  uploaded: number;
  read: number;
  failedAttempts: number;
  review: number;
  reviewRows: number;
  applied: number;
  appliedRows: number;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [uploading, startUpload] = useTransition();

  const send = () => {
    const file = inputRef.current?.files?.[0];
    if (!file) {
      inputRef.current?.click();
      return;
    }
    setError("");
    const formData = new FormData();
    formData.append("file", file);
    startUpload(async () => {
      const result = await uploadBankStatement(formData);
      if (result.ok && result.id) {
        toast.success(result.message);
        router.push(`/collections/bank-statements/${bankStatementSlug(result.fileName ?? "")}`);
        return;
      }
      setError(result.message);
      if (result.id) router.refresh();
    });
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file && inputRef.current) {
      const dt = new DataTransfer();
      dt.items.add(file);
      inputRef.current.files = dt.files;
      setFileName(file.name);
    }
  };

  const steps: { n: number; label: string; note: string; tone: "ink" | "violet" | "green"; noteDanger?: boolean }[] = [
    { n: p.uploaded, label: "Uploaded", note: `${p.uploaded} ${p.uploaded === 1 ? "statement" : "statements"}`, tone: "ink" },
    {
      n: p.read,
      label: "Read",
      note: p.failedAttempts ? `${p.failedAttempts} unreadable ${p.failedAttempts === 1 ? "attempt" : "attempts"}` : "All read",
      tone: "ink",
      noteDanger: p.failedAttempts > 0,
    },
    { n: p.review, label: "Needs review", note: p.review ? `${int(p.reviewRows)} rows waiting` : "Nothing waiting", tone: "violet" },
    { n: p.applied, label: "Applied", note: `${int(p.appliedRows)} rows recorded`, tone: "green" },
  ];

  return (
    <section className={cn(card, "flex flex-wrap items-stretch gap-4 p-4 md:gap-6 md:p-5")}>
      {uploading ? <JadeedXLoader variant="overlay" message="Reading the bank statement…" /> : null}

      {p.canUpload ? (
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={cn(
            "flex min-w-0 flex-[1_1_420px] flex-wrap items-center gap-4 rounded-[18px] border-[1.5px] border-dashed p-4 md:px-[22px] md:py-5",
            over ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]/50" : "border-[#C9C6BB] bg-[#FAF9F6] dark:border-[#383838] dark:bg-[var(--color-field)]",
          )}
        >
          <div className="hidden size-14 shrink-0 items-center justify-center rounded-[18px] bg-[var(--color-violet-soft)] text-[#141413] dark:text-foreground md:flex">
            <Upload className="size-6" aria-hidden />
          </div>
          <div className="min-w-[200px] flex-[1_1_220px]">
            <p className={cn("text-[17px] font-bold tracking-tight", INK)}>{fileName || "Drop a statement here"}</p>
            <p className={cn("mt-1 text-[13px] leading-relaxed", MUTED)}>
              PDF, XLSX or CSV up to 6 MB. Nothing is recorded until you have checked every row.
            </p>
            {error ? <p role="alert" className="mt-2 text-sm text-destructive">{error}</p> : null}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={BANK_STATEMENT_ACCEPT}
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            onClick={(e) => {
              // Reset before native picker opens so re-selecting the same filename triggers onChange.
              (e.currentTarget as HTMLInputElement).value = "";
            }}
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
          />
          <div className="flex w-full flex-wrap gap-2.5 md:w-auto">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-[#F1F0EC] px-5 text-sm font-semibold text-[#141413] hover:bg-[#E8E6DF] md:flex-none dark:bg-[var(--color-field)] dark:text-foreground"
            >
              Choose file
            </button>
            <button
              type="button"
              onClick={send}
              disabled={uploading}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#141413] px-5 text-sm font-semibold text-white hover:bg-[#2b2b29] disabled:opacity-60 md:flex-none dark:bg-primary dark:text-primary-foreground"
            >
              <span className="md:hidden"><Plus className="size-4" aria-hidden /></span>
              <Upload className="hidden size-4 md:block" aria-hidden />
              {uploading ? "Reading…" : "Upload statement"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-[1.2_1_460px] flex-col justify-center gap-3">
        <p className={cn("text-xs font-semibold uppercase tracking-[0.06em]", MUTED)}>Where your statements are</p>
        <ol className="grid grid-cols-2 gap-2.5 sm:hidden" data-testid="pipeline-mobile">
          {steps.map((s) => {
            const dot =
              s.tone === "violet"
                ? "bg-[var(--color-violet)] text-[#141413]"
                : s.tone === "green"
                  ? "bg-[#E2F1E4] text-[#1E5B2E]"
                  : "bg-[#141413] text-white dark:bg-foreground dark:text-background";
            return (
              <li
                key={s.label}
                className="flex items-start gap-2.5 rounded-2xl border border-[#ECEAE3] bg-[#FAF9F6] px-3 py-2.5 dark:border-border dark:bg-background"
              >
                <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums", dot)}>
                  {s.n}
                </span>
                <div className="min-w-0">
                  <p className={cn("text-xs font-semibold leading-tight", s.tone === "violet" ? "text-[#141413] dark:text-foreground" : INK)}>{s.label}</p>
                  <p className={cn("mt-0.5 text-[11px] leading-snug", s.noteDanger ? "font-medium text-[#B3261E]" : MUTED)}>{s.note}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <ol className="hidden flex-col gap-2 sm:flex">
          <li className="flex items-center" aria-hidden>
            {steps.map((s, i) => {
              const dot =
                s.tone === "violet"
                  ? "bg-[var(--color-violet)] text-[#141413] shadow-[0_0_0_5px_var(--color-violet-soft)] dark:shadow-[0_0_0_5px_color-mix(in_srgb,var(--color-violet-deep)_35%,transparent)]"
                  : s.tone === "green"
                    ? "bg-[#E2F1E4] text-[#1E5B2E]"
                    : "bg-[#141413] text-white dark:bg-foreground dark:text-background";
              const line = ["#141413", "linear-gradient(90deg,#141413,var(--color-violet))", "#DDD9CE"][i];
              return (
                <div key={s.label} className={cn("flex items-center", i < steps.length - 1 && "flex-1")}>
                  <span className={cn("flex size-[34px] shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums", dot)}>{s.n}</span>
                  {i < steps.length - 1 ? <span className="mx-2 h-[3px] flex-1 rounded-full" style={{ background: line }} /> : null}
                </div>
              );
            })}
          </li>
          <li className="relative h-11">
            {steps.map((s, i) => {
              const last = i === steps.length - 1;
              const left = last ? "100%" : i === 0 ? "0px" : `calc(17px + ${i} * (100% - 34px) / 3)`;
              return (
                <div
                  key={s.label}
                  className={cn("absolute top-0 whitespace-nowrap", i === 0 ? "text-left" : last ? "text-right" : "text-center")}
                  style={{ left, transform: i === 0 ? undefined : last ? "translateX(-100%)" : "translateX(-50%)" }}
                >
                  <p className={cn("text-sm font-semibold", s.tone === "violet" ? "text-[#141413] dark:text-foreground" : INK)}>{s.label}</p>
                  <p className={cn("mt-1 text-xs", s.noteDanger ? "font-medium text-[#B3261E]" : MUTED)}>{s.note}</p>
                </div>
              );
            })}
          </li>
        </ol>
      </div>
    </section>
  );
}

/* ───────────────────────── KPIs ───────────────────────── */

function Kpis({ d, today, statementCount }: { d: BankStatementDashboard; today: string; statementCount: number }) {
  const outRatio = d.collected > 0 ? Math.min(100, (d.paidOut / d.collected) * 100) : 0;
  const daysAgo = d.latestBalanceDate ? Math.max(0, dayNum(today) - dayNum(d.latestBalanceDate)) : null;
  const waiting = d.waitingCount > 0;
  const circ = 100.5;
  return (
    <div className="grid min-w-0 grid-cols-3 gap-2.5 md:grid-cols-2 md:gap-4 xl:grid-cols-4">
      <div className="[container-type:inline-size] col-span-3 flex min-h-0 flex-col gap-2.5 rounded-[22px] bg-[#DDEBC0] p-5 text-[#33401B] md:col-span-1 md:min-h-[178px] md:gap-3.5 md:rounded-3xl md:px-6 md:py-[22px] dark:bg-[#2c3a1c] dark:text-[#d9edbf]">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">Collected (Cr)</span>
          <span className="hidden size-8 items-center justify-center rounded-full bg-white/65 md:flex"><ArrowDownLeft className="size-4" aria-hidden /></span>
          <span className="rounded-full bg-white/70 px-2.5 py-1 text-xs font-semibold md:hidden">{int(d.creditCount)} credits</span>
        </div>
        <p className="text-[34px] font-bold leading-none tracking-[-0.025em] tabular-nums md:text-[clamp(20px,10.5cqw,36px)]"><span className="mr-1.5 text-[15px] font-semibold md:text-[0.45em]">Rs</span>{int(d.collected)}</p>
        <p className="mt-auto hidden flex-wrap items-center gap-x-2.5 gap-y-1 whitespace-nowrap text-[13px] md:flex">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1 font-semibold dark:bg-white/15"><b className="tabular-nums">{int(d.creditCount)}</b> credits</span>
          <span>across {statementCount} {statementCount === 1 ? "statement" : "statements"}</span>
        </p>
      </div>

      <div className={cn(card, "[container-type:inline-size] flex flex-col gap-1.5 p-2 py-3.5 text-center md:min-h-[178px] md:gap-3.5 md:px-6 md:py-[22px] md:text-left")}>
        <div className="flex items-center justify-center md:justify-between">
          <span className={cn("text-[11.5px] font-semibold md:text-sm", MUTED)}>Paid out<span className="hidden md:inline"> (Dr)</span></span>
          <span className="hidden size-8 items-center justify-center rounded-full bg-[var(--color-violet-soft)]/50 text-[#141413] dark:text-foreground md:flex"><ArrowUpRight className="size-4" aria-hidden /></span>
        </div>
        <p className={cn("text-[15px] font-bold tabular-nums md:text-[clamp(20px,10.5cqw,36px)] md:leading-none md:tracking-[-0.025em]", INK)}>
          <span className="mr-1.5 hidden text-[0.45em] font-semibold md:inline">Rs</span><span className="md:hidden">{compact(d.paidOut)}</span><span className="hidden md:inline">{int(d.paidOut)}</span>
        </p>
        <div className="mt-auto">
          <div className="hidden h-2 overflow-hidden rounded-full bg-[var(--color-violet-soft)]/50 md:block dark:bg-[var(--color-violet-deep)]/20"><div className="h-full rounded-full" style={{ width: `${outRatio}%`, background: VIOLET }} /></div>
          <p className={cn("text-[11px] md:mt-2 md:text-[13px]", MUTED)}>
            <b className={cn("tabular-nums md:text-[#141413]", "dark:md:text-foreground")}>{outRatio.toFixed(1)}%</b>
            <span className="hidden md:inline"> of what came in went back out</span><span className="md:hidden"> of in</span>
          </p>
        </div>
      </div>

      <div className={cn(card, "[container-type:inline-size] flex flex-col gap-1.5 p-2 py-3.5 text-center md:min-h-[178px] md:gap-3.5 md:px-6 md:py-[22px] md:text-left")}>
        <div className="flex items-center justify-center md:justify-between">
          <span className={cn("text-[11.5px] font-semibold md:text-sm", MUTED)}>Closing<span className="hidden md:inline"> balance</span></span>
          <span className="hidden size-8 items-center justify-center rounded-full bg-[#F1F0EC] md:flex dark:bg-[var(--color-field)]"><Landmark className="size-4" aria-hidden /></span>
        </div>
        <p className={cn("text-[15px] font-bold tabular-nums md:text-[clamp(20px,10.5cqw,36px)] md:leading-none md:tracking-[-0.025em]", INK)}>
          <span className="mr-1.5 text-[15px] font-semibold md:text-[0.45em]">Rs</span>{int(d.latestBalance ?? 0)}
        </p>
        <p className={cn("mt-auto text-[11px] md:text-[13px]", MUTED)}>
          {d.latestBalanceDate ? (
            <>
              <span className="hidden md:inline">As of {longDate(d.latestBalanceDate)} · </span>
              <span className="font-semibold text-[#8A4B08] dark:text-[#e0a25a]">{daysAgo === 0 ? "today" : `${daysAgo} days ago`}</span>
            </>
          ) : "No balance yet"}
        </p>
      </div>

      <div className={cn(card, "[container-type:inline-size] flex flex-col gap-1.5 p-2 py-3.5 text-center md:min-h-[178px] md:gap-3.5 md:px-6 md:py-[22px] md:text-left", waiting && "shadow-[inset_0_0_0_2px_#F4C9C4] dark:shadow-[inset_0_0_0_2px_#5a2b27]")}>
        <div className="flex items-center justify-center md:justify-between">
          <span className={cn("text-[11.5px] font-semibold md:text-sm", MUTED)}>Waiting<span className="hidden md:inline"> to apply</span></span>
          <span className="hidden size-8 items-center justify-center rounded-full bg-[#FBEAE8] text-[#B3261E] md:flex"><Clock className="size-4" aria-hidden /></span>
        </div>
        <p className={cn("text-[15px] font-bold tabular-nums md:text-[clamp(20px,10.5cqw,36px)] md:leading-none md:tracking-[-0.025em]", waiting ? "text-[#B3261E]" : INK)}>
          <span className="mr-1.5 hidden text-[0.45em] font-semibold md:inline">Rs</span>{int(d.waitingAmount)}
        </p>
        <div className="mt-auto flex items-center justify-center gap-3 md:justify-start">
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden className="hidden md:block">
            <circle cx="20" cy="20" r="16" fill="none" stroke="#F1F0EC" strokeWidth="6" />
            <circle
              cx="20" cy="20" r="16" fill="none" stroke={d.matchedPercent > 0 ? FOREST : "#B3261E"} strokeWidth="6" strokeLinecap="round"
              strokeDasharray={`${(d.matchedPercent / 100) * circ} ${circ}`} transform="rotate(-90 20 20)"
            />
          </svg>
          <p className={cn("text-[11px] leading-snug md:text-[13px]", MUTED)}>
            <b className={INK}><span className="hidden md:inline">{int(d.waitingCount)} {d.waitingCount === 1 ? "credit" : "credits"} · </span></b>
            {d.matchedPercent}% matched<span className="hidden md:inline"><br />to receivables</span>
          </p>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── charts ───────────────────────── */

function niceMax(v: number) {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * exp;
}

/** Design units the chart was drawn in. Width stays 720 units; spare card height adds units to the vertical axis. */
const FLOW_W = 720;
const FLOW_H = 290;
/** Natural chart height as a share of the card width, so the chart never collapses below its drawn proportions. */
const FLOW_MIN_HEIGHT = `calc(100cqw * ${FLOW_H} / ${FLOW_W})`;

function FlowChart({ months }: { months: BankStatementDashboard["months"] }) {
  const hasMonths = months.length > 0;
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () =>
      setBox((prev) => {
        const next = { w: el.clientWidth, h: el.clientHeight };
        return prev.w === next.w && prev.h === next.h ? prev : next;
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMonths]);

  // Horizontal scale stays identical to the 720-unit design. When the row stretches the card taller,
  // the extra pixels become extra units on the vertical axis, so bars use the whole card.
  const W = FLOW_W;
  const H = box.w > 0 ? Math.max(FLOW_H, (box.h * W) / box.w) : FLOW_H;
  const L = 56, R = 708, top = 60, base = H - 50;
  const maxVal = Math.max(...months.flatMap((m) => [m.collected, m.paidOut]), 1);
  const ceil = niceMax(maxVal * 1.02);
  const y = (v: number) => base - (v / ceil) * (base - top);
  const n = Math.max(months.length, 1);
  const slot = (R - L) / n;
  const bw = Math.min(64, slot * 0.34);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * ceil);
  const showValues = n <= 6;
  const summary = months.map((m) => `${m.label}: ${compact(m.collected)} in, ${compact(m.paidOut)} out`).join(". ");

  return (
    <section className={cn(card, "flex flex-[3_1_0%] flex-col [container-type:inline-size] px-4 pb-4 pt-5 md:px-[26px] md:pb-5 md:pt-6")} aria-label="Collected and paid out by month">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={cn("text-base font-bold tracking-tight md:text-lg", INK)}>Collected vs paid out</h2>
        </div>
        <div className="flex items-center gap-4 text-[13px] text-[#3D3C38] dark:text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded" style={{ background: FOREST }} />Collected</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded" style={{ background: VIOLET }} />Paid out</span>
        </div>
      </div>
      {hasMonths ? (
        <div ref={boxRef} className="relative mt-2.5 flex-1" style={{ minHeight: FLOW_MIN_HEIGHT }}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 block h-full w-full" role="img" aria-label={`Column chart. ${summary}`}>
            <g fontFamily="inherit" fontSize="12" fill="currentColor" className="text-[#5E5D58] dark:text-muted-foreground">
              {ticks.map((t, i) => (
                <g key={t}>
                  <line x1={L} x2={R} y1={y(t)} y2={y(t)} stroke={i === 0 ? "#C9C6BB" : "#ECEAE3"} className={i === 0 ? "" : "dark:stroke-[#383838]"} />
                  <text x={L - 10} y={y(t) + 4} textAnchor="end">{t === 0 ? "0" : compact(t)}</text>
                </g>
              ))}
              {months.map((m, i) => {
                const cx = L + slot * (i + 0.5);
                const ih = base - y(m.collected);
                const oh = base - y(m.paidOut);
                const net = m.collected - m.paidOut;
                return (
                  <g key={m.month}>
                    <rect x={cx - bw - 4} y={y(m.collected)} width={bw} height={Math.max(ih, 2)} rx={Math.min(8, Math.max(ih, 2) / 2)} fill={FOREST} />
                    <rect x={cx + 4} y={y(m.paidOut)} width={bw} height={Math.max(oh, 2)} rx={Math.min(8, Math.max(oh, 2) / 2)} fill={VIOLET} />
                    {showValues ? (
                      <>
                        <text x={cx - bw / 2 - 4} y={y(m.collected) - 8} textAnchor="middle" fontWeight="600" className="fill-[#141413] dark:fill-foreground">{compact(m.collected)}</text>
                        <text x={cx + bw / 2 + 4} y={y(m.paidOut) - 8} textAnchor="middle" fontWeight="600" className="fill-[#141413] dark:fill-foreground">{compact(m.paidOut)}</text>
                      </>
                    ) : null}
                    <text x={cx} y={base + 28} textAnchor="middle" fontSize="13" fontWeight="600" className="fill-[#141413] dark:fill-foreground">{n > 6 ? m.label.slice(0, 3) : m.label}</text>
                    {n <= 8 ? (
                      <text x={cx} y={base + 44} textAnchor="middle" fontWeight={net > 0 ? 600 : 400} fill={net > 0 ? "#1E5B2E" : net < 0 ? "#B3261E" : undefined}>
                        {Math.abs(net) < 1 ? "Net Rs 0" : `Net ${net > 0 ? "+" : "−"}Rs ${compact(Math.abs(net))}`}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center" style={{ minHeight: FLOW_MIN_HEIGHT }}>
          <p className={cn("px-5 py-12 text-center text-sm", MUTED)}>Upload a statement to see the months here.</p>
        </div>
      )}
    </section>
  );
}

function Coverage({ statements, today }: { statements: BankStatementListRow[]; today: string }) {
  const dated = statements.filter((s) => s.periodFrom && s.periodTo);
  if (!dated.length) return null;
  const start = Math.min(...dated.map((s) => dayNum(s.periodFrom!)));
  const lastEnd = Math.max(...dated.map((s) => dayNum(s.periodTo!)));
  const end = Math.max(dayNum(today), lastEnd);
  const span = Math.max(end - start, 1);
  const pct = (d: number) => ((d - start) / span) * 100;
  const gap = Math.max(0, dayNum(today) - lastEnd);
  const lastEndIso = dated.find((s) => dayNum(s.periodTo!) === lastEnd)!.periodTo!;
  const segments = dated
    .map((s, i) => ({ s, i, from: pct(dayNum(s.periodFrom!)), to: pct(dayNum(s.periodTo!)) }))
    .sort((a, b) => a.from - b.from);

  return (
    <section className={cn(card, "flex-1 p-4 md:px-[26px] md:py-6")} aria-label="Statement coverage">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={cn("text-base font-bold tracking-tight md:text-lg", INK)}>Statement coverage</h2>
        </div>
        {gap > 0 ? (
          <span className="rounded-full bg-[#FCEFD9] px-3 py-1.5 text-[13px] font-semibold text-[#8A4B08] dark:bg-[#3a2a12] dark:text-[#e0a25a]">
            {int(gap)} days not covered since {shortDate(lastEndIso)}
          </span>
        ) : (
          <span className="rounded-full bg-[#E2F1E4] px-3 py-1.5 text-[13px] font-semibold text-[#1E5B2E]">Covered up to today</span>
        )}
      </div>
      <div className="relative mt-5 pb-8 md:mt-6">
        <div
          className="relative h-9 overflow-hidden rounded-xl md:h-11 md:rounded-[14px]"
          style={{ background: "repeating-linear-gradient(135deg,#E9E7E0 0 7px,#F4F3EF 7px 14px)" }}
        >
          {segments.map(({ s, i, from, to }) => (
            <div
              key={s.id}
              className="absolute inset-y-0 flex items-center justify-center overflow-hidden border-l-2 border-white text-[11px] font-semibold first:border-l-0"
              style={{ left: `${from}%`, width: `${Math.max(to - from, 0.6)}%`, background: i % 2 === 0 ? FOREST : VIOLET, color: i % 2 === 0 ? "#fff" : "#141413" }}
              title={`${s.fileName} · ${s.periodFrom} → ${s.periodTo}`}
            >
              <span className="hidden whitespace-nowrap px-1 md:inline">{int(s.rowCount)} rows</span>
            </div>
          ))}
          {gap > 0 ? (
            <div className="absolute inset-y-0 right-0 flex items-center justify-center" style={{ left: `${pct(lastEnd)}%` }}>
              <span className="hidden rounded-full bg-white/85 px-3 py-1 text-xs font-semibold text-[#5E5D58] md:inline">No statement uploaded</span>
            </div>
          ) : null}
        </div>
        <div className={cn("absolute left-0 top-[46px] text-[11px] tabular-nums md:top-[52px]", MUTED)}>{shortDate(new Date(start * DAY).toISOString())}</div>
        {gap > 0 ? (
          <div className={cn("absolute top-[46px] -translate-x-1/2 text-[11px] tabular-nums md:top-[52px]", MUTED)} style={{ left: `${pct(lastEnd)}%` }}>{shortDate(lastEndIso)}</div>
        ) : null}
        <div className={cn("absolute right-0 top-[46px] text-[11px] font-bold tabular-nums md:top-[52px]", INK)}>Today<span className="hidden md:inline"> · {shortDate(today)}</span></div>
      </div>
    </section>
  );
}

/* ───────────────────────── right rail ───────────────────────── */

function Attention({ d, row, reviewCount }: { d: BankStatementDashboard; row: BankStatementListRow | null; reviewCount: number }) {
  if (!row) {
    return (
      <section className="flex flex-col gap-3 rounded-3xl p-6 text-white" style={{ background: FOREST }}>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#cfe6c9]"><span className="size-2 rounded-full bg-[#8bd450]" />All caught up</p>
        <p className="text-2xl font-bold leading-tight tracking-[-0.02em]">No statements are waiting for review</p>
        <p className="text-sm leading-relaxed text-[#d9ecd4]">Upload the next bank statement when you have it. You check every row before anything is recorded.</p>
      </section>
    );
  }
  const flagged = row.reconciliation && !row.reconciliation.pass;
  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-[var(--color-violet-soft)] p-5 text-[var(--color-ink)] md:p-6 dark:bg-[var(--color-violet-deep)]/25">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#5E5D58] dark:text-muted-foreground"><span className="size-2 rounded-full bg-[#C26A0B]" />Needs your attention</p>
      <div>
        <p className="text-xl font-bold leading-tight tracking-[-0.02em] md:text-2xl">
          {int(row.rowCount)} rows are waiting for review{reviewCount > 1 ? ` · +${reviewCount - 1} more` : ""}
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#3D3C38] md:text-sm dark:text-muted-foreground">
          {row.fileName}{row.periodFrom && row.periodTo ? ` · ${shortDate(row.periodFrom)} – ${longDate(row.periodTo)}` : ""}. Check each row, then apply to receivables.
        </p>
      </div>
      <ul className="hidden flex-col gap-2.5 text-[13px] md:flex">
        {flagged ? <li className="flex items-center gap-2.5"><CircleAlert className="size-[18px] text-[#8A4B08]" aria-hidden />Totals flagged “Check rows”</li> : null}
        {d.waitingCount > 0 ? (
          <li className="flex items-center gap-2.5"><CircleAlert className="size-[18px] text-[#8A4B08]" aria-hidden />{int(d.waitingCount)} {d.waitingCount === 1 ? "credit" : "credits"} (Rs {int(d.waitingAmount)}) not matched yet</li>
        ) : null}
      </ul>
      <Link href={href(row)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#141413] px-5 text-sm font-semibold text-white hover:bg-[#2b2b29] dark:bg-primary dark:text-primary-foreground">
        Review {int(row.rowCount)} rows <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}

function TopClients({ d, reviewRow }: { d: BankStatementDashboard; reviewRow: BankStatementListRow | null }) {
  const max = Math.max(...d.topClients.map((c) => c.amount), 1);
  return (
    <section className={cn(card, "flex flex-1 flex-col gap-4 p-5 md:p-6")} aria-label="Top clients">
      <div>
        <h2 className={cn("text-base font-bold tracking-tight md:text-lg", INK)}>Top clients</h2>
      </div>
      {d.topClients.length ? (
        <div className="flex flex-col gap-3">
          {d.topClients.map((c) => (
            <div key={c.name} className="flex items-center gap-3">
              <PartyAvatar name={c.name} />
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2 text-sm">
                  <span className={cn("truncate font-semibold", INK)} title={c.name}>{c.name}</span>
                  <span className={cn("whitespace-nowrap font-bold tabular-nums", INK)}>Rs {int(c.amount)}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--color-violet-soft)]/50 dark:bg-[var(--color-violet-deep)]/20"><div className="h-full rounded-full" style={{ width: `${(c.amount / max) * 100}%`, background: VIOLET }} /></div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className={cn("py-6 text-center text-sm", MUTED)}>No clients found yet.</p>
      )}
      {d.waitingCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 rounded-2xl bg-[#FAF9F6] p-2.5 pl-4 dark:bg-[var(--color-field)]">
          <p className="inline-flex items-center gap-2 whitespace-nowrap text-[13px] text-[#3D3C38] dark:text-muted-foreground">
            <span className="size-2 shrink-0 rounded-full bg-[#B3261E]" aria-hidden />
            <b className={cn("font-semibold tabular-nums", INK)}>{int(d.waitingCount)} {d.waitingCount === 1 ? "credit" : "credits"}</b>
            <span className="font-semibold text-[#B3261E]">not matched</span>
          </p>
          {reviewRow ? (
            <Link href={href(reviewRow)} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-[13px] font-semibold text-[#141413] shadow-sm hover:bg-[#F1F0EC] dark:bg-card dark:text-foreground">
              Match to receivable <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/* ───────────────────────── statements ───────────────────────── */

type Group = { primary: BankStatementListRow; attempts: BankStatementListRow[] };

const STATUS_CHIP: Record<string, { label: string; bg: string; fg: string; dot: string }> = {
  needs_review: { label: "Needs review", bg: "#FCEFD9", fg: "#8A4B08", dot: "#C26A0B" },
  applied: { label: "Applied", bg: "#E2F1E4", fg: "#1E5B2E", dot: "#2E8B47" },
  processing: { label: "Processing", bg: "#ECEAE3", fg: "#3D3C38", dot: "#8a8880" },
  failed: { label: "Failed", bg: "#FBEAE8", fg: "#7F1D17", dot: "#B3261E" },
};

function StatementList({ groups, canDelete }: { groups: Group[]; canDelete: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = groups.filter((g) => filter === "all" || (filter === "review" ? g.primary.status === "needs_review" : g.primary.status === "applied"));
  const counts = {
    all: groups.length,
    review: groups.filter((g) => g.primary.status === "needs_review").length,
    applied: groups.filter((g) => g.primary.status === "applied").length,
  };
  const biggest = Math.max(...groups.flatMap((g) => [g.primary.totalCredits ?? 0, g.primary.totalDebits ?? 0]), 1);
  const dated = groups.map((g) => g.primary).filter((s) => s.periodFrom && s.periodTo);
  const min = dated.length ? Math.min(...dated.map((s) => dayNum(s.periodFrom!))) : 0;
  const max = dated.length ? Math.max(...dated.map((s) => dayNum(s.periodTo!))) : 1;
  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "review", label: "Needs review" },
    { id: "applied", label: "Applied" },
  ];

  return (
    <section className={cn(card, "flex min-w-0 flex-col gap-4 p-4 md:px-[26px] md:py-6")} aria-label="Statements">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={cn("text-lg font-bold tracking-tight", INK)}>Statements</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter statements">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={cn(
                "min-h-9 rounded-full px-3.5 text-[13px] font-semibold",
                filter === c.id ? "bg-[#141413] text-white dark:bg-foreground dark:text-background" : "bg-[#F1F0EC] text-[#141413] hover:bg-[#E8E6DF] dark:bg-[var(--color-field)] dark:text-foreground",
              )}
            >
              {c.label} <span className="ml-1 tabular-nums opacity-70">{counts[c.id]}</span>
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className={cn("rounded-2xl bg-[#FAF9F6] p-8 text-center text-sm dark:bg-[var(--color-field)]", MUTED)}>
          {groups.length === 0 ? "No bank statements yet." : "No statements match this filter."}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {shown.map((g) => (
            <StatementCard key={g.primary.id} group={g} canDelete={canDelete} biggest={biggest} min={min} max={max} />
          ))}
        </div>
      )}
    </section>
  );
}

function StatementCard({ group, canDelete, biggest, min, max }: { group: Group; canDelete: boolean; biggest: number; min: number; max: number }) {
  const [open, setOpen] = useState(false);
  const r = group.primary;
  const chip = STATUS_CHIP[r.status] ?? STATUS_CHIP.processing!;
  const span = Math.max(max - min, 1);
  const left = r.periodFrom ? ((dayNum(r.periodFrom) - min) / span) * 100 : 0;
  const width = r.periodFrom && r.periodTo ? Math.max(((dayNum(r.periodTo) - dayNum(r.periodFrom)) / span) * 100, 2) : 0;
  const inW = Math.max(((r.totalCredits ?? 0) / biggest) * 100, (r.totalCredits ?? 0) > 0 ? 1.5 : 0);
  const outW = Math.max(((r.totalDebits ?? 0) / biggest) * 100, (r.totalDebits ?? 0) > 0 ? 1.5 : 0);
  const count = group.attempts.length;
  const canOpen = r.status !== "failed";

  return (
    <article className="flex flex-col gap-3.5 rounded-[20px] border border-[#ECEAE3] p-4 md:px-5 md:py-[18px] dark:border-[#383838]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-[1_1_220px] items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-[#F1F0EC] dark:bg-[var(--color-field)]"><FileText className="size-[22px]" aria-hidden /></span>
          <div className="min-w-0">
            {canOpen ? (
              <Link href={href(r)} className={cn("block truncate text-[15px] font-bold hover:underline", INK)} title={r.fileName}>{r.fileName}</Link>
            ) : (
              <p className={cn("truncate text-[15px] font-bold", INK)} title={r.fileName}>{r.fileName}</p>
            )}
            <p className={cn("mt-0.5 text-[12.5px] tabular-nums", MUTED)}>
              {r.periodFrom && r.periodTo ? `${r.periodFrom} → ${r.periodTo} · ` : ""}{int(r.rowCount)} rows
            </p>
          </div>
        </div>

        <div className="flex min-w-0 flex-[1.4_1_260px] flex-col gap-2 text-[12.5px]">
          {[
            { label: "Collected", value: r.totalCredits, w: inW, color: FOREST },
            { label: "Paid out", value: r.totalDebits, w: outW, color: VIOLET },
          ].map((b) => (
            <div key={b.label} className="flex items-center gap-2.5">
              <span className={cn("w-14 shrink-0", MUTED)}>{b.label}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#F1F0EC] dark:bg-[var(--color-field)]"><div className="h-full rounded-full" style={{ width: `${b.w}%`, background: b.color }} /></div>
              <span className={cn("w-[104px] shrink-0 text-right font-semibold tabular-nums", INK)}>{dec(b.value)}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-col items-start gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-[5px] text-[13px] font-semibold" style={{ background: chip.bg, color: chip.fg }}>
            <span className="size-[7px] rounded-full" style={{ background: chip.dot }} />{chip.label}
          </span>
          {r.reconciliation ? (
            r.reconciliation.pass ? (
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1E5B2E] dark:text-[#7fcf93]">All pass</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#8A4B08] dark:text-[#e0a25a]"><CircleAlert className="size-3.5" aria-hidden />Check rows</span>
            )
          ) : null}
        </div>

        <div className="flex w-full flex-none items-center gap-1.5 md:w-auto">
          {canOpen ? (
            <Link
              href={href(r)}
              className={cn(
                "inline-flex min-h-11 flex-1 items-center justify-center rounded-full px-5 text-sm font-semibold md:min-h-10 md:flex-none",
                r.status === "applied" ? "bg-[#F1F0EC] text-[#141413] hover:bg-[#E8E6DF] dark:bg-[var(--color-field)] dark:text-foreground" : "bg-[var(--color-violet-soft)] text-[#141413] hover:bg-[var(--color-violet)] dark:text-foreground",
              )}
            >
              {r.status === "applied" ? "View" : "Review"}
            </Link>
          ) : null}
          {canDelete ? <DeleteStatementButton id={r.id} fileName={r.fileName} applied={r.status === "applied"} className="min-h-11 px-3 md:min-h-10" /> : null}
        </div>
      </div>

      {width > 0 ? (
        <div className={cn("flex items-center gap-3 text-xs", MUTED)}>
          <span className="w-14 shrink-0">Period</span>
          <div className="relative h-2 flex-1 rounded-full bg-[#F1F0EC] dark:bg-[var(--color-field)]"><div className="absolute inset-y-0 rounded-full bg-[#141413] dark:bg-foreground" style={{ left: `${left}%`, width: `${width}%` }} /></div>
          <span className="hidden tabular-nums sm:inline">{shortDate(new Date(min * DAY).toISOString())} – {shortDate(new Date(max * DAY).toISOString())}</span>
        </div>
      ) : null}

      {r.error ? <p className="truncate text-xs text-destructive" title={r.error}>{r.error}</p> : null}

      {count > 0 ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex min-h-8 items-center gap-1.5 self-start text-[13px] font-semibold text-[#141413] dark:text-foreground dark:text-[var(--color-violet)]"
          >
            <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
            {open ? "Hide" : "Show"} {count} other {count === 1 ? "attempt" : "attempts"}
          </button>
          {open ? (
            <div className="flex flex-col gap-1.5">
              {group.attempts.map((a) => {
                const c = STATUS_CHIP[a.status] ?? STATUS_CHIP.processing!;
                const failed = a.status === "failed";
                return (
                  <div key={a.id} className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl px-3.5 py-2.5 text-[13px]", failed ? "bg-[#FBF3F2] dark:bg-[#2b1a19]" : "bg-[#FAF9F6] dark:bg-[var(--color-field)]")}>
                    <span className="size-2 rounded-full" style={{ background: c.dot }} />
                    <span className="font-semibold" style={{ color: failed ? "#B3261E" : undefined }}>{failed ? "Could not be read" : c.label}</span>
                    <span className={cn("tabular-nums", MUTED)}>{longDate(a.createdAt)}</span>
                    {failed ? <span className="ml-auto font-semibold text-[#B3261E]">Try again with a clearer PDF or XLSX</span> : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

/* ───────────────────────── activity ───────────────────────── */

function Activity({ d }: { d: BankStatementDashboard }) {
  const tone = (detail: string) =>
    detail.startsWith("Applied")
      ? { dot: "#2E8B47", halo: "#E2F1E4", fg: "#1E5B2E" }
      : detail.startsWith("Could not")
        ? { dot: "#B3261E", halo: "#FBEAE8", fg: "#B3261E" }
        : { dot: "#C26A0B", halo: "#FCEFD9", fg: "#8A4B08" };
  return (
    <section className={cn(card, "flex min-w-0 flex-col gap-4 p-5 md:p-6")} aria-label="Recent activity">
      <div>
        <h2 className={cn("text-base font-bold tracking-tight md:text-lg", INK)}>Recent activity</h2>
      </div>
      {d.recent.length ? (
        <ol className="flex flex-col">
          {d.recent.map((e, i) => {
            const t = tone(e.detail);
            const failed = e.detail.startsWith("Could not");
            return (
              <li key={e.id} className="flex gap-3.5">
                <div className="flex flex-col items-center">
                  <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: t.dot, boxShadow: `0 0 0 4px ${t.halo}` }} />
                  {i < d.recent.length - 1 ? <span className="mt-1.5 w-0.5 flex-1 bg-[#ECEAE3] dark:bg-[#383838]" /> : null}
                </div>
                <div className="min-w-0 pb-[18px]">
                  {failed ? (
                    <p className={cn("truncate text-sm font-semibold", INK)} title={e.title}>{e.title}</p>
                  ) : (
                    <Link href={`/collections/bank-statements/${bankStatementSlug(e.title)}`} className={cn("block truncate text-sm font-semibold hover:underline", INK)} title={e.title}>{e.title}</Link>
                  )}
                  <p className={cn("mt-0.5 text-[12.5px] leading-snug", MUTED)}>
                    <span className="font-semibold" style={{ color: t.fg }}>{e.detail}</span> · <span className="tabular-nums">{longDate(e.at)}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={cn("py-6 text-center text-sm", MUTED)}>No statements yet.</p>
      )}
    </section>
  );
}
