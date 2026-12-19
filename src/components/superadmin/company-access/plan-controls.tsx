"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { assignPlanForCompany, setSeatOverrideForCompany, type CompanyPlanPanel } from "@/actions/plans";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { allModuleIds, normalizeAvailableModuleIds } from "@/lib/team-modules";
import { formatStorageMb } from "@/lib/storage-quota/evaluate";
import { cn } from "@/lib/utils";

type OverrideMode = "plan" | "unlimited" | "custom";

export const PRESET_TOTAL = allModuleIds().length;

export function limitText(value: number | null): string {
  return value === null ? "Unlimited" : String(value);
}

function initialOverride(panel: CompanyPlanPanel): { mode: OverrideMode; customLimit: string } {
  if (panel.override === undefined) return { mode: "plan", customLimit: "" };
  if (panel.override === null) return { mode: "unlimited", customLimit: "" };
  return { mode: "custom", customLimit: String(panel.override) };
}

/** Plan picker. Calls `onDone` after a plan is assigned so the parent can reload policies. */
export function ChangePlanDialog({
  tenantId,
  panel,
  open,
  onOpenChange,
  onDone,
}: {
  tenantId: string;
  panel: CompanyPlanPanel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [planId, setPlanId] = useState<string | null>(panel.plan?.id ?? null);
  const [notes, setNotes] = useState(panel.notes ?? "");

  const plan = panel.plan;
  const selectable = panel.plans.filter((item) => item.active || item.id === plan?.id);
  const planChanged = planId !== (plan?.id ?? null);

  function applyPlan() {
    if (!planId) return;
    start(async () => {
      const result = await assignPlanForCompany({ tenantId, planId, notes });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Plan assigned");
      onOpenChange(false);
      onDone();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="flex max-h-[100dvh] w-full max-w-full flex-col gap-0 overflow-hidden p-0 sm:max-h-[min(90dvh,44rem)] sm:max-w-xl">
        <DialogHeader className="border-b border-[var(--color-border-subtle)] px-6 py-4">
          <DialogTitle>Change plan</DialogTitle>
          <DialogDescription>The plan sets which features the company has.</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
          <div role="radiogroup" aria-label="Plan" className="flex flex-col gap-2">
            {selectable.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={planId === item.id}
                disabled={pending}
                onClick={() => setPlanId(item.id)}
                className={cn(
                  "rounded-[var(--radius-card)] border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                  planId === item.id ? "border-primary bg-primary/5" : "border-[var(--color-border-subtle)] bg-card hover:bg-muted/50",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{item.name}</span>
                  {!item.active && <span className="text-xs text-muted-foreground">Archived</span>}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                  {item.maxTeamMembers === null ? "Unlimited teammates" : `Up to ${item.maxTeamMembers} teammates`}
                  {" · "}
                  {formatStorageMb(item.storageLimitMb)} storage
                  {" · "}
                  {normalizeAvailableModuleIds(item.moduleIds).length}/{PRESET_TOTAL} features
                  {" · "}
                  Emails {limitText(item.dailyManualEmailLimit)} / {limitText(item.dailyAutomationEmailLimit)} per day
                  {" · "}
                  AI {limitText(item.dailyAiQuestionLimit)} / day
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="plan-notes">Notes (optional)</Label>
            <Input id="plan-notes" value={notes} disabled={pending} onChange={(event) => setNotes(event.target.value)} className="min-h-11" />
          </div>
        </div>

        <DialogFooter className="m-0 rounded-none border-t border-[var(--color-border-subtle)] bg-card px-6 py-4">
          <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button className="min-h-11" disabled={pending || !planId || !planChanged} onClick={applyPlan}>
            {pending ? "Saving…" : "Assign plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Team member cap: use the plan's cap, unlimited, or a custom number. */
export function TeamCapCard({
  tenantId,
  panel,
  onDone,
}: {
  tenantId: string;
  panel: CompanyPlanPanel;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const initial = initialOverride(panel);
  const [mode, setMode] = useState<OverrideMode>(initial.mode);
  const [customLimit, setCustomLimit] = useState(initial.customLimit);

  function applySeatCap() {
    const parsed = customLimit.trim() === "" ? null : Number(customLimit);
    start(async () => {
      const result = await setSeatOverrideForCompany({
        tenantId,
        mode,
        customLimit: mode === "custom" ? parsed : undefined,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Team member cap saved");
      onDone();
    });
  }

  return (
    <section aria-label="Team member cap" className="flex flex-col gap-4 rounded-3xl bg-card p-5 md:px-7 md:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">Team member cap</h2>
        <div role="radiogroup" aria-label="Team member cap" className="flex flex-wrap gap-2">
          {(
            [
              { id: "plan", label: "Use plan" },
              { id: "unlimited", label: "Unlimited" },
              { id: "custom", label: "Custom" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={mode === option.id}
              disabled={pending}
              onClick={() => setMode(option.id)}
              className={cn(
                "h-11 rounded-full border px-[18px] text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)]",
                mode === option.id
                  ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-white"
                  : "border-[var(--color-border-subtle)] bg-card hover:bg-muted/60",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {mode === "custom" && (
        <div className="flex flex-col gap-1.5 sm:max-w-xs">
          <Label htmlFor="seat-override">Maximum team members</Label>
          <Input
            id="seat-override"
            inputMode="numeric"
            value={customLimit}
            onChange={(event) => setCustomLimit(event.target.value.replace(/[^0-9]/g, ""))}
            className="min-h-11"
          />
        </div>
      )}
      <div className="flex justify-end">
        <Button variant="outline" className="min-h-11 rounded-full" disabled={pending} onClick={applySeatCap}>
          Save team cap
        </Button>
      </div>
    </section>
  );
}
