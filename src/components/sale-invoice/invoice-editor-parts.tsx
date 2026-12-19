"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import "./invoice-editor-redesign.css";

/** Card heading with a numbered badge that turns into a tick once the section is complete. */
export function StepHeading({ step, done, title, hint, id }: { step: number; done: boolean; title: ReactNode; hint?: ReactNode; id?: string }) {
  return (
    <div className="invoice-step-heading">
      <span className={cn("invoice-step-badge", done && "invoice-step-badge--done")} aria-hidden>
        {done ? <Check className="size-3.5" strokeWidth={3} /> : step}
      </span>
      <h2 id={id} className="text-base font-medium">{title}</h2>
      {hint ? <span className="invoice-step-hint">{hint}</span> : null}
    </div>
  );
}

export type ReadinessItem = { label: string; done: boolean };

/** Checklist under the totals: shows what still blocks Review. */
export function InvoiceReadiness({ items }: { items: ReadinessItem[] }) {
  const { t } = useI18n();
  const done = items.filter((item) => item.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  return (
    <section className="invoice-readiness" aria-label={t("invoice.readiness.title")}>
      <div className="invoice-readiness__head">
        <h2 className="text-sm font-medium">{t("invoice.readiness.title")}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{t("invoice.readiness.count", { done: String(done), total: String(items.length) })}</span>
      </div>
      <div className="invoice-readiness__bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
      <ul className="invoice-readiness__list">
        {items.map((item) => (
          <li key={item.label} className={cn(item.done && "is-done")}>
            <span className="invoice-readiness__dot" aria-hidden>{item.done ? <Check className="size-3" strokeWidth={3} /> : null}</span>
            <span>{item.label}</span>
            <span className="sr-only">{item.done ? "✓" : "–"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Phone only: grand total and the primary actions pinned flush to the bottom of the viewport. */
export function InvoiceMobileBar({ label, total, children }: { label: string; total: string; children: ReactNode }) {
  const { dir } = useI18n();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted) return null;
  return createPortal(
    <div className="invoice-mobile-bar" dir={dir} data-invoice-snapshot-ignore>
      <div className="invoice-mobile-bar__total">
        <span>{label}</span>
        <strong className="invoice-amount-ltr tabular-nums">{total}</strong>
      </div>
      <div className="invoice-mobile-bar__actions">{children}</div>
    </div>,
    document.body,
  );
}
