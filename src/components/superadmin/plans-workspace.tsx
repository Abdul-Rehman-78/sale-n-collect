"use client";

import { useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { savePlanForSuperadmin } from "@/actions/plans";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { parseDailyLimitInput } from "@/lib/plan-limits";
import {
  groupPlanModules,
  PLAN_MODULES_LAUNCHING_SOON,
} from "@/lib/plan-module-groups";
import { moduleLabel, normalizeAvailableModuleIds, orderedModuleIds } from "@/lib/team-modules";
import { formatStorageMb } from "@/lib/storage-quota/evaluate";
import { cn } from "@/lib/utils";

export type PlanListItem = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  maxTeamMembers: number | null;
  storageLimitMb: number | null;
  moduleIds: string[];
  active: boolean;
  dailyManualEmailLimit: number | null;
  dailyAutomationEmailLimit: number | null;
  dailyAiQuestionLimit: number | null;
};

type Draft = {
  id?: string;
  key: string;
  name: string;
  description: string;
  /** False means unlimited teammates; the seat count is then ignored. */
  seatLimited: boolean;
  seatCap: string;
  /** False means unlimited storage; the storage cap is then ignored. */
  storageLimited: boolean;
  storageCap: string;
  storageUnit: "MB" | "GB";
  manualEmails: string;
  automationEmails: string;
  aiQuestions: string;
  moduleIds: string[];
  active: boolean;
};

const surfaceClass = "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";
const fieldClass = "min-h-11 bg-card";

function limitText(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

/** "unlimited" for null, otherwise the number, for summaries. */
function limitLabel(value: number | null): string {
  return value === null ? "unlimited" : String(value);
}

function storageDraftFrom(mb: number | null | undefined): {
  storageLimited: boolean;
  storageCap: string;
  storageUnit: "MB" | "GB";
} {
  if (mb === null || mb === undefined) {
    return { storageLimited: false, storageCap: "", storageUnit: "GB" };
  }
  if (mb >= 1024 && mb % 1024 === 0) {
    return { storageLimited: true, storageCap: String(mb / 1024), storageUnit: "GB" };
  }
  return { storageLimited: true, storageCap: String(mb), storageUnit: "MB" };
}

function draftFrom(plan: PlanListItem | null): Draft {
  const storage = storageDraftFrom(plan?.storageLimitMb);
  return {
    id: plan?.id,
    key: plan?.key ?? "",
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    seatLimited: plan ? plan.maxTeamMembers !== null : false,
    seatCap: limitText(plan?.maxTeamMembers),
    ...storage,
    manualEmails: limitText(plan?.dailyManualEmailLimit),
    automationEmails: limitText(plan?.dailyAutomationEmailLimit),
    aiQuestions: limitText(plan?.dailyAiQuestionLimit),
    moduleIds: plan ? normalizeAvailableModuleIds(plan.moduleIds ?? []) : [],
    active: plan?.active ?? true,
  };
}

export function PlansWorkspace({ plans, moduleIds }: { plans: PlanListItem[]; moduleIds: string[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(null));
  const [pending, start] = useTransition();
  const formRef = useRef<HTMLElement>(null);

  const presets = orderedModuleIds(moduleIds);
  const groups = groupPlanModules(presets);
  const editing = Boolean(draft.id);
  const savedPlan = plans.find((plan) => plan.id === draft.id) ?? null;
  const isDirty = JSON.stringify(draft) !== JSON.stringify(draftFrom(savedPlan));
  const seatMissing = draft.seatLimited && draft.seatCap.trim() === "";
  const storageMissing = draft.storageLimited && (!draft.storageCap.trim() || Number(draft.storageCap) < 1);
  const canSubmit = !pending && draft.name.trim() !== "" && (editing || draft.key.trim() !== "") && !seatMissing && !storageMissing;
  const activeCount = plans.filter((plan) => plan.active).length;
  const moduleCount = draft.moduleIds.length;
  const planName = draft.name.trim() || "this plan";
  const teammateText =
    draft.seatLimited && draft.seatCap.trim() !== "" ? `up to ${draft.seatCap} teammates` : "unlimited teammates";

  function patch(next: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...next }));
  }

  function savePlan(next: Draft, successMessage: string, onSaved: () => void) {
    start(async () => {
      const parsedStorage = next.storageLimited ? parseDailyLimitInput(next.storageCap) : null;
      const storageLimitMb =
        parsedStorage !== null ? parsedStorage * (next.storageUnit === "GB" ? 1024 : 1) : null;
      const result = await savePlanForSuperadmin({
        id: next.id,
        key: next.key.trim(),
        name: next.name.trim(),
        description: next.description,
        maxTeamMembers: next.seatLimited ? parseDailyLimitInput(next.seatCap) : null,
        storageLimitMb,
        dailyManualEmailLimit: parseDailyLimitInput(next.manualEmails),
        dailyAutomationEmailLimit: parseDailyLimitInput(next.automationEmails),
        dailyAiQuestionLimit: parseDailyLimitInput(next.aiQuestions),
        moduleIds: next.moduleIds,
        active: next.active,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(successMessage);
      onSaved();
      router.refresh();
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    savePlan(draft, editing ? "Plan saved" : "Plan created", () => setDraft(draftFrom(null)));
  }

  function editPlan(plan: PlanListItem) {
    setDraft(draftFrom(plan));
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function newPlan() {
    setDraft(draftFrom(null));
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleArchive(plan: PlanListItem) {
    savePlan(
      { ...draftFrom(plan), active: !plan.active },
      plan.active ? "Plan archived" : "Plan restored",
      () => setDraft((prev) => (prev.id === plan.id ? draftFrom(null) : prev)),
    );
  }

  function toggleModule(id: string, checked: boolean) {
    setDraft((prev) => ({
      ...prev,
      moduleIds: checked ? [...prev.moduleIds, id] : prev.moduleIds.filter((moduleId) => moduleId !== id),
    }));
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SuperadminHeaderActions>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
          <span>
            <span className="font-semibold text-foreground">{plans.length}</span> packages
          </span>
          <span aria-hidden>·</span>
          <span>
            <span className="font-semibold text-foreground">{activeCount}</span> active
          </span>
          <span aria-hidden>·</span>
          <span>
            <span className="font-semibold text-foreground">{presets.length}</span> modules
          </span>
        </p>
      </SuperadminHeaderActions>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
        <section
          aria-labelledby="plan-list-title"
          className={cn(surfaceClass, "flex min-w-0 flex-col gap-3 p-4 sm:p-5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto")}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 id="plan-list-title" className="text-base font-semibold">
                Packages
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">{plans.length} saved</span>
            </div>
            <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0 sm:min-h-9" onClick={newPlan} disabled={pending}>
              <Plus aria-hidden />
              New plan
            </Button>
          </div>

          <ul className="flex flex-col gap-2.5" aria-label="Plans">
            {!editing && (
              <li
                aria-current="true"
                className="rounded-[var(--radius-card)] border border-dashed border-primary/50 bg-primary/5 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold">{draft.name.trim() || "Untitled plan"}</p>
                  <span className="shrink-0 rounded-full bg-card px-2.5 py-0.5 text-xs font-medium text-primary">Unsaved</span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                  {draft.seatLimited && draft.seatCap.trim() !== "" ? `Up to ${draft.seatCap} teammates` : "Unlimited teammates"}
                  {" · "}
                  {moduleCount}/{presets.length} modules
                </p>
              </li>
            )}

            {plans.map((plan) => {
              const selected = plan.id === draft.id;
              return (
                <li
                  key={plan.id}
                  aria-current={selected ? "true" : undefined}
                  className={cn(
                    "rounded-[var(--radius-card)] border p-4 transition-colors",
                    selected
                      ? "border-primary/40 bg-primary/5"
                      : plan.active
                        ? "border-[var(--color-border-subtle)] bg-card"
                        : "border-dashed border-[var(--color-border-subtle)] bg-muted/30",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{plan.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{plan.key}</p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium",
                        plan.active
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {plan.active ? "Active" : "Archived"}
                    </span>
                  </div>

                  {plan.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{plan.description}</p>}

                  <p className="mt-3 text-xs text-muted-foreground tabular-nums">
                    {plan.maxTeamMembers === null ? "Unlimited teammates" : `Up to ${plan.maxTeamMembers} teammates`}
                    {" · "}
                    {formatStorageMb(plan.storageLimitMb)} storage
                    {" · "}
                    {normalizeAvailableModuleIds(plan.moduleIds).length}/{presets.length} modules
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    Emails/day: {limitLabel(plan.dailyManualEmailLimit)} manual, {limitLabel(plan.dailyAutomationEmailLimit)} automated
                    {" · "}
                    AI/day: {limitLabel(plan.dailyAiQuestionLimit)}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" className="min-h-11 sm:min-h-9" disabled={pending} onClick={() => editPlan(plan)}>
                      <Pencil aria-hidden />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11 sm:min-h-9"
                      disabled={pending}
                      onClick={() => toggleArchive(plan)}
                    >
                      {plan.active ? <Archive aria-hidden /> : <ArchiveRestore aria-hidden />}
                      {plan.active ? "Archive" : "Restore"}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {plans.length === 0 && (
            <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-4 text-sm text-muted-foreground">
              No saved plans yet. Create one to start assigning companies.
            </p>
          )}
        </section>

        <section
          ref={formRef}
          aria-labelledby="plan-form-title"
          className={cn(surfaceClass, "min-w-0")}
        >
          <header className="sticky -top-6 z-20 flex flex-wrap items-center justify-between gap-3 rounded-t-[var(--radius-card)] border-b border-[var(--color-border-subtle)] bg-card px-5 pt-10 pb-4 sm:px-6">
            <h2 id="plan-form-title" className="min-w-0 text-base font-medium">
              Companies on <strong className="font-semibold">{planName}</strong> get{" "}
              <strong className="font-semibold">
                {moduleCount} {moduleCount === 1 ? "module" : "modules"}
              </strong>{" "}
              and {teammateText}.
            </h2>
            <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
              <span className="mr-auto text-sm text-muted-foreground sm:mr-2">
                {isDirty ? "Unsaved" : editing ? "Saved" : "Not saved"}
              </span>
              {(editing || isDirty) && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 sm:min-h-9"
                  disabled={pending}
                  onClick={() => setDraft(draftFrom(null))}
                >
                  Cancel
                </Button>
              )}
              <Button type="submit" form="plan-form" className="min-h-11 sm:min-h-9" disabled={!canSubmit}>
                {pending ? "Saving…" : editing ? "Save changes" : "Create plan"}
              </Button>
            </div>
          </header>

          <form id="plan-form" onSubmit={onSubmit} className="flex flex-col">
            <div className="flex flex-col gap-7 p-5 sm:p-6">
              <FormSection step={1} title="Details">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="plan-name">Plan name</Label>
                    <Input
                      id="plan-name"
                      value={draft.name}
                      disabled={pending}
                      placeholder="Starter"
                      onChange={(event) => patch({ name: event.target.value })}
                      className={fieldClass}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="plan-key">Plan key</Label>
                    <Input
                      id="plan-key"
                      value={draft.key}
                      disabled={editing || pending}
                      placeholder="starter"
                      onChange={(event) => patch({ key: event.target.value.toLowerCase() })}
                      className={cn(fieldClass, "font-mono")}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="plan-description">
                      Description <span className="font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <Textarea
                      id="plan-description"
                      value={draft.description}
                      disabled={pending}
                      placeholder="Shown on company plan cards"
                      rows={2}
                      onChange={(event) => patch({ description: event.target.value })}
                    />
                  </div>
                </div>
              </FormSection>

              <FormSection step={2} title="Seats and availability">
                <div className="grid gap-4 sm:grid-cols-2">
                  <fieldset className={cn(surfaceClass, "flex min-w-0 flex-col gap-1 p-4")}>
                    <legend className="px-1 text-sm font-medium">Teammate limit</legend>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                      <input
                        type="radio"
                        name="plan-seat-mode"
                        className="size-4 accent-[var(--color-primary)]"
                        checked={!draft.seatLimited}
                        disabled={pending}
                        onChange={() => patch({ seatLimited: false })}
                      />
                      Unlimited
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                        <input
                          type="radio"
                          name="plan-seat-mode"
                          className="size-4 accent-[var(--color-primary)]"
                          checked={draft.seatLimited}
                          disabled={pending}
                          onChange={() => patch({ seatLimited: true })}
                        />
                        Limit to
                      </label>
                      <Input
                        id="plan-seats"
                        aria-label="Teammate limit"
                        inputMode="numeric"
                        value={draft.seatCap}
                        disabled={pending || !draft.seatLimited}
                        placeholder="Number"
                        onChange={(event) => patch({ seatCap: event.target.value.replace(/[^0-9]/g, "") })}
                        className={cn(fieldClass, "w-28")}
                      />
                    </div>
                    {seatMissing && <p className="text-xs text-destructive">Enter a limit, or choose Unlimited.</p>}
                  </fieldset>

                  <label className={cn(surfaceClass, "flex min-h-11 cursor-pointer items-start gap-3 p-4")}>
                    <Checkbox
                      className="mt-0.5"
                      checked={draft.active}
                      disabled={pending}
                      onCheckedChange={(next) => patch({ active: next === true })}
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">Active</span>
                      <span className="text-xs text-muted-foreground">Inactive plans can&apos;t be assigned.</span>
                    </span>
                  </label>

                  <fieldset className={cn(surfaceClass, "flex min-w-0 flex-col gap-1 p-4 sm:col-span-2")}>
                    <legend className="px-1 text-sm font-medium">Storage limit (files + database)</legend>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                        <input
                          type="radio"
                          name="plan-storage-mode"
                          className="size-4 accent-[var(--color-primary)]"
                          checked={!draft.storageLimited}
                          disabled={pending}
                          onChange={() => patch({ storageLimited: false })}
                        />
                        Unlimited
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                          <input
                            type="radio"
                            name="plan-storage-mode"
                            className="size-4 accent-[var(--color-primary)]"
                            checked={draft.storageLimited}
                            disabled={pending}
                            onChange={() => patch({ storageLimited: true })}
                          />
                          Limit to
                        </label>
                        <Input
                          id="plan-storage-cap"
                          aria-label="Storage limit"
                          inputMode="numeric"
                          value={draft.storageCap}
                          disabled={pending || !draft.storageLimited}
                          placeholder="1"
                          onChange={(event) => patch({ storageCap: event.target.value.replace(/[^0-9]/g, "") })}
                          className={cn(fieldClass, "w-24")}
                        />
                        <div className="flex h-11 rounded-full border border-[var(--color-border-subtle)] p-1">
                          {(["MB", "GB"] as const).map((unit) => (
                            <button
                              key={unit}
                              type="button"
                              disabled={pending || !draft.storageLimited}
                              onClick={() => patch({ storageUnit: unit })}
                              className={cn(
                                "rounded-full px-3 text-xs font-semibold transition-colors disabled:opacity-50",
                                draft.storageUnit === unit
                                  ? "bg-foreground text-background"
                                  : "text-muted-foreground",
                              )}
                            >
                              {unit}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    {storageMissing && <p className="text-xs text-destructive">Enter a storage limit, or choose Unlimited.</p>}
                  </fieldset>
                </div>
              </FormSection>

              <FormSection step={3} title="Daily limits">
                <div className="grid gap-4 sm:grid-cols-3">
                  {(
                    [
                      { id: "plan-manual-emails", label: "Manual emails", field: "manualEmails", hint: "Sent by people" },
                      { id: "plan-automation-emails", label: "Automated emails", field: "automationEmails", hint: "Sent by the system" },
                      { id: "plan-ai-questions", label: "AI questions", field: "aiQuestions", hint: "Insights assistant" },
                    ] as const
                  ).map((item) => (
                    <div key={item.id} className="flex flex-col gap-1.5">
                      <Label htmlFor={item.id}>{item.label} / day</Label>
                      <Input
                        id={item.id}
                        inputMode="numeric"
                        value={draft[item.field]}
                        disabled={pending}
                        placeholder="Unlimited"
                        onChange={(event) => patch({ [item.field]: event.target.value.replace(/[^0-9]/g, "") } as Partial<Draft>)}
                        className={fieldClass}
                      />
                    </div>
                  ))}
                </div>
              </FormSection>

              <FormSection
                step={4}
                title="Modules"
                aside={
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {moduleCount} of {presets.length} on
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9"
                      disabled={pending}
                      onClick={() => patch({ moduleIds: [...presets] })}
                    >
                      Select all
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9"
                      disabled={pending}
                      onClick={() => patch({ moduleIds: [] })}
                    >
                      Clear
                    </Button>
                  </div>
                }
              >
                <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-muted/40 px-4 py-3">
                  <Checkbox checked disabled aria-label="Team and users, always on" />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      Team and users
                      <span className="rounded-full bg-card px-2 py-px text-[11px] font-normal text-emerald-700 dark:text-emerald-300">
                        Always on
                      </span>
                    </span>
                  </span>
                </div>

                {groups.map((group) => (
                  <div key={group.id} className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {group.moduleIds.filter((id) => draft.moduleIds.includes(id)).length} of {group.moduleIds.length}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.moduleIds.map((id) => (
                        <ModuleTile
                          key={id}
                          id={id}
                          on={draft.moduleIds.includes(id)}
                          disabled={pending}
                          onToggle={toggleModule}
                        />
                      ))}
                    </div>
                  </div>
                ))}

              </FormSection>
            </div>

          </form>
        </section>
      </div>
    </div>
  );
}

function FormSection({
  step,
  title,
  aside,
  children,
}: {
  step: number;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          <span className="mr-2 text-muted-foreground tabular-nums">{step}</span>
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </div>
  );
}

function ModuleTile({
  id,
  on,
  disabled,
  onToggle,
}: {
  id: string;
  on: boolean;
  disabled: boolean;
  onToggle: (id: string, checked: boolean) => void;
}) {
  return (
    <label
      className={cn(
        "inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-3 text-sm font-medium transition-colors",
        on ? "border-primary/40 bg-primary/5" : "border-[var(--color-border-subtle)] bg-card",
      )}
    >
      <Checkbox className="size-3.5" checked={on} disabled={disabled} onCheckedChange={(next) => onToggle(id, next === true)} />
      <span className="truncate">{moduleLabel(id)}</span>
      {PLAN_MODULES_LAUNCHING_SOON.has(id) && (
        <span className="rounded-full bg-muted px-1.5 text-[10px] font-normal leading-4 text-muted-foreground">Soon</span>
      )}
    </label>
  );
}
