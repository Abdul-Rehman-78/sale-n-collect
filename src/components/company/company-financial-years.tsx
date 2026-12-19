"use client";

import { useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { CalendarDays, Check, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { saveCompanyFinancialYear, setCurrentCompanyFinancialYear } from "@/actions/company-workspace";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DatePickerField } from "@/components/date-picker-field";
import { formatPrintDate } from "@/lib/format";
import { suggestFinancialYear, validateFinancialYear, type FinancialYearInput, type FinancialYearFieldErrors } from "@/lib/financial-years";
import type { FinancialYear } from "@/types/database";

export function CompanyFinancialYears({ years, canEdit }: { years: FinancialYear[]; canEdit: boolean }) {
  const router = useRouter();
  const [editor, setEditor] = useState<FinancialYearInput | null>(null);
  const [original, setOriginal] = useState<FinancialYearInput | null>(null);
  const [errors, setErrors] = useState<FinancialYearFieldErrors>({});
  const [failure, setFailure] = useState("");
  const [currentTarget, setCurrentTarget] = useState<FinancialYear | null>(null);
  const [discardEditor, setDiscardEditor] = useState(false);
  const [pending, start] = useTransition();
  const [today] = useState(() => Date.now());
  const formRef = useRef<HTMLFormElement>(null);
  const current = years.filter((year) => year.isCurrent);
  const currentYear = current.length === 1 ? current[0] : null;
  const otherYears = years.filter((year) => year.id !== currentYear?.id);

  function openEditor(year?: FinancialYear) {
    const next = year ? { id: year.id, name: year.name, startDate: year.startDate, endDate: year.endDate, makeCurrent: false } : { ...suggestFinancialYear(years), makeCurrent: current.length === 0 };
    setEditor(next); setOriginal(next); setErrors({}); setFailure("");
  }
  function closeEditor() {
    if (pending) return;
    if (JSON.stringify(editor) !== JSON.stringify(original)) { setDiscardEditor(true); return; }
    setEditor(null);
  }
  function update(key: keyof FinancialYearInput, value: string | boolean) {
    setEditor((valueNow) => valueNow ? { ...valueNow, [key]: value } : null); setErrors({}); setFailure("");
  }
  const dates = (year: FinancialYear) => `${formatPrintDate(year.startDate)} – ${formatPrintDate(year.endDate)}`;

  const progress = (year: FinancialYear) => {
    const start = new Date(year.startDate).getTime(), end = new Date(year.endDate).getTime(), now = today;
    const total = Math.max(1, Math.round((end - start) / 86_400_000) + 1);
    const day = Math.min(total, Math.max(0, Math.floor((now - start) / 86_400_000) + 1));
    return { day, total, pct: Math.round((day / total) * 100) };
  };
  const live = currentYear ? progress(currentYear) : null;

  return <section id="financial-years" className="min-w-0 scroll-mt-6 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
    <div className="mb-5 flex flex-wrap items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60"><CalendarDays className="size-5" strokeWidth={1.6} /></span><div className="min-w-0 flex-1"><h2 className="text-base font-semibold leading-tight">Financial years</h2><p className="mt-0.5 text-xs text-muted-foreground">New documents use the current year</p></div>{canEdit && <Button className="min-h-11 shrink-0 gap-2 rounded-full px-4 md:min-h-10" onClick={() => openEditor()}><Plus className="size-4" />Add year</Button>}</div>
    {currentYear ? <div className="mb-4 min-w-0 rounded-[22px] bg-[var(--color-violet-soft)] p-4 text-[var(--color-ink)] sm:p-5"><div className="flex flex-wrap items-start gap-3"><div className="min-w-0 flex-1"><span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-white px-2.5 text-xs font-semibold"><Check className="size-3" />Current</span><h3 className="mt-3 break-words text-2xl font-semibold tracking-tight sm:text-3xl">{currentYear.name}</h3><p className="mt-1 text-sm font-medium tabular-nums">{dates(currentYear)}</p></div>{canEdit && <Button variant="outline" className="min-h-11 shrink-0 gap-2 rounded-full border-0 bg-white px-4 md:min-h-10" onClick={() => openEditor(currentYear)}><Pencil className="size-4" />Edit</Button>}</div>{live && live.day > 0 && live.day < live.total ? <div className="mt-5"><div className="h-2 overflow-hidden rounded-full bg-white/70" role="progressbar" aria-valuenow={live.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Financial year progress"><div className="h-full rounded-full bg-[var(--color-forest)]" style={{ width: `${live.pct}%` }} /></div><div className="mt-2 flex justify-between text-xs font-medium"><span>Day {live.day} of {live.total}</span><span>{live.pct}% through</span></div></div> : null}</div> : <div role="status" className="mb-5 rounded-2xl bg-muted p-4 text-sm">{current.length > 1 ? "More than one year is marked current. Select the year to use for new documents." : "No current financial year. Add a year or select one below."}</div>}
    {otherYears.length > 0 && <div><h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">{currentYear ? "Other financial years" : "Financial years"}</h3><div className="divide-y divide-[var(--color-border-subtle)]">{otherYears.map((year) => <div key={year.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words text-sm font-medium">{year.name}</p><p className="mt-1 text-xs tabular-nums text-muted-foreground">{dates(year)}</p></div>{canEdit && <div className="flex gap-2"><Button variant="outline" className="min-h-10 px-4" disabled={pending} onClick={() => setCurrentTarget(year)}>Set current</Button><Button variant="ghost" className="min-h-10 gap-1.5 px-3" disabled={pending} onClick={() => openEditor(year)}><Pencil className="size-3.5" />Edit</Button></div>}</div>)}</div></div>}
    {years.length === 0 && <p className="py-5 text-sm text-muted-foreground">No financial years added yet. Start with your company’s accounting period.</p>}
    <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) closeEditor(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl p-5 sm:max-w-lg sm:p-7" showCloseButton={!pending}>
        <DialogHeader><DialogTitle>{editor?.id ? "Edit financial year" : "Add financial year"}</DialogTitle><DialogDescription>Set the name and dates for this accounting period.</DialogDescription></DialogHeader>
        {editor && <form ref={formRef} noValidate className="space-y-5" onSubmit={(event) => {
          event.preventDefault(); const validation = validateFinancialYear(editor);
          if (!validation.ok) { setErrors(validation.fieldErrors); const key = Object.keys(validation.fieldErrors)[0]; requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`#fy-${key}`)?.focus()); return; }
          start(async () => {
            try {
              const result = await saveCompanyFinancialYear(editor);
              if (!result.ok) { setFailure(result.message); setErrors(result.fieldErrors || {}); return; }
              setEditor(null); toast.success("Financial year saved"); router.refresh({ feedback: "silent" });
            } catch { setFailure("Financial year could not be saved. Try again."); }
          });
        }}>
          <Field data-invalid={Boolean(errors.name)}><FieldLabel htmlFor="fy-name">Name</FieldLabel><Input id="fy-name" value={editor.name} onChange={(e) => update("name", e.target.value)} disabled={pending} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "fy-name-error" : undefined} className="h-11 rounded-xl bg-[var(--color-field)] px-3" />{errors.name && <FieldError id="fy-name-error">{errors.name}</FieldError>}</Field>
          <div className="grid gap-5 sm:grid-cols-2">{(["startDate", "endDate"] as const).map((key) => <Field key={key} data-invalid={Boolean(errors[key])}><FieldLabel htmlFor={`fy-${key}`}>{key === "startDate" ? "Start date" : "End date"}</FieldLabel><DatePickerField id={`fy-${key}`} value={editor[key]} onChange={(value) => update(key, value)} disabled={pending} futureYears={10} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `fy-${key}-error` : undefined} className="h-11 rounded-xl bg-[var(--color-field)] px-3" />{errors[key] && <FieldError id={`fy-${key}-error`}>{errors[key]}</FieldError>}</Field>)}</div>
          {!years.find((year) => year.id === editor.id)?.isCurrent && <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={editor.makeCurrent || false} disabled={pending} onChange={(e) => update("makeCurrent", e.target.checked)} />Use as the current financial year</label>}
          {failure && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{failure}</p>}
          <DialogFooter className="gap-2"><Button type="button" variant="outline" className="min-h-11 px-5" disabled={pending} onClick={closeEditor}>Cancel</Button><Button type="submit" className="min-h-11 px-5" disabled={pending}>{pending ? "Saving…" : "Save financial year"}</Button></DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={discardEditor} onOpenChange={setDiscardEditor} title="Discard financial-year changes?" description="This accounting period has not been saved." cancelLabel="Keep editing" confirmLabel="Discard changes" confirmVariant="destructive" onConfirm={() => { setDiscardEditor(false); setEditor(null); }} />
    <ConfirmDialog open={Boolean(currentTarget)} onOpenChange={(open) => { if (!open && !pending) { setCurrentTarget(null); setFailure(""); } }} title={`Use ${currentTarget?.name || "this year"} as current?`} description="New documents will use this financial year. Existing document assignments are retained." confirmLabel={pending ? "Updating…" : "Set current year"} pending={pending} onConfirm={async () => {
      if (!currentTarget) return;
      // The dialog closes after this promise settles; failures also remain visible below.
      await new Promise<void>((resolve) => start(async () => {
        try {
          const result = await setCurrentCompanyFinancialYear(currentTarget.id);
          if (!result.ok) { setFailure(result.message); toast.error(result.message); return; }
          setFailure(""); toast.success("Current financial year updated"); router.refresh({ feedback: "silent" });
        } catch { setFailure("Current financial year could not be updated. Try again."); }
        finally { setCurrentTarget(null); resolve(); }
      }));
    }} />
    {failure && !editor && <p role="alert" className="mt-4 text-sm text-destructive">{failure}</p>}
  </section>;
}
