"use client";

import { useState } from "react";
import { Play, Plus } from "lucide-react";
import { toast } from "sonner";
import { deleteEmailBillingAutomation, runEmailBillingAutomation, saveEmailBillingAutomation, toggleEmailBillingAutomation } from "@/actions/email-billing";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import type { BillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import type { EmailBillingAutomationRecord, EmailBillingTemplateRecord } from "@/lib/collections/email-billing/types";
import { BillingButton, BillingDrawer, BillingField, BillingRowMenu, BillingState, CONTROL, errorText, showWhen } from "../whatsapp-billing/billing-ui";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function scheduleLabel(a: EmailBillingAutomationRecord) {
  const at = a.timeOfDay;
  if (a.frequency === "weekly") return `Every ${WEEKDAYS[a.weekday] ?? "week"} at ${at}`;
  if (a.frequency === "monthly") return `Monthly on day ${a.dayOfMonth} at ${at}`;
  return `Quarterly on day ${a.dayOfMonth} at ${at}`;
}

type Draft = {
  id?: string; name: string; frequency: string; weekday: number; dayOfMonth: number; timeOfDay: string;
  audience: "selected" | "filters"; templateId: string; isActive: boolean;
};

export function EmailAutomationsPanel({ automations, templates, loading, error, canAutomate, selectedIds, filters, onChanged }: {
  automations: EmailBillingAutomationRecord[];
  templates: EmailBillingTemplateRecord[];
  loading: boolean;
  error: string;
  canAutomate: boolean;
  selectedIds: string[];
  filters: BillingFilters;
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [removing, setRemoving] = useState<EmailBillingAutomationRecord | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedFilters, setSavedFilters] = useState<BillingFilters | null>(null);

  function create() {
    setSavedIds(selectedIds);
    setSavedFilters(filters);
    setDraft({ name: "", frequency: "monthly", weekday: 1, dayOfMonth: 1, timeOfDay: "09:00", audience: selectedIds.length ? "selected" : "filters", templateId: (templates.find((t) => t.isDefault) ?? templates[0])?.id ?? "", isActive: true });
  }
  function edit(a: EmailBillingAutomationRecord) {
    setSavedIds(a.receivableIds);
    setSavedFilters(a.filters);
    setDraft({ id: a.id, name: a.name, frequency: a.frequency, weekday: a.weekday, dayOfMonth: a.dayOfMonth, timeOfDay: a.timeOfDay, audience: a.audience, templateId: a.templateId, isActive: a.isActive });
  }
  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      await saveEmailBillingAutomation({ ...draft, timezone: "Asia/Karachi", receivableIds: draft.audience === "selected" ? savedIds : [], filters: savedFilters ?? filters });
      toast.success("Automation saved.");
      setDraft(null);
      onChanged();
    } catch (err) { toast.error(errorText(err)); }
    finally { setSaving(false); }
  }
  async function run(a: EmailBillingAutomationRecord) {
    setBusyId(a.id);
    try {
      const result = await runEmailBillingAutomation(a.id);
      toast.success(`Sent ${result.sent}, failed ${result.failed}, skipped ${result.skipped}.${result.incomplete ? " More remain; run again to continue." : ""}`);
      onChanged();
    } catch (err) { toast.error(errorText(err)); }
    finally { setBusyId(""); }
  }
  async function toggle(a: EmailBillingAutomationRecord) {
    setBusyId(a.id);
    try { await toggleEmailBillingAutomation(a.id, !a.isActive); onChanged(); }
    catch (err) { toast.error(errorText(err)); }
    finally { setBusyId(""); }
  }
  async function remove() {
    if (!removing) return;
    setBusyId(removing.id);
    try { await deleteEmailBillingAutomation(removing.id); toast.success("Automation deleted."); onChanged(); setRemoving(null); }
    catch (err) { toast.error(errorText(err)); }
    finally { setBusyId(""); }
  }
  const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? "Template";

  return <section className="overflow-hidden rounded-3xl bg-card" aria-label="Email billing automations">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] p-4 md:px-5">
      <div><h2 className="cursor-default text-sm font-medium select-none">Automations</h2><p className="mt-1 text-xs text-muted-foreground">Email monthly invoices on a schedule. Each invoice is sent once per cycle. Use Run now to send immediately.</p></div>
      {canAutomate ? <BillingButton primary onClick={create} disabled={!templates.length}><Plus className="size-4" />New automation</BillingButton> : null}
    </div>
    {error ? <BillingState error title="Could not load automations" detail={error} onRetry={onChanged} />
      : loading && !automations.length ? <BillingState loading title="Loading automations" />
      : !automations.length ? <BillingState title="No automations yet" detail="Create a rule to email your monthly invoices on a schedule." />
      : <ul className="divide-y divide-[var(--color-border-subtle)]">{automations.map((a) => <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 p-4 md:px-5">
        <div className="min-w-0"><p className="text-sm font-medium">{a.name}<span className={`ml-2 rounded-md px-1.5 py-0.5 text-[11px] font-normal ${a.isActive ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" : "bg-muted text-muted-foreground"}`}>{a.isActive ? "Active" : "Paused"}</span></p>
          <p className="mt-1 text-xs text-muted-foreground">{scheduleLabel(a)} · {a.audience === "selected" ? `${a.receivableIds.length} chosen invoice${a.receivableIds.length === 1 ? "" : "s"}` : "Monthly invoices matching filters"} · {templateName(a.templateId)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Last run {showWhen(a.lastRunAt)} · Next {a.isActive ? showWhen(a.nextRunAt) : "—"}</p></div>
        {canAutomate ? <div className="flex items-center gap-1"><BillingButton disabled={busyId === a.id} onClick={() => void run(a)}><Play className="size-4" />{busyId === a.id ? "Running…" : "Run now"}</BillingButton>
          <BillingRowMenu label={`Actions for ${a.name}`} actions={[{ label: "Edit", onClick: () => edit(a) }, { label: a.isActive ? "Pause" : "Resume", onClick: () => void toggle(a) }, { label: "Delete", destructive: true, onClick: () => setRemoving(a) }]} /></div> : null}
      </li>)}</ul>}
    {draft ? <BillingDrawer open onClose={() => { if (!saving) setDraft(null); }} busy={saving} narrow title={draft.id ? "Edit automation" : "New automation"}
      footer={<div className="flex justify-end gap-2"><BillingButton disabled={saving} onClick={() => setDraft(null)}>Cancel</BillingButton><BillingButton primary disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save automation"}</BillingButton></div>}>
      <div className="space-y-5">
        <BillingField htmlFor="email-auto-name" label="Name"><Input id="email-auto-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={CONTROL} maxLength={80} /></BillingField>
        <BillingField label="Frequency"><ErpDropdown aria-label="Frequency" value={draft.frequency} options={[{ value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }]} onChange={(frequency) => setDraft({ ...draft, frequency })} className={CONTROL} /></BillingField>
        {draft.frequency === "weekly"
          ? <BillingField label="Weekday"><ErpDropdown aria-label="Weekday" value={String(draft.weekday)} options={WEEKDAYS.map((label, i) => ({ value: String(i), label }))} onChange={(v) => setDraft({ ...draft, weekday: Number(v) })} className={CONTROL} /></BillingField>
          : <BillingField htmlFor="email-auto-day" label="Day of month (1–28)"><Input id="email-auto-day" type="number" inputMode="numeric" min={1} max={28} value={draft.dayOfMonth} onChange={(e) => setDraft({ ...draft, dayOfMonth: Number(e.target.value) })} className={CONTROL} /></BillingField>}
        <BillingField htmlFor="email-auto-time" label="Time (Asia/Karachi)"><Input id="email-auto-time" type="time" value={draft.timeOfDay} onChange={(e) => setDraft({ ...draft, timeOfDay: e.target.value })} className={CONTROL} /></BillingField>
        <BillingField label="Audience"><ErpDropdown aria-label="Audience" value={draft.audience} options={[{ value: "filters", label: "Monthly invoices matching current filters" }, { value: "selected", label: `Chosen invoices (${savedIds.length})` }]} onChange={(audience) => setDraft({ ...draft, audience: audience as "selected" | "filters" })} className={CONTROL} /></BillingField>
        <BillingField label="Template"><ErpDropdown aria-label="Template" value={draft.templateId} options={templates.map((t) => ({ value: t.id, label: t.name }))} onChange={(templateId) => setDraft({ ...draft, templateId })} className={CONTROL} /></BillingField>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} className="size-4 accent-[var(--color-forest)]" />Active</label>
      </div>
    </BillingDrawer> : null}
    <ConfirmDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open && !busyId) setRemoving(null); }} title="Delete automation?" confirmVariant="destructive" description={removing ? `“${removing.name}” will stop running. Sent emails stay in history.` : ""} confirmLabel="Delete" cancelLabel="Cancel" pending={Boolean(busyId)} dir="ltr" lang="en" onConfirm={remove} />
  </section>;
}
