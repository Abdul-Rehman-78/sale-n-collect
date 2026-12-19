"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { setStorageOverrideForCompany } from "@/actions/plans";
import { Button } from "@/components/ui/button";
import {
  evaluateStorageStatus,
  formatStorageBytes,
  formatStorageMb,
  resolveEffectiveStorageLimit,
} from "@/lib/storage-quota/evaluate";
import type {
  CompanyStorageSummary,
  StorageEnforcementMode,
  StorageLevel,
  StorageLimitMode,
} from "@/lib/storage-quota/types";
import { cn } from "@/lib/utils";

/** Files vs database colours, shared by every storage composition bar and legend. */
export const FILES_COLOR = "#5B38C8";
export const DB_COLOR = "#9B83F0";

export type StorageLevelKey = StorageLevel | "nocap";

export const LEVEL_META: Record<
  StorageLevelKey,
  { label: string; fill: string; pill: string; text: string; tint: string }
> = {
  full: {
    label: "At limit",
    fill: "#8E1F22",
    pill: "bg-[#FBE3E3] text-[#8E1F22] dark:bg-red-950 dark:text-red-300",
    text: "text-[#8E1F22] dark:text-red-300",
    tint: "bg-[#FBE3E3] text-[#8E1F22] dark:bg-red-950/60 dark:text-red-300",
  },
  critical: {
    label: "Critical",
    fill: "#D93A3D",
    pill: "bg-[#FBE3E3] text-[#B02A2D] dark:bg-red-950 dark:text-red-300",
    text: "text-[#B02A2D] dark:text-red-300",
    tint: "bg-[#FBE3E3] text-[#B02A2D] dark:bg-red-950/60 dark:text-red-300",
  },
  warning: {
    label: "Approaching",
    fill: "#D9631A",
    pill: "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)] dark:bg-amber-950 dark:text-amber-300",
    text: "text-[var(--color-warning-ink)] dark:text-amber-300",
    tint: "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)] dark:bg-amber-950/60 dark:text-amber-300",
  },
  ok: {
    label: "Healthy",
    fill: "var(--color-forest)",
    pill: "bg-[var(--color-success-tint)] text-[#2F7A2C] dark:bg-emerald-950 dark:text-emerald-300",
    text: "text-[#2F7A2C] dark:text-emerald-300",
    tint: "bg-[var(--color-success-tint)] text-[#2F7A2C] dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  nocap: {
    label: "No cap",
    fill: "#77756F",
    pill: "bg-[#ECEAE5] text-[#4A4944] dark:bg-white/10 dark:text-white/80",
    text: "text-muted-foreground",
    tint: "bg-[#ECEAE5] text-[#4A4944] dark:bg-white/10 dark:text-white/80",
  },
};

export function levelKeyOf(level: StorageLevel, limitBytes: number | null): StorageLevelKey {
  return limitBytes === null ? "nocap" : level;
}

/** Track with the fill coloured by level, plus faint ticks at the 80% and 95% thresholds. */
export function UsageBar({
  percent,
  level,
  showTicks = true,
  className,
}: {
  percent: number | null;
  level: StorageLevelKey;
  showTicks?: boolean;
  className?: string;
}) {
  const pct = percent === null ? 0 : Math.min(100, Math.max(0, percent));
  return (
    <span
      className={cn("relative block h-2 rounded-full bg-[#ECEAE5] dark:bg-white/10", className)}
      role="presentation"
    >
      <span
        className="block h-full rounded-full transition-[width] duration-300"
        style={{ width: `${percent === null ? 0 : Math.max(1.5, pct)}%`, background: LEVEL_META[level].fill }}
      />
      {showTicks && percent !== null ? (
        <>
          <span className="absolute -top-[3px] -bottom-[3px] left-[80%] w-px bg-foreground/25" />
          <span className="absolute -top-[3px] -bottom-[3px] left-[95%] w-px bg-foreground/25" />
        </>
      ) : null}
    </span>
  );
}

export function CompositionBar({
  fileBytes,
  dbBytes,
  className,
}: {
  fileBytes: number;
  dbBytes: number;
  className?: string;
}) {
  const total = Math.max(1, fileBytes + dbBytes);
  return (
    <div
      className={cn("flex h-3 gap-[3px]", className)}
      role="img"
      aria-label={`Files ${formatStorageBytes(fileBytes)}, database ${formatStorageBytes(dbBytes)}`}
    >
      <span
        className="block rounded-l-full rounded-r-[4px]"
        style={{ width: `${(fileBytes / total) * 100}%`, background: FILES_COLOR }}
      />
      <span
        className="block min-w-2 rounded-l-[4px] rounded-r-full"
        style={{ width: `${(dbBytes / total) * 100}%`, background: DB_COLOR }}
      />
    </div>
  );
}

export function LegendDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2.5 shrink-0 rounded-[3px]", className)} style={{ background: color }} />;
}

export function buildStorageCategories(summary: CompanyStorageSummary) {
  const b = summary.breakdown;
  const total = Math.max(1, summary.totalBytes);
  return [
    { label: "WhatsApp media", bytes: b.whatsappMediaBytes, color: FILES_COLOR },
    { label: "Document uploads & PDFs", bytes: b.documentUploadsBytes, color: FILES_COLOR },
    { label: "Mailbox files", bytes: b.mailboxFilesBytes, color: FILES_COLOR },
    { label: "AI knowledge base", bytes: b.knowledgeBaseBytes, color: FILES_COLOR },
    { label: "Branding logos", bytes: b.brandingLogoBytes, color: FILES_COLOR },
    { label: "Database records", bytes: b.databaseRecordsBytes, color: DB_COLOR },
  ]
    .map((c) => ({ ...c, share: (c.bytes / total) * 100 }))
    .sort((a, b2) => b2.bytes - a.bytes);
}

export function formatShare(share: number): string {
  if (share <= 0) return "0%";
  if (share < 0.1) return "<0.1%";
  if (share < 10) return `${share.toFixed(1)}%`;
  return `${Math.round(share)}%`;
}

/** Category rows, largest first. */
export function StorageCategoryList({ summary, barClassName }: { summary: CompanyStorageSummary; barClassName?: string }) {
  const cats = buildStorageCategories(summary);
  return (
    <div className="flex flex-col gap-4">
      {cats.map((cat) => (
        <div key={cat.label} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-sm tabular-nums">
            <span className="font-medium text-foreground">{cat.label}</span>
            <span>
              <strong className="font-semibold text-foreground">{formatStorageBytes(cat.bytes)}</strong>{" "}
              <span className="inline-block min-w-10 text-right text-xs text-muted-foreground">
                {formatShare(cat.share)}
              </span>
            </span>
          </div>
          <span className={cn("block h-2 rounded-full bg-[#ECEAE5] dark:bg-white/10", barClassName)}>
            <span
              className="block h-full rounded-full"
              style={{ width: `${cat.bytes > 0 ? Math.max(1.2, cat.share) : 0}%`, background: cat.color }}
            />
          </span>
        </div>
      ))}
    </div>
  );
}

const PRESETS_MB = [100, 250, 500, 1024, 5120];

function splitMb(mb: number | null): { value: string; unit: "MB" | "GB" } {
  if (!mb || mb <= 0) return { value: "500", unit: "MB" };
  if (mb >= 1024 && mb % 1024 === 0) return { value: String(mb / 1024), unit: "GB" };
  return { value: String(mb), unit: "MB" };
}

/**
 * Cap editor shared by the Storage side sheet and the company Usage tab.
 * Shows what the status would become before anything is saved.
 */
export function StorageCapEditor({
  tenantId,
  summary,
  showEnforcement,
  onSaved,
  size = "default",
  presetRequest,
}: {
  tenantId: string;
  summary: CompanyStorageSummary;
  showEnforcement: boolean;
  onSaved: () => void;
  size?: "default" | "large";
  /** Lets a sibling (e.g. the insight callout) push a custom cap into the editor. */
  presetRequest?: { id: number; mb: number } | null;
}) {
  const initial = splitMb(summary.overrideLimitMb);
  const [mode, setMode] = useState<StorageLimitMode>(summary.overrideMode);
  const [value, setValue] = useState(initial.value);
  const [unit, setUnit] = useState<"MB" | "GB">(initial.unit);
  const [enforcement, setEnforcement] = useState<StorageEnforcementMode>(summary.enforcement);
  const [saving, startSave] = useTransition();
  const [justSaved, setJustSaved] = useState(false);

  // Re-sync when the server summary changes (after save or recalculation).
  useEffect(() => {
    const next = splitMb(summary.overrideLimitMb);
    setMode(summary.overrideMode);
    setValue(next.value);
    setUnit(next.unit);
    setEnforcement(summary.enforcement);
  }, [summary.overrideMode, summary.overrideLimitMb, summary.enforcement, tenantId]);

  useEffect(() => {
    if (!presetRequest) return;
    const s = splitMb(presetRequest.mb);
    setMode("custom");
    setValue(s.value);
    setUnit(s.unit);
    setJustSaved(false);
  }, [presetRequest]);

  const customMb = (parseFloat(value) || 0) * (unit === "GB" ? 1024 : 1);
  const invalid = mode === "custom" && !(customMb >= 1);

  const resolved = resolveEffectiveStorageLimit({
    planLimitMb: summary.planLimitMb,
    overrideMode: mode,
    overrideLimitMb: mode === "custom" ? Math.round(customMb) : null,
  });
  const nextStatus = evaluateStorageStatus(summary.totalBytes, resolved.limitBytes);
  const nextKey = levelKeyOf(nextStatus.level, resolved.limitBytes);

  const dirty =
    mode !== summary.overrideMode ||
    enforcement !== summary.enforcement ||
    (mode === "custom" && Math.abs(customMb - (summary.overrideLimitMb ?? 0)) > 0.001);

  const previewText = invalid
    ? "Enter a cap of at least 1 MB"
    : resolved.limitBytes === null
      ? "No cap. Usage is tracked and never blocked."
      : `${formatStorageBytes(summary.totalBytes)} of ${formatStorageBytes(resolved.limitBytes)} = ${nextStatus.percentUsed}% · ${LEVEL_META[nextKey].label}`;

  function save() {
    if (!dirty || invalid) return;
    startSave(async () => {
      const res = await setStorageOverrideForCompany({
        tenantId,
        mode,
        customLimitMb: mode === "custom" ? Math.round(customMb) : null,
        enforcement,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Storage cap saved");
      setJustSaved(true);
      onSaved();
    });
  }

  function reset() {
    const next = splitMb(summary.overrideLimitMb);
    setMode(summary.overrideMode);
    setValue(next.value);
    setUnit(next.unit);
    setEnforcement(summary.enforcement);
  }

  const control = size === "large" ? "h-11" : "h-10";
  const modes: Array<{ id: StorageLimitMode; label: string }> = [
    { id: "plan", label: `Use plan${summary.planLimitMb ? ` · ${formatStorageMb(summary.planLimitMb)}` : ""}` },
    { id: "unlimited", label: "Unlimited" },
    { id: "custom", label: "Custom" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div
        role="radiogroup"
        aria-label="Storage cap mode"
        className="flex gap-1 rounded-full bg-[var(--color-field)] p-1"
      >
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            disabled={saving}
            onClick={() => {
              setMode(m.id);
              setJustSaved(false);
            }}
            className={cn(
              "min-w-0 flex-1 truncate rounded-full px-2 text-[13px] font-semibold transition-colors",
              control,
              mode === m.id
                ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                : "text-foreground hover:bg-card/70",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === "custom" ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex gap-2">
            <input
              inputMode="numeric"
              value={value}
              disabled={saving}
              onChange={(e) => {
                setValue(e.target.value.replace(/[^0-9]/g, ""));
                setJustSaved(false);
              }}
              aria-label="Custom storage cap"
              className={cn(
                "min-w-0 flex-1 rounded-2xl bg-[var(--color-field)] px-4 text-base font-semibold tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[#5B38C8]",
                size === "large" ? "h-12" : "h-11",
              )}
            />
            <div role="radiogroup" aria-label="Unit" className="flex gap-1 rounded-full bg-[var(--color-field)] p-1">
              {(["MB", "GB"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  role="radio"
                  aria-checked={unit === u}
                  disabled={saving}
                  onClick={() => setUnit(u)}
                  className={cn(
                    "w-12 rounded-full text-[13px] font-semibold",
                    unit === u ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]" : "text-foreground",
                  )}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS_MB.map((p) => {
              const active = Math.abs(customMb - p) < 0.001;
              return (
                <button
                  key={p}
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const s = splitMb(p);
                    setValue(s.value);
                    setUnit(s.unit);
                    setJustSaved(false);
                  }}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[13px] font-medium transition-colors",
                    active
                      ? "border-foreground bg-[var(--color-violet-soft)]/50 text-foreground"
                      : "border-[var(--color-control-border)] bg-card text-foreground hover:bg-[var(--color-field)]",
                  )}
                >
                  {formatStorageMb(p)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div
        role="status"
        className="rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-sm leading-snug tabular-nums"
      >
        <span className="text-muted-foreground">Result: </span>
        <strong className={cn("font-semibold", invalid ? "text-destructive" : LEVEL_META[nextKey].text)}>
          {previewText}
        </strong>
      </div>

      {showEnforcement ? (
        <div className="flex flex-col gap-2.5 border-t border-[var(--color-border-subtle)] pt-4">
          <div>
            <p className="text-sm font-semibold text-foreground">When the cap is reached</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {resolved.limitBytes === null
                ? "Applies once a cap is set."
                : "Applies at 100% of the cap. Warnings start at 80%."}
            </p>
          </div>
          <div role="radiogroup" aria-label="Storage enforcement mode" className="flex flex-col gap-2">
            {(
              [
                { id: "block_uploads", label: "Block new file uploads", sub: "Uploads fail at 100% until space is freed or the cap is raised." },
                { id: "warn_only", label: "Warn only", sub: "Uploads continue. The team sees a warning banner." },
              ] as const
            ).map((opt) => {
              const active = enforcement === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={saving}
                  onClick={() => {
                    setEnforcement(opt.id);
                    setJustSaved(false);
                  }}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-2xl border-[1.5px] px-3.5 py-3 text-left transition-colors",
                    active
                      ? "border-foreground bg-[var(--color-violet-soft)]/40"
                      : "border-[var(--color-border-subtle)] bg-card hover:bg-[var(--color-field)]",
                    resolved.limitBytes === null && "opacity-60",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] bg-card",
                      active ? "border-foreground" : "border-[var(--color-ink-3)]",
                    )}
                  >
                    {active ? <span className="size-[9px] rounded-full bg-foreground" /> : null}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-foreground">{opt.label}</span>
                    <span className="text-xs leading-snug text-muted-foreground">{opt.sub}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <p className="flex items-start gap-2 text-xs leading-snug text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          {!showEnforcement
            ? summary.enforcement === "warn_only"
              ? "At 100% the team sees a warning and uploads continue. "
              : "At 100% new file uploads are blocked. "
            : ""}
          FBR posting, deletions and inbound webhooks are never blocked.
        </span>
      </p>

      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          disabled={!dirty || invalid || saving}
          onClick={save}
          className={cn(
            "rounded-full px-5 text-sm font-semibold",
            size === "large" ? "h-11" : "h-10",
            dirty && !invalid
              ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)] hover:bg-[var(--color-ink-solid)]/90"
              : "bg-[#ECEAE5] text-muted-foreground dark:bg-white/10",
          )}
        >
          {saving ? "Saving…" : dirty ? "Save storage cap" : "No changes"}
        </Button>
        {dirty && !saving ? (
          <Button type="button" variant="ghost" className="h-10 rounded-full" onClick={reset}>
            Reset
          </Button>
        ) : null}
        {justSaved && !dirty ? (
          <span role="status" className="text-sm font-medium text-[#2F7A2C] dark:text-emerald-300">
            Cap saved
          </span>
        ) : null}
      </div>
    </div>
  );
}
