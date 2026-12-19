"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { Spinner } from "@/components/ui/spinner";
import { lookupHsCodesForItemNames } from "@/actions/fbr-hs-lookup";
import { bulkPatchCatalogItems } from "@/actions/items-workspace";
import { ITEM_ACTION, SavingLabel } from "./workspace-panel";

type Target = { id: string; name: string; sku: string };
const HS_PATTERN = /^[0-9]{4}(\.[0-9]{1,4})?$/;
const MAX = 100;

/** Guided fix for items without an HS code: suggest from the FBR reference, review, apply in one save. */
export function FixHsDialog({ items, onClose, onDone }: { items: Target[]; onClose: () => void; onDone: () => void }) {
  const targets = useMemo(() => items.slice(0, MAX), [items]);
  const [loading, setLoading] = useState(true);
  const [codes, setCodes] = useState<Record<string, string>>({}); const [suggested, setSuggested] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState(""); const [pending, start] = useTransition();
  useEffect(() => {
    let cancelled = false;
    lookupHsCodesForItemNames(targets.map(item => item.name)).then(results => {
      if (cancelled) return;
      const found: Record<string, string> = {};
      results.forEach((result, index) => { if (result?.hsCode) found[targets[index].id] = result.hsCode; });
      setSuggested(found); setCodes(found); setTicked(new Set(Object.keys(found)));
    }).catch(() => { if (!cancelled) toast.error("Could not look up HS codes. Enter them manually."); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [targets]);
  const matched = Object.keys(suggested).length;
  const valid = targets.filter(item => ticked.has(item.id) && HS_PATTERN.test((codes[item.id] ?? "").trim()));
  function setCode(id: string, value: string) {
    setCodes(previous => ({ ...previous, [id]: value })); setError("");
    setTicked(previous => { const next = new Set(previous); if (HS_PATTERN.test(value.trim())) next.add(id); else next.delete(id); return next; });
  }
  function toggle(id: string, on: boolean) { setTicked(previous => { const next = new Set(previous); if (on) next.add(id); else next.delete(id); return next; }); }
  function apply() {
    if (!valid.length) { setError("Tick at least one item with a valid HS code."); return; }
    start(async () => {
      const result = await bulkPatchCatalogItems(valid.map(item => ({ id: item.id, hsCode: codes[item.id].trim() })));
      if (!result.ok) { setError(result.message); return; }
      toast.success(`${result.data.count} HS code${result.data.count === 1 ? "" : "s"} saved.`); onDone(); onClose();
    });
  }
  return <Dialog open onOpenChange={next => { if (!next && !pending) onClose(); }}>
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl max-md:!inset-0 max-md:!h-[100dvh] max-md:!max-h-none max-md:!w-full max-md:!max-w-none max-md:!translate-x-0 max-md:!translate-y-0 max-md:rounded-none">
      <div className="shrink-0 space-y-1.5 px-5 pb-4 pt-6 md:px-6">
        <DialogTitle className="text-xl font-semibold tracking-tight">Fix missing HS codes</DialogTitle>
        <DialogDescription>{items.length.toLocaleString()} {items.length === 1 ? "item needs" : "items need"} an HS code to be fiscalized. Suggestions come from the FBR HS reference. Review, then apply.{items.length > MAX ? ` Showing the first ${MAX}.` : ""}</DialogDescription>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E1E1F0] bg-card bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.14),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.10),transparent_60%)] px-4 py-2.5 text-sm dark:border-border/80">
          {loading ? <span className="flex items-center gap-2 text-muted-foreground"><Spinner className="size-4" />Matching codes…</span> : <span><strong>{matched}</strong> matched · <span className="text-[var(--color-warning-ink)]"><strong>{targets.length - matched}</strong> need manual entry</span></span>}
          <Button type="button" variant="ghost" className="min-h-9 gap-1.5 px-2 text-xs" disabled={loading} onClick={() => setTicked(new Set(Object.keys(suggested)))}><GeminiMark className="size-4" /><span className="bg-gradient-to-r from-[#2F5BE0] to-[#7B4FD6] bg-clip-text font-semibold text-transparent dark:from-[#8FB0FF] dark:to-[#B79CFF]">Tick all matched</span></Button>
        </div>
      </div>
      <ul className="scrollbar-hide min-h-0 flex-1 divide-y divide-[var(--color-border-subtle)] overflow-y-auto border-t border-[var(--color-border-subtle)]">
        {targets.map(item => <li key={item.id} className="flex items-center gap-3 px-5 py-3 md:px-6">
          <Checkbox aria-label={`Apply HS code to ${item.name}`} checked={ticked.has(item.id)} disabled={!HS_PATTERN.test((codes[item.id] ?? "").trim()) || pending} onCheckedChange={checked => toggle(item.id, Boolean(checked))} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{item.name}</p><p className="text-xs text-muted-foreground">{item.sku || "SKU auto-generated"}</p></div>
          <div className="w-36 shrink-0 md:w-44"><Input aria-label={`HS code for ${item.name}`} inputMode="decimal" placeholder={loading ? "Looking up…" : "No match. Enter code"} value={codes[item.id] ?? ""} disabled={pending} className={`h-10 rounded-xl tabular-nums ${suggested[item.id] ? "" : "border-[var(--color-warning-ink)]"}`} onChange={event => setCode(item.id, event.target.value)} /></div>
        </li>)}
      </ul>
      <div className="shrink-0 space-y-2 border-t border-[var(--color-border-subtle)] px-5 py-4 md:px-6">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{valid.length} of {targets.length} ticked. Nothing is saved until you apply.</span>
          <div className="flex gap-2"><Button type="button" variant="outline" className={ITEM_ACTION} disabled={pending} onClick={onClose}>Cancel</Button><Button type="button" className={`${ITEM_ACTION} gap-2`} disabled={pending || loading || !valid.length} onClick={apply}><SavingLabel pending={pending}>Apply {valid.length} {valid.length === 1 ? "code" : "codes"}</SavingLabel></Button></div></div>
      </div>
    </DialogContent>
  </Dialog>;
}
