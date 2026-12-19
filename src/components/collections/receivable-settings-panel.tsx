"use client";

import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveReceivableSettings } from "@/actions/collection-receivable-settings";
import { Button } from "@/components/ui/button";
import {
  MAX_PARTY_TYPES,
  MAX_PARTY_TYPE_LENGTH,
  MAX_SAVED_SERVICES,
  MAX_SERVICE_LENGTH,
  normalizePartyType,
  partyTypeLabel,
  sanitizeReceivableSettings,
  type ReceivableSettings,
} from "@/lib/collections/receivable-settings";
import { cn } from "@/lib/utils";

const card = "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5";
const MIN_ROWS = 5;

/** Spreadsheet-style list: one entry per row, keyboard driven, paste many lines at once. */
function Sheet({ title, placeholder, rows, onChange, canManage, maxLength, extraHeader, renderExtra }: {
  title: string;
  placeholder: string;
  rows: string[];
  onChange: (rows: string[]) => void;
  canManage: boolean;
  maxLength: number;
  extraHeader?: string;
  renderExtra?: (row: string, index: number) => ReactNode;
}) {
  const cells = useRef<(HTMLInputElement | null)[]>([]);
  const focusAfter = useRef<number | null>(null);
  useEffect(() => {
    if (focusAfter.current === null) return;
    cells.current[focusAfter.current]?.focus();
    focusAfter.current = null;
  });

  function setRow(index: number, value: string) {
    onChange(rows.map((row, i) => (i === index ? value : row)));
  }
  function insertAfter(index: number) {
    const next = [...rows];
    next.splice(index + 1, 0, "");
    focusAfter.current = index + 1;
    onChange(next);
  }
  function removeRow(index: number) {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length ? next : [""]);
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (index === rows.length - 1) insertAfter(index);
      else cells.current[index + 1]?.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      cells.current[Math.min(index + 1, rows.length - 1)]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      cells.current[Math.max(index - 1, 0)]?.focus();
    } else if (event.key === "Backspace" && rows[index] === "" && rows.length > 1) {
      event.preventDefault();
      focusAfter.current = Math.max(index - 1, 0);
      removeRow(index);
    }
  }
  function onPaste(event: ClipboardEvent<HTMLInputElement>, index: number) {
    const text = event.clipboardData.getData("text");
    if (!/[\r\n\t]/.test(text)) return; // a normal single-line paste stays in the cell
    event.preventDefault();
    const lines = text.split(/\r?\n/).map((line) => line.split("\t")[0]!.trim()).filter(Boolean);
    if (!lines.length) return;
    const next = [...rows];
    next.splice(index, rows[index]?.trim() ? 0 : 1, ...lines);
    onChange(next);
  }

  return <div className="mt-4 overflow-hidden rounded-xl border border-border">
    <div className="scrollbar-hide max-h-[28rem] overflow-y-auto">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-[var(--color-field)] text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-12 border-b border-r border-border px-2 py-2 text-center font-medium">#</th>
            <th scope="col" className="border-b border-border px-3 py-2 text-left font-medium">{title}</th>
            {extraHeader ? <th scope="col" className="w-24 border-b border-l border-border px-2 py-2 text-center font-medium sm:w-32">{extraHeader}</th> : null}
            {canManage ? <th scope="col" className="w-12 border-b border-l border-border"><span className="sr-only">Remove</span></th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => <tr key={index} className="focus-within:bg-[var(--color-violet-soft)]/30">
            <td className="border-b border-r border-border bg-[var(--color-field)]/60 px-2 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</td>
            <td className="border-b border-border p-0">
              <input
                ref={(node) => { cells.current[index] = node; }}
                value={row}
                readOnly={!canManage}
                maxLength={maxLength}
                onChange={(event) => setRow(index, event.target.value)}
                onKeyDown={(event) => onKeyDown(event, index)}
                onPaste={(event) => onPaste(event, index)}
                aria-label={`${title} ${index + 1}`}
                placeholder={index === 0 ? placeholder : ""}
                className="block h-11 w-full bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            </td>
            {renderExtra ? <td className="border-b border-l border-border p-0 text-center">{renderExtra(row, index)}</td> : null}
            {canManage ? <td className="border-b border-l border-border p-0 text-center">
              <button type="button" aria-label={`Remove row ${index + 1}`} onClick={() => removeRow(index)}
                className="inline-flex size-11 cursor-pointer items-center justify-center text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"><Trash2 className="size-4" aria-hidden /></button>
            </td> : null}
          </tr>)}
        </tbody>
      </table>
    </div>
    {canManage ? <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-[var(--color-field)]/40 px-3 py-2">
      <Button type="button" variant="ghost" className="min-h-11 rounded-xl" onClick={() => insertAfter(rows.length - 1)}><Plus className="size-4" aria-hidden />Add row</Button>
      <p className="text-xs text-muted-foreground">Enter adds a row · arrow keys move · paste a list to fill many rows</p>
    </div> : null}
  </div>;
}

const toRows = (items: string[], min = MIN_ROWS) => [...items, ...Array.from({ length: Math.max(0, min - items.length) }, () => "")];

export function ReceivableSettingsPanel({ saved, canManage, onSaved }: {
  saved: ReceivableSettings;
  canManage: boolean;
  onSaved: (settings: ReceivableSettings) => void;
}) {
  const [baseline, setBaseline] = useState<ReceivableSettings>(saved);
  const [typeRows, setTypeRows] = useState<string[]>(() => toRows(saved.partyTypes.map(partyTypeLabel), 4));
  const [serviceRows, setServiceRows] = useState<string[]>(() => toRows(saved.services));
  const [defaultType, setDefaultType] = useState(saved.defaultPartyType);
  const [saving, setSaving] = useState(false);
  const current = useMemo(
    () => sanitizeReceivableSettings({ partyTypes: typeRows, defaultPartyType: defaultType, services: serviceRows }),
    [typeRows, defaultType, serviceRows],
  );
  const dirty = JSON.stringify(current) !== JSON.stringify(baseline);
  const typeCount = current.partyTypes.length;
  const serviceCount = serviceRows.filter((row) => row.trim()).length;
  const typesOver = typeRows.filter((row) => row.trim()).length > MAX_PARTY_TYPES;
  const servicesOver = serviceCount > MAX_SAVED_SERVICES;

  async function save() {
    if (typesOver || servicesOver) { toast.error("Reduce the lists to the allowed size."); return; }
    setSaving(true);
    try {
      const result = await saveReceivableSettings(current);
      if (!result.ok || !result.settings) { toast.error(result.message); return; }
      setBaseline(result.settings);
      setTypeRows(toRows(result.settings.partyTypes.map(partyTypeLabel), 4));
      setServiceRows(toRows(result.settings.services));
      setDefaultType(result.settings.defaultPartyType);
      onSaved(result.settings);
      toast.success(result.message);
    } catch {
      toast.error("Could not save settings. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="space-y-4">
    <div className="flex items-start justify-between gap-3 max-md:flex-col">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">New invoices settings</h2>
      </div>
      {canManage ? <Button type="button" className="max-md:min-h-11 max-md:w-full" onClick={save} disabled={saving || !dirty}>{saving ? "Saving…" : "Save settings"}</Button> : null}
    </div>

    <section className={card} aria-labelledby="settings-party-types">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="settings-party-types" className="text-sm font-semibold">Party types</h3>
        <span className={cn("text-xs tabular-nums", typesOver ? "text-destructive" : "text-muted-foreground")}>{typeCount} of {MAX_PARTY_TYPES}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Types shown in Add receivable. Company, Employee and Individual keep their built-in behaviour; any other name you add is a custom type. Keep at least one.</p>
      <Sheet
        title="Party type"
        placeholder="e.g. Company"
        rows={typeRows}
        onChange={setTypeRows}
        canManage={canManage}
        maxLength={MAX_PARTY_TYPE_LENGTH}
        extraHeader="Default"
        renderExtra={(row) => {
          const value = normalizePartyType(row);
          return value ? <label className="flex size-11 w-full cursor-pointer items-center justify-center">
            <input type="radio" name="default-party-type" aria-label={`Make ${partyTypeLabel(value)} the default`} checked={current.defaultPartyType === value} disabled={!canManage}
              onChange={() => setDefaultType(value)} className="size-4 accent-[var(--color-forest)]" />
          </label> : null;
        }}
      />
    </section>

    <section className={card} aria-labelledby="settings-services">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="settings-services" className="text-sm font-semibold">Services</h3>
        <span className={cn("text-xs tabular-nums", servicesOver ? "text-destructive" : "text-muted-foreground")}>{serviceCount} of {MAX_SAVED_SERVICES}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Suggested as you type under “Service provided”, newest first. Every service used on a receivable is added here automatically; you can still type anything.</p>
      <Sheet title="Service" placeholder="e.g. Filing of Income Tax Return" rows={serviceRows} onChange={setServiceRows} canManage={canManage} maxLength={MAX_SERVICE_LENGTH} />
    </section>
  </div>;
}
