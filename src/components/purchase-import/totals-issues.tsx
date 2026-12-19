"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { importMoney } from "./format";
import { reviewTotals, type ReviewIssue } from "@/lib/purchase-import/review-model";
import type { ExtractedPurchaseDocument, PurchaseImportReviewedData } from "@/types/database";
import { ImportNumberInput } from "./number-input";

export function ImportReviewIssues({ issues, pagesSkipped, readOnly }: { issues: ReviewIssue[]; pagesSkipped: number; readOnly: boolean }) {
  const blocking = issues.filter((issue) => issue.blocking).length;
  function jump(target: string) {
    const element = document.getElementById(target);
    element?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
    const control = element?.matches("input,button,textarea") ? element : element?.querySelector("input,button,textarea");
    (control as HTMLElement | null)?.focus({ preventScroll: true });
  }
  if (!issues.length && !pagesSkipped) return readOnly ? null : <div className="flex items-center gap-2 rounded-2xl bg-[var(--color-success-tint)] px-4 py-3 text-sm text-[var(--color-success-ink)]"><CheckCircle2 className="size-4 shrink-0" />Ready to create a draft</div>;
  return <section className="rounded-2xl border border-[var(--color-warning-ink)]/20 bg-[var(--color-warning-tint)] px-4 py-3" aria-label="Review issues">
    <p className="flex items-center gap-2 text-sm font-medium text-[var(--color-warning-ink)]"><AlertCircle className="size-4 shrink-0" />{blocking && !readOnly ? `${blocking} ${blocking === 1 ? "item" : "items"} to complete before creating a draft` : "Check against your PDF"}</p>
    <ul className="mt-1 space-y-0.5">{issues.map((issue) => <li key={issue.id}><button type="button" onClick={() => jump(issue.target)} className="min-h-8 w-full py-1 text-left text-xs text-[var(--color-warning-ink)] underline decoration-current/30 underline-offset-2 hover:decoration-current">{issue.message}{!issue.blocking ? " · Check" : ""}</button></li>)}</ul>
    {pagesSkipped ? <p className="mt-2 text-xs text-[var(--color-warning-ink)]">{pagesSkipped} PDF {pagesSkipped === 1 ? "page wasn’t" : "pages weren’t"} read. Check the source for missing line items and totals.</p> : null}
  </section>;
}

export function ImportTotals({ data, source, documentType, disabled, onDiscountChange }: { data: PurchaseImportReviewedData; source: ExtractedPurchaseDocument | null; documentType: string; disabled: boolean; onDiscountChange: (discount: number) => void }) {
  const totals = reviewTotals(data, documentType);
  const rows = [["Subtotal", totals.subtotal, source?.subtotal], ["Sales tax", totals.taxAmount, source?.taxAmount], ["Discount", totals.discount, source?.discount], ["Grand total", totals.grandTotal, source?.grandTotal]] as const;
  return <section id="import-totals" className="scroll-mt-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5" aria-labelledby="totals-heading">
    <h2 id="totals-heading" className="mb-4 text-base font-medium">Totals</h2>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><label htmlFor="import-discount" className="text-sm text-muted-foreground">Document discount</label><ImportNumberInput id="import-discount" label="Document discount" value={data.discount} onChange={onDiscountChange} disabled={disabled} className="w-36" /></div>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-[var(--color-border-subtle)] pb-2 text-xs text-muted-foreground"><span /><span className="text-right">ERP draft</span><span className="text-right">Source PDF</span></div>
    {rows.map(([label, value, original], index) => <div key={label} className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 py-2.5 text-sm ${index === 3 ? "mt-1 border-t border-[var(--color-border-subtle)] font-semibold" : ""}`}><span className={index === 3 ? "" : "text-muted-foreground"}>{label}</span><span className="break-words text-right tabular-nums">{importMoney(value)}</span><span className="break-words text-right text-muted-foreground tabular-nums">{original == null ? "—" : importMoney(original)}</span></div>)}
    {source?.grandTotal != null && Math.abs(totals.grandTotal - source.grandTotal) > 1 ? <p className="mt-2 text-xs text-[var(--color-warning-ink)]">Difference: {importMoney(Math.abs(totals.grandTotal - source.grandTotal))}. Review the amounts against your PDF.</p> : null}
  </section>;
}
