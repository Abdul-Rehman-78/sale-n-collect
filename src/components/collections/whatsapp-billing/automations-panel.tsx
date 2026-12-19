"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarClock, Plus, RefreshCw, Zap } from "lucide-react";
import { toast } from "sonner";
import { deleteWhatsAppBillingAutomation, loadWhatsAppBillingAudienceNames, loadWhatsAppBillingAutomations, runWhatsAppBillingAutomation, setWhatsAppBillingAutomationActive } from "@/actions/whatsapp-billing";
import type { BillingAutomationRecord, BillingTemplateRecord } from "@/lib/collections/whatsapp-billing/types";
import type { BillingFilters } from "@/lib/collections/whatsapp-billing/filters";
import { cn } from "@/lib/utils";
import { AutomationEditor } from "./automation-editor";
import { filterChips } from "./billing-filters";
import { BillingButton, BillingDrawer, BillingRowMenu, BillingState, errorText, showWhen } from "./billing-ui";
import { useBillingResource } from "./use-billing-resource";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function scheduleLabel(row: BillingAutomationRecord) {
  return row.frequency === "weekly" ? `Every ${WEEKDAYS[row.weekday]}` : row.frequency === "monthly" ? `Monthly · day ${row.dayOfMonth}` : `Quarterly · day ${row.dayOfMonth}`;
}

export function AutomationsPanel({ canAutomate, templates, templatesLoading, selectedIds, filters, parties, employees, createRequest, onCreateConsumed }: {
  canAutomate: boolean; templates: BillingTemplateRecord[]; templatesLoading: boolean; selectedIds: string[];
  filters: BillingFilters; parties?: string[]; employees?: string[]; createRequest: number; onCreateConsumed: () => void;
}) {
  const resource = useBillingResource(loadWhatsAppBillingAutomations);
  const [editor, setEditor] = useState<{ rule: BillingAutomationRecord | null } | null>(null);
  const [names, setNames] = useState<{ parties: string[]; employees: string[] } | null>(null);
  useEffect(() => {
    if (!editor || parties || names) return;
    let live = true;
    void loadWhatsAppBillingAudienceNames().then((value) => { if (live) setNames(value); }).catch(() => undefined);
    return () => { live = false; };
  }, [editor, parties, names]);
  useEffect(() => { if (createRequest && canAutomate && templates.length) { setEditor({ rule: null }); onCreateConsumed(); } }, [createRequest, canAutomate, templates.length, onCreateConsumed]);
  const [confirmation, setConfirmation] = useState<{ kind: "run" | "delete"; row: BillingAutomationRecord } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  const rows = resource.data ?? [];
  async function toggle(row: BillingAutomationRecord) {
    if (lock.current) return; lock.current = true; setBusy(row.id);
    try { await setWhatsAppBillingAutomationActive(row.id, !row.isActive); await resource.refresh(); }
    catch (err) { toast.error(errorText(err)); } finally { setBusy(null); lock.current = false; }
  }
  async function confirm() {
    if (!confirmation || lock.current) return;
    lock.current = true; setBusy(confirmation.row.id);
    try {
      if (confirmation.kind === "delete") { await deleteWhatsAppBillingAutomation(confirmation.row.id); toast.success("Automation deleted."); }
      else { const result = await runWhatsAppBillingAutomation(confirmation.row.id); const message = `Sent ${result.sent}, skipped ${result.skipped}, failed ${result.failed}.${result.incomplete ? " More invoices remain. Run again to continue." : ""}`; if (result.failed) toast.error(message); else toast.success(message); }
      setConfirmation(null); await resource.refresh();
    } catch (err) { toast.error(errorText(err)); } finally { setBusy(null); lock.current = false; }
  }
  return <section className="space-y-4" aria-label="Reminder automations">
    <div className="flex flex-wrap items-center justify-between gap-3 max-md:flex-col max-md:items-stretch"><div><h2 className="text-lg font-medium tracking-tight">Automations</h2><p className="mt-1 text-xs text-muted-foreground">{rows.length ? `${rows.filter((row) => row.isActive).length} active · ${rows.filter((row) => !row.isActive).length} paused` : "Recurring reminders for your pending invoices."}</p></div><div className="flex items-center gap-2 max-md:w-full"><BillingButton icon aria-label="Refresh automations" onClick={() => void resource.refresh()} disabled={resource.loading || Boolean(busy)}><RefreshCw className={cn("size-4", resource.loading && "animate-spin motion-reduce:animate-none")} /></BillingButton>{canAutomate ? <BillingButton primary className="max-md:flex-1" disabled={templatesLoading || !templates.length} onClick={() => setEditor({ rule: null })}><Plus className="size-4" />New automation</BillingButton> : null}</div></div>
    <div className="overflow-hidden rounded-3xl bg-card" aria-busy={resource.loading}>
      {resource.error ? <BillingState error title="Could not load automations" detail={resource.error} onRetry={() => void resource.refresh()} /> : resource.loading && !resource.data ? <BillingState loading title="Loading automations" /> : !rows.length ? <BillingState title="No automations yet" detail="Create a recurring reminder for selected invoices or an audience that updates at each run." action={canAutomate ? <BillingButton primary disabled={templatesLoading || !templates.length} onClick={() => setEditor({ rule: null })}><Plus className="size-4" />Create automation</BillingButton> : undefined} /> : <ul className={cn("divide-y divide-[var(--color-border-subtle)]", resource.loading && "pointer-events-none opacity-50")}>{rows.map((row) => <li key={row.id} className="p-4 md:p-5"><div className="flex items-start gap-3"><span className={cn("mt-1 flex size-10 shrink-0 items-center justify-center rounded-2xl", row.isActive ? "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" : "bg-muted text-muted-foreground")}><Zap className="size-4" /></span><div className="min-w-0 flex-1"><p className="text-sm font-medium break-words">{row.name}</p><p className="mt-1 text-xs text-muted-foreground">{templates.find((item) => item.id === row.templateId)?.name ?? "Notice unavailable"}</p><div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs"><p className="inline-flex items-center gap-1.5"><CalendarClock className="size-3.5" />{scheduleLabel(row)} · {row.timeOfDay.slice(0, 5)}</p><p className="text-muted-foreground">{row.timezone}</p><p className="text-muted-foreground">{row.audience === "selected" ? `${row.receivableIds.length} fixed invoices` : "Dynamic audience"}</p></div><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{row.audience === "filters" ? filterChips(row.filters).map((chip) => chip.label).join(" · ") || "All eligible pending invoices" : "Paid or opted-out invoices are skipped."}</p><div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-muted-foreground"><p>Next scheduled: {row.isActive ? showWhen(row.nextRunAt, row.timezone) : "Paused"}</p><p>Last run: {showWhen(row.lastRunAt, row.timezone)}</p></div></div><div className="flex shrink-0 items-center gap-1">{canAutomate ? <button type="button" role="switch" aria-checked={row.isActive} aria-label={`${row.isActive ? "Pause" : "Activate"} ${row.name}`} disabled={Boolean(busy) || resource.loading} onClick={() => void toggle(row)} className="flex min-h-11 w-11 cursor-pointer items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"><span className={cn("flex h-6 w-10 items-center rounded-full p-0.5 transition-colors", row.isActive ? "bg-primary" : "bg-muted-foreground/30")}><span className={cn("size-5 rounded-full bg-card shadow-sm transition-transform motion-reduce:transition-none", row.isActive && "translate-x-4")} /></span></button> : <span className="text-xs text-muted-foreground">{row.isActive ? "Active" : "Paused"}</span>}<BillingRowMenu label={`Actions for ${row.name}`} disabled={Boolean(busy) || resource.loading} actions={canAutomate ? [{ label: "Edit automation", onClick: () => setEditor({ rule: row }) }, { label: "Run now", onClick: () => setConfirmation({ kind: "run", row }) }, { label: "Delete automation", destructive: true, onClick: () => setConfirmation({ kind: "delete", row }) }] : []} /></div></div></li>)}</ul>}
    </div>
    <p className="px-1 text-xs leading-relaxed text-muted-foreground">Automatic runs are off. Use Run now. Each run processes up to 40 new invoices; run again to continue a larger audience.</p>
    {editor && canAutomate ? <AutomationEditor key={editor.rule?.id ?? "new"} rule={editor.rule} selectedIds={selectedIds} filters={filters} templates={templates} parties={parties ?? names?.parties} employees={employees ?? names?.employees} onClose={() => setEditor(null)} onSaved={() => { toast.success(editor.rule ? "Automation updated." : "Automation created."); setEditor(null); void resource.refresh(); }} /> : null}
    {confirmation ? <BillingDrawer open narrow busy={Boolean(busy)} onClose={() => setConfirmation(null)} title={confirmation.kind === "delete" ? "Delete automation?" : "Run automation now?"} description={confirmation.row.name} footer={<div className="flex justify-end gap-2"><BillingButton disabled={Boolean(busy)} onClick={() => setConfirmation(null)}>Cancel</BillingButton><BillingButton primary={confirmation.kind === "run"} destructive={confirmation.kind === "delete"} disabled={Boolean(busy)} onClick={() => void confirm()}>{busy ? "Working…" : confirmation.kind === "delete" ? "Delete automation" : "Run now"}</BillingButton></div>}><p className="text-sm leading-relaxed text-muted-foreground">{confirmation.kind === "delete" ? "This removes the recurring rule. Its message history is retained." : "This sends the next batch to eligible invoices in the saved audience. Existing reminders in this cycle are not sent again."}</p></BillingDrawer> : null}
  </section>;
}
