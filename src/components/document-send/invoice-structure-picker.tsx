"use client";

import { useEffect, useState } from "react";
import { FilePlus2 } from "lucide-react";
import { type TemplateOption } from "@/actions/collections-invoices";
import { templatesWarm } from "@/components/collections/board-dialog-prefetch";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { ERP_FORM_FIELD, ErpFormField } from "@/components/ui/erp-form-dialog";
import { cn } from "@/lib/utils";

/** Value meaning "each bill type's own default structure" (the server resolves it). */
export const DEFAULT_STRUCTURE = "";

/** Active invoice structures (templates), shared by every send dialog. Falls back to Standard when the user may not browse templates. */
export function useInvoiceStructures(enabled: boolean) {
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const warmed = templatesWarm.peek()?.filter((t) => t.isActive);
    if (warmed) {
      setTemplates(warmed);
      return;
    }
    setLoading(true);
    templatesWarm
      .get()
      .then((rows) => { if (!cancelled) setTemplates(rows.filter((t) => t.isActive)); })
      // Generation/sending access does not imply permission to browse the Templates page: leave the default only.
      .catch(() => { if (!cancelled) setTemplates([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [enabled]);
  return { templates, loading };
}

/**
 * "Invoice" section of the send dialog: which layout the PDF uses, plus a plain note when sending will create the
 * invoice first, so nobody has to hunt for a separate Generate step.
 */
export function InvoiceStructureSection({
  templates,
  loading,
  value,
  onChange,
  willGenerate,
  disabled,
  className,
}: {
  templates: TemplateOption[];
  loading: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Number of bills that have no invoice yet. */
  willGenerate: number;
  disabled?: boolean;
  className?: string;
}) {
  if (willGenerate <= 0 && !templates.length) return null;
  return (
    <div className={cn("space-y-3", className)}>
      {willGenerate > 0 ? (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl bg-[var(--color-field)] px-4 py-3 text-[13.5px] leading-snug">
          <FilePlus2 className="mt-0.5 size-[18px] shrink-0 text-[var(--color-forest)]" strokeWidth={1.8} aria-hidden="true" />
          <p>
            {willGenerate === 1 ? "1 invoice will be generated" : `${willGenerate.toLocaleString("en-PK")} invoices will be generated`} when you send.
          </p>
        </div>
      ) : null}
      {willGenerate > 0 && (templates.length || loading) ? (
        <ErpFormField label="Invoice layout" optional>
          <ErpDropdown
            aria-label="Invoice layout"
            value={value}
            onChange={onChange}
            options={[{ value: DEFAULT_STRUCTURE, label: "Default for this bill" }, ...templates.map((t) => ({ value: t.id, label: t.name }))]}
            loading={loading}
            disabled={disabled}
            className={cn(ERP_FORM_FIELD, "min-h-12")}
            matchTriggerWidth
          />
        </ErpFormField>
      ) : null}
    </div>
  );
}
