"use client";

import { LOG_TEMPLATE_HANDOFF, LOG_TEMPLATE_THANKS } from "@/lib/collections/whatsapp-billing/filters";
import { cn } from "@/lib/utils";
import { BillingButton, BillingDrawer, BillingField, CONTROL } from "./billing-ui";

export type HistoryTemplateOption = { key: string; name: string };

const SOURCE_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "All sources" },
  { value: "automation", label: "Automation" },
  { value: "manual", label: "Manual" },
  { value: "test", label: "Test" },
  { value: "document", label: "Documents" },
];

/** Template and source filters. Native selects keep the picker familiar on phones. */
export function HistoryFilterDrawer({
  open,
  onClose,
  templates,
  templateId,
  source,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  templates: HistoryTemplateOption[];
  templateId: string;
  source: string;
  onChange: (patch: { templateId?: string; source?: string }) => void;
}) {
  const options: HistoryTemplateOption[] = [
    ...templates,
    { key: LOG_TEMPLATE_THANKS, name: "Payment thank you" },
    { key: LOG_TEMPLATE_HANDOFF, name: "AI handoff" },
  ];
  // Keep a template selected from the URL visible even if it is not in the current list.
  if (templateId && !options.some((option) => option.key === templateId)) {
    options.push({ key: templateId, name: "Selected template" });
  }
  const active = Number(Boolean(templateId)) + Number(Boolean(source));
  return (
    <BillingDrawer
      open={open}
      onClose={onClose}
      title="Filter messages"
      description="Narrow the list and the summary by template or source."
      narrow
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <BillingButton disabled={!active} onClick={() => onChange({ templateId: "", source: "" })}>Clear filters</BillingButton>
          <BillingButton primary onClick={onClose}>Done</BillingButton>
        </div>
      }
    >
      <div className="space-y-5">
        <BillingField label="Template" htmlFor="history-filter-template">
          <select
            id="history-filter-template"
            value={templateId}
            onChange={(event) => onChange({ templateId: event.target.value })}
            className={cn(CONTROL, "w-full")}
          >
            <option value="">All templates</option>
            {options.map((option) => (
              <option key={option.key} value={option.key}>{option.name}</option>
            ))}
          </select>
        </BillingField>
        <BillingField label="Source" htmlFor="history-filter-source" hint="Automation runs, messages you sent by hand, test sends, and documents sent from sales and purchases.">
          <select
            id="history-filter-source"
            value={source}
            onChange={(event) => onChange({ source: event.target.value })}
            className={cn(CONTROL, "w-full")}
          >
            {SOURCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </BillingField>
      </div>
    </BillingDrawer>
  );
}
