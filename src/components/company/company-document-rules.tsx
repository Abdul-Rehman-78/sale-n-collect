import { FileText, Lock } from "lucide-react";

const RULES: Array<{ label: string; value: string; hint: string }> = [
  { label: "Currency", value: "PKR", hint: "Pakistani rupee" },
  { label: "Numbering", value: "SI · PO · GRN", hint: "Prefix per document" },
  { label: "Retention", value: "Kept", hint: "Never permanently deleted" },
  { label: "FBR", value: "Required", hint: "On final sale invoices" },
  { label: "Year starts", value: "July", hint: "Ends in June" },
];

export function CompanyDocumentRules() {
  return <section id="document-rules" className="min-w-0 scroll-mt-6 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60"><FileText className="size-5" strokeWidth={1.6} /></span>
      <h2 className="min-w-0 flex-1 text-base font-semibold">Document rules</h2>
      <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium text-muted-foreground"><Lock className="size-3" />Standard</span>
    </div>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {RULES.map((rule) => <div key={rule.label} className="flex min-w-0 flex-col gap-1.5 rounded-[18px] bg-[var(--color-field)] p-3.5 sm:p-4">
        <dt className="text-xs font-medium text-muted-foreground">{rule.label}</dt>
        <dd className="text-lg font-semibold leading-tight tracking-tight sm:text-xl">{rule.value}</dd>
        <dd className="text-xs text-muted-foreground">{rule.hint}</dd>
      </div>)}
    </dl>
  </section>;
}
