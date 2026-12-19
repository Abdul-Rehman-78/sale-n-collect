"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { simulateOutage, type ProviderHealth } from "@/components/superadmin/llm/llm-health";
import { LlmProviderLogo } from "@/components/superadmin/llm/llm-provider-logo";
import { CARD, SectionTitle, StatusChip, TONE_CLASS } from "@/components/superadmin/llm/llm-ui-bits";
import {
  LLM_CAPABILITY_LABELS,
  LLM_PROVIDER_LABELS,
  type LlmCapability,
  type LlmProvider,
} from "@/components/superadmin/llm/llm-ui-config";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const GROUPS: Array<{ title: string; capabilities: LlmCapability[] }> = [
  { title: "Documents", capabilities: ["purchase_import_text", "purchase_import_vision"] },
  { title: "Insights", capabilities: ["insights_narration", "insights_assistant", "business_report_narration"] },
  { title: "Catalog", capabilities: ["name_translation", "hs_code_selection"] },
  {
    title: "WhatsApp",
    capabilities: [
      "whatsapp_auto_reply",
      "knowledge_embedding",
      "whatsapp_media_vision",
      "whatsapp_voice_transcription",
    ],
  },
];

export function LlmRoutingTab({
  chains,
  health,
  configured,
  readOnly,
  disabled,
  dirty,
  onMove,
}: {
  chains: Record<LlmCapability, LlmProvider[]>;
  health: Record<LlmProvider, ProviderHealth>;
  configured: LlmProvider[];
  readOnly: boolean;
  disabled: boolean;
  dirty: (capability: LlmCapability) => boolean;
  onMove: (capability: LlmCapability, index: number, direction: -1 | 1) => void;
}) {
  const [down, setDown] = useState<Partial<Record<LlmProvider, boolean>>>({});
  const sim = useMemo(() => simulateOutage(chains, down), [chains, down]);
  const rowByCapability = new Map(sim.rows.map((row) => [row.capability, row]));

  const summaryTone = !sim.anyDown ? "ok" : sim.unserved > 0 ? "bad" : sim.onLast > 0 ? "warn" : "ok";
  const summaryText = !sim.anyDown
    ? "Normal routing. Every capability has a provider, in the order below."
    : sim.unserved > 0
      ? `${sim.unserved} ${sim.unserved === 1 ? "capability has" : "capabilities have"} no provider left. Those features would fail.`
      : sim.onLast > 0
        ? `Everything is still served, but ${sim.onLast} ${sim.onLast === 1 ? "capability is" : "capabilities are"} one failure from going dark.`
        : "Everything is still served with backups to spare.";

  return (
    <div className="space-y-4">
      <section className={cn(CARD, "space-y-4 p-5 sm:p-6")}>
        <SectionTitle
          title="Simulate an outage"
          hint="Mark providers as down to see who takes over. Nothing is changed or saved."
          right={
            <Button type="button" size="sm" variant="outline" onClick={() => setDown({})} disabled={!sim.anyDown}>
              Clear
            </Button>
          }
        />
        <div className="flex flex-wrap gap-2">
          {configured.map((provider) => {
            const isDown = Boolean(down[provider]);
            return (
              <button
                key={provider}
                type="button"
                aria-pressed={isDown}
                onClick={() => setDown((current) => ({ ...current, [provider]: !current[provider] }))}
                className={cn(
                  "flex min-h-11 items-center gap-2.5 rounded-xl border px-3.5 text-sm font-semibold transition-colors",
                  isDown
                    ? "border-destructive bg-destructive/10 text-foreground"
                    : "border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-[var(--color-field)]",
                )}
              >
                <LlmProviderLogo provider={provider} />
                {LLM_PROVIDER_LABELS[provider]}
                <StatusChip tone={isDown ? "bad" : "ok"} dot={false}>
                  {isDown ? "Down" : "Up"}
                </StatusChip>
              </button>
            );
          })}
        </div>
        <div
          role="status"
          aria-live="polite"
          className={cn("flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl px-4 py-3 text-sm", TONE_CLASS[summaryTone])}
        >
          <p className="flex-1 basis-72 font-semibold">{summaryText}</p>
          <p className="font-semibold">{sim.rerouted} rerouted</p>
          <p className="font-semibold">{sim.onLast} on last provider</p>
          <p className="font-semibold">{sim.unserved} unserved</p>
        </div>
      </section>

      <section className={cn(CARD, "p-5 sm:p-6")}>
        <SectionTitle
          title="Chains"
          hint={
            readOnly
              ? "This company inherits the platform order."
              : "First to last. Use the arrows on a provider to move it. Providers without a key are left out."
          }
        />
        <div className="mt-2">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <p className="pb-1 pt-5 text-xs font-bold uppercase tracking-wide text-violet-700 dark:text-violet-300">
                {group.title}
              </p>
              <ul className="divide-y divide-[var(--color-border-subtle)] border-t border-[var(--color-border-subtle)]">
                {group.capabilities.map((capability) => {
                  const row = rowByCapability.get(capability)!;
                  const chain = chains[capability];
                  const redundancy =
                    row.healthyCount === 0
                      ? { tone: "bad" as const, label: "Unserved" }
                      : row.healthyCount === 1
                        ? { tone: "warn" as const, label: "Last provider" }
                        : { tone: "ok" as const, label: `${row.healthyCount} providers` };
                  return (
                    <li key={capability} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3.5">
                      <p className="w-full text-sm font-semibold text-foreground lg:w-56">
                        {LLM_CAPABILITY_LABELS[capability]}
                        {dirty(capability) ? (
                          <span className="ml-2 text-xs font-medium text-amber-800 dark:text-amber-300">edited</span>
                        ) : null}
                      </p>
                      <ol className="flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-1.5">
                        {chain.length === 0 ? (
                          <li className="text-sm text-muted-foreground">No configured provider yet.</li>
                        ) : null}
                        {row.chain.map((hop, index) => (
                          <li key={hop.provider} className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "flex h-10 items-center gap-1.5 rounded-xl border px-2 text-sm font-semibold",
                                hop.serves && sim.anyDown
                                  ? "border-emerald-700 bg-emerald-500/10"
                                  : "border-[var(--color-border-subtle)] bg-card",
                                hop.down && "opacity-55",
                              )}
                            >
                              {!readOnly ? (
                                <button
                                  type="button"
                                  aria-label={`Move ${LLM_PROVIDER_LABELS[hop.provider]} earlier`}
                                  disabled={index === 0 || disabled}
                                  onClick={() => onMove(capability, index, -1)}
                                  className="rounded-md p-0.5 text-muted-foreground hover:bg-[var(--color-field)] disabled:opacity-30"
                                >
                                  <ChevronLeft className="size-4" aria-hidden />
                                </button>
                              ) : null}
                              <span className="w-4 text-center text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                              <LlmProviderLogo provider={hop.provider} />
                              <span className={cn(hop.down && "line-through")}>{LLM_PROVIDER_LABELS[hop.provider]}</span>
                              <span
                                aria-hidden
                                title={health[hop.provider].label}
                                className={cn("size-2 rounded-full", TONE_CLASS[health[hop.provider].tone])}
                                style={{ backgroundColor: "currentColor" }}
                              />
                              <span className="sr-only">{health[hop.provider].label}</span>
                              {hop.down ? (
                                <span className="text-[11px] font-bold text-destructive">DOWN</span>
                              ) : hop.serves && sim.anyDown ? (
                                <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">SERVES</span>
                              ) : null}
                              {!readOnly ? (
                                <button
                                  type="button"
                                  aria-label={`Move ${LLM_PROVIDER_LABELS[hop.provider]} later`}
                                  disabled={index === chain.length - 1 || disabled}
                                  onClick={() => onMove(capability, index, 1)}
                                  className="rounded-md p-0.5 text-muted-foreground hover:bg-[var(--color-field)] disabled:opacity-30"
                                >
                                  <ChevronRight className="size-4" aria-hidden />
                                </button>
                              ) : null}
                            </span>
                          </li>
                        ))}
                      </ol>
                      <StatusChip tone={redundancy.tone}>{redundancy.label}</StatusChip>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
