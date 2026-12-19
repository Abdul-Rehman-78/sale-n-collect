import { ChevronRight } from "lucide-react";

import {
  formatAge,
  formatMs,
  type Issue,
  type KeyHealth,
  type ProviderHealth,
} from "@/components/superadmin/llm/llm-health";
import { LlmProviderLogo } from "@/components/superadmin/llm/llm-provider-logo";
import { CARD, KeyPill, Label, StatusChip, TONE_CLASS } from "@/components/superadmin/llm/llm-ui-bits";
import { LLM_PROVIDER_LABELS, type LlmProvider } from "@/components/superadmin/llm/llm-ui-config";
import { Button } from "@/components/ui/button";
import type { LlmTestHistoryEntry } from "@/lib/llm/config/llm-test-types";
import { cn } from "@/lib/utils";

export type ProviderCardModel = {
  provider: LlmProvider;
  keyHealth: KeyHealth[];
  health: ProviderHealth;
  p50: number | null;
  lastRanAt: string | undefined;
  note: string;
  serves: string;
  capabilityCount: number;
};

export type OverviewKpis = {
  healthyKeys: number;
  totalKeys: number;
  keyTones: KeyHealth["tone"][];
  covered: number;
  redundant: number;
  totalCapabilities: number;
  medianMs: number | null;
  lastCheck: string | undefined;
  lastCheckDetail: string;
};

const SEGMENT: Record<KeyHealth["tone"], string> = {
  ok: "bg-emerald-700",
  warn: "bg-amber-600",
  bad: "bg-red-600",
  mute: "bg-neutral-500/60",
  run: "bg-violet-600",
};

export function LlmOverviewTab({
  kpis,
  issues,
  recent,
  cards,
  notSet,
  now,
  readOnly,
  busy,
  onIssueAction,
  onTestProvider,
  onOpenProvider,
  onAddProvider,
}: {
  kpis: OverviewKpis;
  issues: Issue[];
  recent: Array<{ id: string; title: string; meta: string; tone: "ok" | "warn" | "bad" | "mute" }>;
  cards: ProviderCardModel[];
  notSet: Array<{ provider: LlmProvider; capabilityCount: number }>;
  now: number;
  readOnly: boolean;
  busy: boolean;
  onIssueAction: (issue: Issue) => void;
  onTestProvider: (provider: LlmProvider) => void;
  onOpenProvider: (provider: LlmProvider) => void;
  onAddProvider: (provider: LlmProvider) => void;
}) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex min-h-36 flex-col gap-3 rounded-[var(--radius-card)] bg-[var(--color-lime)] p-5 text-neutral-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-800">Healthy keys</p>
          <p className="text-4xl font-bold leading-none tracking-tight tabular-nums">
            {kpis.healthyKeys}
            <span className="text-2xl font-semibold text-neutral-700"> / {kpis.totalKeys}</span>
          </p>
          <div className="mt-auto flex gap-1" aria-hidden>
            {kpis.keyTones.map((tone, index) => (
              <span key={index} className={cn("h-2 flex-1 rounded-full", SEGMENT[tone])} />
            ))}
          </div>
        </div>

        <div className={cn(CARD, "flex min-h-36 flex-col gap-3 p-5")}>
          <Label>Capabilities covered</Label>
          <p className="text-4xl font-bold leading-none tracking-tight tabular-nums text-foreground">
            {kpis.covered}
            <span className="text-2xl font-semibold text-muted-foreground"> / {kpis.totalCapabilities}</span>
          </p>
          <div className="mt-auto">
            <StatusChip tone={kpis.redundant === kpis.totalCapabilities ? "ok" : "warn"}>
              {kpis.redundant === kpis.totalCapabilities
                ? "All have 2+ providers"
                : `${kpis.totalCapabilities - kpis.redundant} on one provider`}
            </StatusChip>
          </div>
        </div>

        <div className={cn(CARD, "flex min-h-36 flex-col gap-3 p-5")}>
          <Label>Median probe latency</Label>
          <p className="text-4xl font-bold leading-none tracking-tight tabular-nums text-foreground">
            {kpis.medianMs === null ? "–" : formatMs(kpis.medianMs)}
          </p>
          <p className="mt-auto text-sm text-muted-foreground">
            {kpis.medianMs === null ? "Run a test to measure it" : "Across passing probes, last run per key"}
          </p>
        </div>

        <div className="flex min-h-36 flex-col gap-3 rounded-[var(--radius-card)] bg-[var(--color-forest)] p-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/70">Last check</p>
          <p className="text-3xl font-bold leading-tight tracking-tight">{formatAge(kpis.lastCheck, now)}</p>
          <p className="mt-auto text-sm text-white/80">{kpis.lastCheckDetail}</p>
        </div>
      </div>

      <div className="flex flex-col gap-4 xl:flex-row">
        <section className={cn(CARD, "min-w-0 flex-[1.6] p-5 sm:p-6")} aria-labelledby="llm-issues">
          <div className="flex items-center justify-between gap-2">
            <h3 id="llm-issues" className="text-base font-semibold text-foreground">
              Needs attention
            </h3>
            <StatusChip tone={issues.length ? "warn" : "ok"} dot={false}>
              {issues.length ? `${issues.length} open` : "All clear"}
            </StatusChip>
          </div>
          {issues.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Every saved key has passed recently and every capability has a backup provider.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--color-border-subtle)]">
              {issues.slice(0, 6).map((issue) => (
                <li key={issue.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                  <StatusChip tone={issue.tone} dot={false} className="min-w-20 justify-center">
                    {issue.tag}
                  </StatusChip>
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="text-sm font-semibold text-foreground">{issue.title}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{issue.detail}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy && issue.action.kind.startsWith("test")}
                    onClick={() => onIssueAction(issue)}
                  >
                    {issue.action.label}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {issues.length > 6 ? (
            <p className="mt-2 text-xs text-muted-foreground">Showing 6 of {issues.length}, worst first.</p>
          ) : null}
        </section>

        <section className={cn(CARD, "min-w-0 flex-1 p-5 sm:p-6")} aria-labelledby="llm-activity">
          <h3 id="llm-activity" className="text-base font-semibold text-foreground">
            Recent activity
          </h3>
          {recent.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Test runs will appear here.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {recent.map((item) => (
                <li key={item.id} className="flex gap-3">
                  <span
                    aria-hidden
                    className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", TONE_CLASS[item.tone])}
                    style={{ backgroundColor: "currentColor" }}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.meta}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">Providers</h3>
          <p className="text-xs text-muted-foreground">Key pills: ✓ passed · ! needs a look · ✕ failing · – untested</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => (
            <div key={card.provider} className={cn(CARD, "flex flex-col gap-3.5 bg-card p-5 shadow-[0_0_0_1px_color-mix(in_oklab,var(--color-forest)_16%,transparent),0_10px_30px_-10px_color-mix(in_oklab,var(--color-forest)_35%,transparent)]")}>
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-field)]">
                  <LlmProviderLogo provider={card.provider} size="md" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-foreground">
                    {LLM_PROVIDER_LABELS[card.provider]}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{card.serves}</p>
                </div>
                <StatusChip tone={card.health.tone}>{card.health.label}</StatusChip>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Keys</span>
                {card.keyHealth.map((health, index) => (
                  <KeyPill key={index} index={index} health={health} />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>p50 latency</Label>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">{formatMs(card.p50)}</p>
                </div>
                <div>
                  <Label>Verified</Label>
                  <p className="mt-0.5 text-lg font-semibold text-foreground">{formatAge(card.lastRanAt, now)}</p>
                </div>
              </div>
              <p className="min-h-5 text-sm text-muted-foreground">{card.note}</p>
              <div className="mt-auto flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  disabled={busy}
                  onClick={() => onTestProvider(card.provider)}
                >
                  Test keys
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => onOpenProvider(card.provider)}
                >
                  {readOnly ? "Inspect" : "Manage"}
                  <ChevronRight className="ml-1 size-4" aria-hidden />
                </Button>
              </div>
            </div>
          ))}

          {!readOnly
            ? notSet.map((entry) => (
                <div
                  key={entry.provider}
                  className="flex flex-col gap-3.5 rounded-[var(--radius-card)] bg-card p-5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-field)]">
                      <LlmProviderLogo provider={entry.provider} size="md" />
                    </span>
                    <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">
                      {LLM_PROVIDER_LABELS[entry.provider]}
                    </p>
                    <StatusChip tone="mute" dot={false}>
                      Not set up
                    </StatusChip>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    No key saved. Adding one makes this provider eligible for {entry.capabilityCount}{" "}
                    {entry.capabilityCount === 1 ? "capability" : "capabilities"}.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-auto"
                    onClick={() => onAddProvider(entry.provider)}
                  >
                    Add key
                  </Button>
                </div>
              ))
            : null}
        </div>
      </div>
    </div>
  );
}

export type RecentEntryInput = LlmTestHistoryEntry;
