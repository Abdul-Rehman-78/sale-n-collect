"use client";

import { useRef, useState } from "react";
import { CalendarClock, Save } from "lucide-react";
import { saveWhatsAppBillingAutomation } from "@/actions/whatsapp-billing";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import { useInvoiceNavigationGuard } from "@/components/sale-invoice/use-invoice-navigation-guard";
import type { BillingAutomationRecord, BillingTemplateRecord } from "@/lib/collections/whatsapp-billing/types";
import type { BillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import { nextRunAt, parseTimeOfDay } from "@/lib/collections/whatsapp-billing/schedule";
import { BillingFilterFields, filterChips } from "./billing-filters";
import { BillingButton, BillingDrawer, BillingField, CONTROL, errorText, showWhen } from "./billing-ui";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function AutomationEditor({ rule, selectedIds, filters, templates, parties, employees, onClose, onSaved }: {
  rule: BillingAutomationRecord | null; selectedIds: string[]; filters: BillingFilters; templates: BillingTemplateRecord[];
  parties?: string[]; employees?: string[]; onClose: () => void; onSaved: () => void;
}) {
  const [initial] = useState(() => ({
    id: rule?.id, name: rule?.name ?? "", frequency: rule?.frequency ?? "weekly", weekday: rule?.weekday ?? 1,
    dayOfMonth: rule?.dayOfMonth ?? 1, timeOfDay: rule?.timeOfDay.slice(0, 5) ?? "09:00", timezone: rule?.timezone ?? "Asia/Karachi",
    templateId: rule?.templateId ?? templates.find((row) => row.isDefault)?.id ?? templates[0]?.id ?? "", isActive: rule?.isActive ?? true,
    audience: rule?.audience ?? (selectedIds.length ? "selected" : "filters"), filters: rule?.filters ?? filters,
    receivableIds: rule?.receivableIds ?? selectedIds,
  }));
  const [draft, setDraft] = useState(initial);
  const [replace, setReplace] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useInvoiceNavigationGuard(dirty || saving, "Discard unsaved automation changes and leave?");
  const [discard, setDiscard] = useState(false);
  function close() { if (dirty) setDiscard(true); else onClose(); }
  let nextLabel = "Complete the schedule to see the next run.";
  try {
    const unchanged = rule && rule.frequency === draft.frequency && rule.timeOfDay.slice(0, 5) === draft.timeOfDay && rule.timezone === draft.timezone && (draft.frequency === "weekly" ? rule.weekday === draft.weekday : rule.dayOfMonth === draft.dayOfMonth);
    if (unchanged && rule.nextRunAt) nextLabel = showWhen(rule.nextRunAt, draft.timezone);
    else if (parseTimeOfDay(draft.timeOfDay) && draft.dayOfMonth >= 1 && draft.dayOfMonth <= 28) nextLabel = showWhen(nextRunAt({ ...draft, timeZone: draft.timezone }, new Date()).toISOString(), draft.timezone);
  } catch { /* Inline validation is shown on save. */ }
  async function save() {
    if (lock.current) return;
    if (!draft.name.trim()) { setError("Enter an automation name."); return; }
    if (!draft.templateId) { setError("Choose a notice."); return; }
    if (draft.audience === "selected" && (!draft.receivableIds.length || draft.receivableIds.length > 500)) { setError("Select between 1 and 500 invoices, or use dynamic filters."); return; }
    if (draft.audience === "filters" && draft.filters.period === "custom" && (!draft.filters.from || !draft.filters.to || draft.filters.from > draft.filters.to)) { setError("Choose a valid audience date range."); return; }
    lock.current = true; setSaving(true); setError("");
    try { await saveWhatsAppBillingAutomation(draft); onSaved(); }
    catch (err) { setError(errorText(err)); } finally { lock.current = false; setSaving(false); }
  }
  return <>
    <BillingDrawer open onClose={close} title={rule ? "Edit automation" : "New automation"} description="Set who receives the reminder and when it repeats." busy={saving} footer={<div className="flex justify-between gap-2"><BillingButton disabled={saving} onClick={close}>Cancel</BillingButton><BillingButton primary disabled={saving} onClick={() => void save()}><Save className="size-4" />{saving ? "Saving…" : rule ? "Save changes" : "Create automation"}</BillingButton></div>}>
      <div className="space-y-7">
        <BillingField label="Automation name"><Input aria-label="Automation name" value={draft.name} maxLength={80} placeholder="Weekly overdue reminders" onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={CONTROL} /></BillingField>
        <section className="space-y-4 border-t border-[var(--color-border-subtle)] pt-5"><h3 className="text-sm font-medium">Audience</h3>
          {rule ? <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-muted p-3 text-xs leading-relaxed"><input type="checkbox" checked={replace} onChange={(event) => { setReplace(event.target.checked); if (!event.target.checked) setDraft({ ...draft, audience: initial.audience, receivableIds: initial.receivableIds, filters: initial.filters }); }} className="mt-0.5 size-4 shrink-0 accent-[var(--color-forest)]" />Replace the saved audience</label> : null}
          <fieldset disabled={Boolean(rule && !replace)} className="space-y-4 disabled:opacity-65">
            <div className="grid grid-cols-2 gap-2">{[{ value: "selected", title: "Fixed invoices", detail: "Up to 500 invoices" }, { value: "filters", title: "Dynamic filters", detail: "Matches at each run" }].map((item) => <label key={item.value} className={`cursor-pointer rounded-2xl border p-3 ${draft.audience === item.value ? "border-[var(--color-violet-deep)] bg-[color-mix(in_oklab,var(--color-violet-soft)_20%,transparent)]" : "border-[var(--color-border-subtle)]"}`}><input type="radio" name="automation-audience" value={item.value} checked={draft.audience === item.value} onChange={() => setDraft({ ...draft, audience: item.value as "selected" | "filters" })} className="size-4 accent-[var(--color-forest)]" /><p className="mt-2 text-sm font-medium">{item.title}</p><p className="mt-1 text-xs text-muted-foreground">{item.detail}</p></label>)}</div>
            {draft.audience === "selected" ? <div className="space-y-3 rounded-2xl bg-muted p-4"><p className="text-sm font-medium tabular-nums">{draft.receivableIds.length.toLocaleString("en-PK")} invoice(s)</p><p className="text-xs text-muted-foreground">Only these invoices will be considered. Paid and opted-out invoices are skipped.</p>{rule && replace ? <BillingButton onClick={() => setDraft({ ...draft, receivableIds: selectedIds })} disabled={!selectedIds.length}>Use current queue selection ({selectedIds.length})</BillingButton> : null}{draft.receivableIds.length > 500 || !draft.receivableIds.length ? <p className="text-xs text-destructive">Choose 1–500 invoices in Pending cash, or switch to dynamic filters.</p> : null}</div> : <BillingFilterFields filters={draft.filters} onChange={(patch) => setDraft({ ...draft, filters: { ...draft.filters, ...patch } })} parties={parties} employees={employees} includeSearch />}
          </fieldset>
          {rule && !replace ? <p className="text-xs leading-relaxed text-muted-foreground">The saved {rule.audience === "selected" ? `${rule.receivableIds.length} invoice audience` : "dynamic filters"} will be kept.</p> : null}
        </section>
        <section className="space-y-4 border-t border-[var(--color-border-subtle)] pt-5"><h3 className="text-sm font-medium">Message</h3><BillingField label="Notice"><ErpDropdown aria-label="Automation notice" value={draft.templateId} options={templates.map((row) => ({ value: row.id, label: row.name }))} onChange={(templateId) => setDraft({ ...draft, templateId })} className={CONTROL} /></BillingField></section>
        <section className="space-y-4 border-t border-[var(--color-border-subtle)] pt-5"><h3 className="text-sm font-medium">Schedule</h3><div className="grid grid-cols-2 gap-3">
          <BillingField label="Repeat"><ErpDropdown aria-label="Repeat frequency" value={draft.frequency} options={[{ value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }]} onChange={(value) => setDraft({ ...draft, frequency: value as typeof draft.frequency })} className={CONTROL} /></BillingField>
          {draft.frequency === "weekly" ? <BillingField label="Weekday"><ErpDropdown aria-label="Weekday" value={String(draft.weekday)} options={WEEKDAYS.map((label, i) => ({ value: String(i), label }))} onChange={(value) => setDraft({ ...draft, weekday: Number(value) })} className={CONTROL} /></BillingField> : <BillingField label={draft.frequency === "quarterly" ? "Day of quarter’s first month" : "Day of month"}><Input aria-label="Day of month" type="number" inputMode="numeric" min={1} max={28} value={draft.dayOfMonth || ""} onChange={(event) => setDraft({ ...draft, dayOfMonth: Number(event.target.value) })} className={CONTROL} /></BillingField>}
          <BillingField label="Time"><Input aria-label="Automation time" type="time" value={draft.timeOfDay} onChange={(event) => setDraft({ ...draft, timeOfDay: event.target.value })} className={CONTROL} /></BillingField><BillingField label="Timezone"><Input aria-label="Automation timezone" value={draft.timezone} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })} className={CONTROL} /></BillingField>
        </div><label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={draft.isActive} onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })} className="size-4 accent-[var(--color-forest)]" />Active</label></section>
        <div className="rounded-2xl bg-muted p-4"><p className="flex items-center gap-2 text-sm font-medium"><CalendarClock className="size-4" />{rule ? "Schedule preview" : "Next scheduled run"}</p><p className="mt-2 text-sm tabular-nums">{nextLabel}</p><p className="mt-1 text-xs text-muted-foreground">{draft.timezone} · Automatic sending is off. Use Run now.</p><p className="mt-3 text-xs leading-relaxed text-muted-foreground">{draft.audience === "selected" ? `${draft.receivableIds.length} fixed invoices` : filterChips(draft.filters).map((chip) => chip.label).join(" · ") || "All eligible pending invoices"}</p></div>
        {error ? <p role="alert" className="rounded-xl bg-destructive/5 p-3 text-sm text-destructive">{error}</p> : null}
      </div>
    </BillingDrawer>
    {discard ? <BillingDrawer open narrow title="Discard changes?" description="Your automation changes have not been saved." onClose={() => setDiscard(false)} footer={<div className="flex justify-end gap-2"><BillingButton onClick={() => setDiscard(false)}>Keep editing</BillingButton><BillingButton destructive onClick={onClose}>Discard changes</BillingButton></div>}><p className="text-sm text-muted-foreground">The saved automation will stay as it is.</p></BillingDrawer> : null}
  </>;
}
