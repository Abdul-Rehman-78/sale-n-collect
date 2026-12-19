"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ListChecks, Search, X } from "lucide-react";
import {
  filterSandboxScenarios,
  sortScenarioIds,
  summarizeScenarioDraft,
  type ScenarioFilterTab,
} from "@/components/fbr-scenario-picker-model";
import { Button } from "@/components/ui/button";
import {
  ErpAsideBubble,
  ErpAsideChip,
  ErpAsideDivider,
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideProgress,
  ErpAsideRow,
  ErpAsideSection,
  ErpAsideStat,
  ErpAsideStatus,
} from "@/components/ui/erp-dialog-aside";
import {
  ERP_FORM_CHOICE_OFF,
  ERP_FORM_CHOICE_ON,
  ERP_FORM_FIELD,
  ERP_FORM_FOCUS_RING,
  ERP_FORM_PILL,
  ErpFormDialog,
} from "@/components/ui/erp-form-dialog";
import { Input } from "@/components/ui/input";
import {
  FBR_DI_SCENARIO_CATALOG,
  FBR_SCENARIO_ERROR_HINTS,
  FBR_SCENARIOS,
  PRAL_PORTAL_ASSIGNED_SCENARIOS,
  type FbrScenarioId,
} from "@/lib/fbr-scenarios";
import { cn } from "@/lib/utils";

export function FbrScenarioPickerWidget({
  selectedScenarios,
  onChange,
  passedScenarios,
}: {
  selectedScenarios: string[];
  onChange: (ids: string[]) => void;
  /** Optional list of scenario IDs already fiscalized in sandbox. */
  passedScenarios?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(() => sortScenarioIds(selectedScenarios));
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<ScenarioFilterTab>("all");

  useEffect(() => {
    if (!open) {
      setDraft(sortScenarioIds(selectedScenarios));
      setQuery("");
      setTab("all");
    }
  }, [open, selectedScenarios]);

  const draftSet = useMemo(() => new Set(draft), [draft]);
  const passedSet = useMemo(() => new Set(passedScenarios ?? []), [passedScenarios]);
  const allIds = useMemo(() => FBR_SCENARIOS.map((row) => row.id), []);

  const {
    isPortalDefault,
    isAllSelected,
    changesSummary,
    statusTone,
    statusText,
    pct,
  } = useMemo(() => summarizeScenarioDraft(draft, selectedScenarios), [draft, selectedScenarios]);

  const visibleScenarios = useMemo(
    () => filterSandboxScenarios(query, tab, draftSet),
    [query, tab, draftSet],
  );

  function toggleScenario(id: string, checked: boolean) {
    setDraft((prev) => {
      const next = checked ? [...prev, id] : prev.filter((row) => row !== id);
      return sortScenarioIds(next);
    });
  }

  function applyPortalDefaults() {
    setDraft(sortScenarioIds([...PRAL_PORTAL_ASSIGNED_SCENARIOS]));
  }

  function selectAll() {
    setDraft(sortScenarioIds(allIds));
  }

  function clearAll() {
    setDraft([]);
  }

  function confirm() {
    onChange(draft);
    setOpen(false);
  }

  const summary =
    selectedScenarios.length === 0
      ? "No scenarios selected"
      : `${selectedScenarios.length} scenario${selectedScenarios.length === 1 ? "" : "s"} selected`;

  return (
    <>
      <div className="rounded-xl border border-border/60 bg-[var(--color-field)]/40 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium tabular-nums text-[var(--color-ink)]">{summary}</p>
            {selectedScenarios.length > 0 ? (
              <p className="mt-1.5 text-xs leading-relaxed tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
                {selectedScenarios.join(", ")}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                Select every scenario assigned in your PRAL portal (SN001–SN028).
              </p>
            )}
          </div>
          <Button type="button" variant="outline" className="shrink-0" onClick={() => setOpen(true)}>
            <ListChecks className="size-4" aria-hidden="true" />
            Choose scenarios
          </Button>
        </div>
      </div>

      <ErpFormDialog
        open={open}
        onOpenChange={setOpen}
        dir="ltr"
        title="Assigned sandbox scenarios"
        description="Per FBR DI Implementation Guide §9 — checked scenarios appear on new sale invoices in sandbox."
        size="lg"
        tall
        fillBody
        submitDisabled={draft.length === 0}
        submitLabel={<span className="tabular-nums">Apply ({draft.length})</span>}
        onSubmit={confirm}
        footerStart="Checked scenarios appear on new sandbox sale invoices."
        aside={
          <>
            <ErpAsideIdentity
              name="Sandbox scenarios"
              sub="FBR DI Guide §9 · SN001–SN028"
              avatar={
                <ErpAsideBubble>
                  <span className="tabular-nums">{draft.length}</span>
                </ErpAsideBubble>
              }
            />

            <ErpAsideStat
              label="Assigned"
              value={`${draft.length} of ${FBR_SCENARIOS.length}`}
            />

            <ErpAsideSection title="Quick select">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Scenario presets">
                <ErpAsideChip active={isPortalDefault} onClick={applyPortalDefaults}>
                  PRAL defaults
                </ErpAsideChip>
                <ErpAsideChip active={isAllSelected} onClick={selectAll}>
                  Select all
                </ErpAsideChip>
                <ErpAsideChip active={false} disabled={draft.length === 0} onClick={clearAll}>
                  Clear all
                </ErpAsideChip>
              </div>
            </ErpAsideSection>

            {draft.length > 0 ? (
              <div className="hidden rounded-2xl bg-white/10 p-3.5 md:block">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-white/85">Selected codes</span>
                  <span className="text-[12px] tabular-nums text-white/70">{draft.length}</span>
                </div>
                <div className="scrollbar-hide flex max-h-32 flex-wrap gap-1.5 overflow-y-auto overscroll-y-contain">
                  {draft.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleScenario(id, false)}
                      title={`Remove ${id}`}
                      aria-label={`Remove scenario ${id}`}
                      className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold tabular-nums text-white transition-[background-color,transform] hover:bg-white/25 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-lime)]"
                    >
                      <span>{id}</span>
                      <X className="size-3 opacity-75" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <ErpAsideFooter>
              <ErpAsideProgress value={pct} label="Share of sandbox scenarios assigned" />
              <ErpAsideStatus tone={statusTone}>{statusText}</ErpAsideStatus>
              <ErpAsideDivider>
                <ErpAsideRow label="Pending changes" value={changesSummary} />
              </ErpAsideDivider>
            </ErpAsideFooter>
          </>
        }
      >
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <div className="relative min-w-44 flex-1 basis-52">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search sandbox scenarios"
              className={cn(ERP_FORM_FIELD, "pl-10 pr-9")}
              placeholder="Search code, sale type, or description"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className={cn(
                  "absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                  ERP_FORM_FOCUS_RING,
                )}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div role="group" aria-label="Filter scenarios" className="flex gap-2">
            {(
              [
                ["all", `All ${FBR_SCENARIOS.length}`],
                ["selected", `Selected ${draft.length}`],
              ] as const
            ).map(([key, label]) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(key)}
                  className={cn(
                    ERP_FORM_PILL,
                    "tabular-nums active:scale-[0.96] transition-[color,background-color,border-color,transform]",
                    ERP_FORM_FOCUS_RING,
                    active ? cn("text-[var(--color-forest)] dark:text-foreground", ERP_FORM_CHOICE_ON) : ERP_FORM_CHOICE_OFF,
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="scrollbar-hide -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-1 pb-2 max-md:max-h-[48dvh]">
          {visibleScenarios.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-[var(--color-field)]/50 px-6 py-12 text-center">
              <p className="text-sm font-semibold text-foreground">
                {tab === "selected" && draft.length === 0
                  ? "No scenarios selected yet"
                  : "No matching scenarios"}
              </p>
              <p className="max-w-xs text-[13px] text-muted-foreground">
                {tab === "selected" && draft.length === 0
                  ? "Switch back to All or pick PRAL defaults to assign scenarios."
                  : "Try searching by SN code, sale type, or buyer status."}
              </p>
              {query || tab === "selected" ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setTab("all");
                  }}
                  className={cn(
                    "mt-1 min-h-10 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-[var(--color-field)]",
                    ERP_FORM_FOCUS_RING,
                  )}
                >
                  Show all {FBR_SCENARIOS.length} scenarios
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleScenarios.map((fixture) => {
                const guide = FBR_DI_SCENARIO_CATALOG.find((row) => row.id === fixture.id);
                const hint = FBR_SCENARIO_ERROR_HINTS[fixture.id as FbrScenarioId];
                const isSelected = draftSet.has(fixture.id);
                const isPassed = passedSet.has(fixture.id);
                const isRetailerOnly = Boolean(guide?.retailerOnly || fixture.retailerOnly);
                const buyerLabel =
                  fixture.buyerRegistration === "Unregistered" ? "Unregistered buyer" : "Registered buyer";

                return (
                  <label
                    key={fixture.id}
                    className={cn(
                      "group flex min-h-16 cursor-pointer items-start gap-3.5 rounded-[14px] border px-3.5 py-3 transition-[background-color,border-color,box-shadow] has-[:focus-visible]:outline-none has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-[var(--color-forest)] has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-card",
                      isSelected ? ERP_FORM_CHOICE_ON : ERP_FORM_CHOICE_OFF,
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={isSelected}
                      onChange={(event) => toggleScenario(fixture.id, event.target.checked)}
                      aria-label={`Assign scenario ${fixture.id}`}
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-[6px] border-2 transition-colors",
                        isSelected
                          ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]"
                          : "border-[#8c938c] bg-card group-hover:border-foreground/50",
                      )}
                    >
                      {isSelected ? <Check className="size-3.5" strokeWidth={3} /> : null}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-md px-2 py-0.5 text-[12px] font-bold tracking-tight tabular-nums",
                            isSelected
                              ? "bg-[var(--color-forest)] text-[var(--color-on-forest)]"
                              : "bg-[var(--color-field)] text-foreground",
                          )}
                        >
                          {fixture.id}
                        </span>
                        <span className="text-[14px] font-semibold leading-snug text-foreground">
                          {guide?.description ?? fixture.description}
                        </span>
                        {isPassed ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-lime)] px-2 py-0.5 text-[11px] font-semibold text-[#1F3A14]">
                            <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                            Passed
                          </span>
                        ) : null}
                        {isRetailerOnly ? (
                          <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                            Retailer only
                          </span>
                        ) : null}
                      </span>

                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px] leading-snug text-muted-foreground">
                        <span className="font-medium text-foreground/80">
                          {guide?.saleType ?? fixture.saleType}
                        </span>
                        <span
                          aria-hidden="true"
                          className="size-1 rounded-full bg-muted-foreground/40"
                        />
                        <span>{buyerLabel}</span>
                      </span>

                      {hint ? (
                        <span className="mt-1 block text-[12px] leading-snug text-muted-foreground/85">
                          {hint}
                        </span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </ErpFormDialog>
    </>
  );
}
