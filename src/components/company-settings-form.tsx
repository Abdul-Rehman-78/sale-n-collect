"use client";

import { useCallback, useRef, useState, useTransition, type ReactNode } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { Building2, Camera, Check, MapPin, Pencil, Phone, Plus, Save, Smartphone, Mail, Hash, Upload, FileCheck2 } from "lucide-react";
import { toast } from "sonner";
import { saveCompanySettings } from "@/actions/company-settings";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CompanyLogoDialog } from "@/components/company/company-logo-dialog";
import { CompanyBankAccountsCard } from "@/components/company/company-bank-accounts-card";
import { useInvoiceNavigationGuard } from "@/components/sale-invoice/use-invoice-navigation-guard";
import { PK_PROVINCE_OPTIONS } from "@/lib/pk-provinces";
import { validateCompanySettings, type CompanyValues, type CompanyFieldErrors } from "@/lib/company-settings-validation";
import type { CompanyBankAccount } from "@/lib/company-bank-accounts";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { formatNtnOrCnicInputAsYouType, normalizeNtn } from "@/lib/format";
import { cn } from "@/lib/utils";

const controlClass = "h-11 rounded-xl bg-[var(--color-field)] px-3 text-sm";
type Section = "business" | "contact" | "bank";

function Card({ icon: Icon, title, subtitle, onEdit, editLabel, children }: { icon: typeof Building2; title: string; subtitle?: string; onEdit?: () => void; editLabel: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-6">
    <div className="mb-5 flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--color-violet-soft)]/60 text-[var(--color-ink)]"><Icon className="size-5" strokeWidth={1.6} /></span>
      <div className="min-w-0 flex-1"><h2 className="text-base font-semibold leading-tight">{title}</h2>{subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}</div>
      {onEdit && <button type="button" onClick={onEdit} aria-label={editLabel} className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] hover:bg-muted md:size-10"><Pencil className="size-4" /></button>}
    </div>
    {children}
  </section>;
}

/** Green summary block shared by Business details and Contact, matching the bank card. */
function SummaryCard({ children }: { children: ReactNode }) {
  return <div className="min-w-0 space-y-4 rounded-[20px] bg-[var(--color-forest)] p-4 text-white sm:p-5">{children}</div>;
}

/** One value inside a SummaryCard. Empty values show "Not added" and an optional Add button. */
function SummaryField({ label, value, icon: Icon, onAdd, addLabel = "Add", multiline, headline }: { label: string; value?: string; icon?: typeof Building2; onAdd?: () => void; addLabel?: string; multiline?: boolean; headline?: boolean }) {
  return <div className="flex min-w-0 items-start gap-3">
    {Icon && <Icon className="mt-0.5 size-[18px] shrink-0 text-white/70" strokeWidth={1.7} />}
    <div className="min-w-0 flex-1">
      {!headline && <p className="text-xs font-medium text-white/70">{label}</p>}
      {value
        ? <p className={cn("break-words [overflow-wrap:anywhere] text-base font-semibold sm:text-lg", !headline && "mt-0.5", multiline && "whitespace-pre-line")}>{value}</p>
        : <p className={cn("text-white/60", headline ? "text-base font-semibold sm:text-lg" : "mt-0.5 text-sm")}>{headline ? label : "Not added"}</p>}
    </div>
    {!value && onAdd && <button type="button" onClick={onAdd} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-semibold hover:bg-white/25"><Plus className="size-3.5" />{addLabel}</button>}
  </div>;
}

export function CompanySettingsForm({
  initial,
  initialBankAccounts = [],
  canEdit = true,
  companyName,
  logoUrl: initialLogo,
  nav,
}: {
  initial: CompanyValues;
  initialBankAccounts?: CompanyBankAccount[];
  canEdit?: boolean;
  companyName: string;
  logoUrl: string | null;
  nav: ReactNode;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const withFormattedNtn = (v: CompanyValues) => ({ ...v, ntn: v.ntn ? normalizeNtn(v.ntn) : "" });
  const [values, setValues] = useState(() => withFormattedNtn(initial));
  const [baseline, setBaseline] = useState(() => withFormattedNtn(initial));
  const [bankAccounts, setBankAccounts] = useState<CompanyBankAccount[]>(initialBankAccounts);
  const [bankDirty, setBankDirty] = useState(false);
  const [editing, setEditing] = useState<Section | null>(null);
  const [errors, setErrors] = useState<CompanyFieldErrors>({});
  const [failure, setFailure] = useState("");
  const [pending, start] = useTransition();
  const [leave, setLeave] = useState<{ proceed: () => void } | null>(null);
  const [logo, setLogo] = useState(initialLogo);
  const [logoOpen, setLogoOpen] = useState(false);
  const formDirty = editing !== null && editing !== "bank" && JSON.stringify(values) !== JSON.stringify(baseline);
  const dirty = formDirty || bankDirty;
  const bypass = useInvoiceNavigationGuard(dirty, "Discard your unsaved company changes?", (proceed) => setLeave({ proceed }));

  function update(key: keyof CompanyValues, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFailure("");
  }
  function startEdit(section: Section) {
    if (!canEdit) return;
    const proceed = () => {
      setValues(baseline);
      setErrors({});
      setFailure("");
      setBankDirty(false);
      setEditing(section);
      if (section === "bank") {
        requestAnimationFrame(() => document.getElementById("bank-details")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
      }
    };
    if (dirty && editing !== section) {
      setLeave({ proceed });
      return;
    }
    proceed();
  }
  function cancel() {
    const discard = () => { bypass(); setValues(baseline); setErrors({}); setFailure(""); setEditing(null); };
    if (formDirty) setLeave({ proceed: discard }); else discard();
  }
  function showErrors(fieldErrors: CompanyFieldErrors) {
    setErrors(fieldErrors);
    const key = Object.keys(fieldErrors)[0];
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`#company-${key}`)?.focus());
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const payload = {
      name: values.name,
      ntn: values.ntn,
      strn: values.strn,
      address: values.address,
      province: values.province,
      phone: values.phone,
      landline: values.landline,
      email: values.email,
      posId: values.posId,
    };
    const validation = validateCompanySettings(payload);
    if (!validation.ok) { showErrors(validation.fieldErrors); return; }
    setFailure("");
    start(async () => {
      try {
        const result = await saveCompanySettings(payload);
        if (!result.ok) { setFailure(result.message); if (result.fieldErrors) showErrors(result.fieldErrors); return; }
        const clean = withFormattedNtn(Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()])) as CompanyValues);
        const nextBaseline = { ...clean, bankDetails: baseline.bankDetails };
        bypass(); setBaseline(nextBaseline); setValues(nextBaseline); setEditing(null); toast.success("Changes saved"); router.refresh({ feedback: "silent" });
      } catch { setFailure("Could not save your changes. Please try again."); }
    });
  }
  const handleBankAccountsChange = useCallback((accounts: CompanyBankAccount[], bankDetailsText: string) => {
    setBankAccounts(accounts);
    setBaseline((current) => ({ ...current, bankDetails: bankDetailsText }));
    setValues((current) => ({ ...current, bankDetails: bankDetailsText }));
  }, []);

  const handleBankDirtyChange = useCallback((nextDirty: boolean) => {
    setBankDirty(nextDirty);
  }, []);

  const requestDiscard = useCallback((proceed: () => void) => {
    setLeave({
      proceed: () => {
        bypass();
        proceed();
      },
    });
  }, [bypass]);

  function field(key: keyof CompanyValues, label: string, options: { type?: string; inputMode?: "numeric" | "decimal" | "tel"; optional?: boolean; wide?: boolean; placeholder?: string } = {}) {
    return <Field key={key} data-invalid={Boolean(errors[key])} className={options.wide ? "sm:col-span-2" : ""}>
      <FieldLabel htmlFor={`company-${key}`} className="text-sm">{label}{options.optional && <span className="ml-1.5 font-normal text-muted-foreground">Optional</span>}</FieldLabel>
      <Input id={`company-${key}`} name={key} type={options.type || "text"} inputMode={options.inputMode} value={values[key]} onChange={(e) => update(key, key === "phone" || key === "landline" ? formatPhoneInputAsYouType(e.target.value) : key === "ntn" ? formatNtnOrCnicInputAsYouType(e.target.value) : e.target.value)} disabled={pending} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `company-${key}-error` : undefined} className={controlClass} placeholder={options.placeholder} />
      {errors[key] && <FieldError id={`company-${key}-error`}>{errors[key]}</FieldError>}
    </Field>;
  }
  const actions = <>
    {failure && <p role="alert" className="mt-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{failure}</p>}
    <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" className="min-h-11 w-full rounded-full px-5 sm:w-auto" disabled={pending} onClick={cancel}>Cancel</Button><Button type="submit" className="min-h-11 w-full gap-2 rounded-full px-5 sm:w-auto" disabled={pending || !formDirty}><Save className="size-4" />{pending ? "Saving…" : "Save changes"}</Button></div>
  </>;
  const editForm = (children: ReactNode) => <form ref={formRef} noValidate onSubmit={submit}><fieldset disabled={pending}>{children}</fieldset>{actions}</form>;

  const b = baseline;
  const checklist = [
    { label: "Legal name", done: Boolean(b.name), act: () => startEdit("business") },
    { label: "NTN", done: Boolean(b.ntn), act: () => startEdit("business") },
    { label: "Address", done: Boolean(b.address), act: () => startEdit("business") },
    { label: "Bank account", done: bankAccounts.length > 0 || Boolean(b.bankDetails.trim()), act: () => startEdit("bank") },
    { label: "Logo", done: Boolean(logo), act: () => setLogoOpen(true) },
    { label: "STRN", done: Boolean(b.strn), act: () => startEdit("business") },
    { label: "Email", done: Boolean(b.email), act: () => startEdit("contact") },
    { label: "Phone", done: Boolean(b.phone), act: () => startEdit("contact") },
  ].sort((x, y) => Number(x.done) - Number(y.done));
  const doneCount = checklist.filter((item) => item.done).length;
  const pct = Math.round((doneCount / checklist.length) * 100);

  return <div className="flex min-w-0 flex-col gap-4">
    <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-7">
      <div className="flex flex-row items-center gap-3.5 sm:gap-7">
        <button type="button" disabled={!canEdit} onClick={() => setLogoOpen(true)} aria-label={logo ? "Change company logo" : "Add company logo"} className={cn("relative flex size-16 shrink-0 items-center justify-center rounded-[18px] sm:size-28 sm:rounded-[26px]", logo ? "border border-[var(--color-border-subtle)] bg-white" : "border-2 border-dashed border-[var(--color-border)] bg-[var(--color-field)]")}>
          {logo ? <>
            {/* eslint-disable-next-line @next/next/no-img-element -- tenant logo is a data URL */}
            <img src={logo} alt="" className="size-full rounded-[16px] object-contain p-1.5 sm:rounded-[24px] sm:p-2" />
            {canEdit && <span className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border-2 border-card bg-[var(--color-ink-solid)] text-white sm:-bottom-1.5 sm:-right-1.5 sm:size-9 sm:border-[3px]"><Camera className="size-3.5 sm:size-4" /></span>}
          </> : <span className="flex flex-col items-center gap-0.5 sm:gap-1"><Upload className="size-5 sm:size-6" strokeWidth={1.6} /><span className="text-[11px] font-semibold sm:text-xs">Add logo</span></span>}
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-xl font-semibold leading-tight tracking-tight sm:text-3xl">{companyName}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5 sm:mt-3 sm:gap-2">
            {b.ntn && <span className="inline-flex h-7 items-center gap-1 rounded-full bg-muted px-2.5 text-[11px] font-medium sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs"><Hash className="size-3 sm:size-3.5" />NTN {b.ntn}</span>}
            {b.province && <span className="inline-flex h-7 items-center gap-1 rounded-full bg-muted px-2.5 text-[11px] font-medium sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs"><MapPin className="size-3 sm:size-3.5" />{b.province}</span>}
            {b.strn ? <span className="inline-flex h-7 items-center rounded-full bg-muted px-2.5 text-[11px] font-medium sm:h-8 sm:px-3 sm:text-xs">STRN {b.strn}</span> : canEdit ? <button type="button" onClick={() => startEdit("business")} className="inline-flex h-7 items-center gap-1 rounded-full bg-amber-100 px-2.5 text-[11px] font-medium text-amber-900 hover:bg-amber-200 sm:min-h-8 sm:gap-1.5 sm:px-3 sm:text-xs">STRN not added<Plus className="size-3" /></button> : null}
          </div>
        </div>
      </div>
      <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5 sm:mt-6 sm:pt-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap sm:gap-4"><p className="whitespace-nowrap text-xs font-semibold sm:text-sm">Profile {pct}% complete</p><div className="h-2 min-w-[4rem] flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness"><div className="h-full rounded-full bg-[var(--color-forest)] transition-[width] motion-reduce:transition-none" style={{ width: `${pct}%` }} /></div><p className="whitespace-nowrap text-xs text-muted-foreground">{doneCount} of {checklist.length}</p></div>
        <div className="mt-3 flex flex-wrap gap-1.5 sm:mt-4 sm:gap-2">
          {checklist.map((item) => item.done
            ? <span key={item.label} className="inline-flex h-7 items-center gap-1 rounded-full bg-[var(--color-success-soft)] px-2.5 text-[11px] font-medium text-[var(--color-success-ink)] sm:h-9 sm:gap-1.5 sm:px-3 sm:text-xs"><Check className="size-3 sm:size-3.5" />{item.label}</span>
            : <button key={item.label} type="button" disabled={!canEdit} onClick={item.act} className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-[var(--color-border)] px-2.5 text-[11px] font-semibold hover:bg-muted disabled:opacity-60 sm:min-h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs"><Plus className="size-3 sm:size-3.5" />{item.label}</button>)}
        </div>
      </div>
    </section>

    {nav}

    <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Card icon={FileCheck2} title="Business details" subtitle="Printed on invoices and sent to FBR" onEdit={editing === "business" ? undefined : canEdit ? () => startEdit("business") : undefined} editLabel="Edit business details">
        {editing !== "business" ? <SummaryCard>
          <SummaryField label="Legal name" value={b.name} headline />
          <SummaryField label="NTN / CNIC" value={b.ntn} />
          <SummaryField label="STRN" value={b.strn} onAdd={canEdit ? () => startEdit("business") : undefined} addLabel="Add STRN" />
          <SummaryField label="Business address" value={b.address} multiline />
          <SummaryField label="Province" value={b.province} />
          {b.posId && <SummaryField label="FBR POS ID" value={b.posId} />}
        </SummaryCard> : editForm(<div className="grid gap-4 sm:grid-cols-2">
          {field("name", "Legal name", { wide: true })}{field("ntn", "NTN / CNIC", { inputMode: "numeric", placeholder: "1234567-8" })}{field("strn", "STRN", { optional: true, inputMode: "numeric" })}
          <Field data-invalid={Boolean(errors.address)} className="sm:col-span-2"><FieldLabel htmlFor="company-address">Business address</FieldLabel><Textarea id="company-address" value={values.address} onChange={(e) => update("address", e.target.value)} rows={3} aria-invalid={Boolean(errors.address)} aria-describedby={errors.address ? "company-address-error" : undefined} className="min-h-24 rounded-xl bg-[var(--color-field)] p-3" />{errors.address && <FieldError id="company-address-error">{errors.address}</FieldError>}</Field>
          <Field data-invalid={Boolean(errors.province)} className="sm:col-span-2"><FieldLabel htmlFor="company-province">Province</FieldLabel><FormDropdown id="company-province" value={values.province} options={PK_PROVINCE_OPTIONS} onChange={(value) => update("province", value)} disabled={pending} size="lg" className={controlClass} aria-label="Province" aria-invalid={Boolean(errors.province)} aria-describedby={errors.province ? "company-province-error" : undefined} />{errors.province && <FieldError id="company-province-error">{errors.province}</FieldError>}</Field>
          {field("posId", "FBR POS ID", { optional: true, wide: true })}
        </div>)}
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <Card icon={Phone} title="Contact" onEdit={editing === "contact" ? undefined : canEdit ? () => startEdit("contact") : undefined} editLabel="Edit contact details">
          {editing !== "contact" ? <SummaryCard>
            <SummaryField label="Email" value={b.email} icon={Mail} onAdd={canEdit ? () => startEdit("contact") : undefined} />
            <SummaryField label="Mobile" value={b.phone} icon={Smartphone} onAdd={canEdit ? () => startEdit("contact") : undefined} />
            <SummaryField label="Landline" value={b.landline} icon={Phone} onAdd={canEdit ? () => startEdit("contact") : undefined} />
          </SummaryCard> : editForm(<div className="grid gap-4">{field("email", "Email", { type: "email", optional: true, placeholder: "accounts@company.com" })}{field("phone", "Mobile", { type: "tel", optional: true, placeholder: "+92 3XX XXXXXXX" })}{field("landline", "Landline", { type: "tel", optional: true })}</div>)}
        </Card>

        <CompanyBankAccountsCard
          initialAccounts={bankAccounts}
          legacyText={b.bankDetails}
          canEdit={canEdit}
          editing={editing === "bank"}
          onStartEdit={() => startEdit("bank")}
          onStopEdit={() => setEditing(null)}
          onAccountsChange={handleBankAccountsChange}
          onDirtyChange={handleBankDirtyChange}
          requestDiscard={requestDiscard}
        />
      </div>
    </div>

    <CompanyLogoDialog open={logoOpen} onOpenChange={setLogoOpen} currentLogo={logo} companyName={companyName} onChanged={(next) => { setLogo(next); router.refresh({ feedback: "silent" }); }} />
    <ConfirmDialog open={Boolean(leave)} onOpenChange={(open) => { if (!open) setLeave(null); }} title="Discard unsaved changes?" description="Your company details have not been saved." confirmLabel="Discard changes" cancelLabel="Keep editing" confirmVariant="destructive" onConfirm={() => { const proceed = leave?.proceed; setLeave(null); proceed?.(); }} />
  </div>;
}
