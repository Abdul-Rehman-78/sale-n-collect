"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { resetUtilityBillSettings, saveUtilityBillSettings } from "@/actions/utility-bill-settings";
import { useI18n } from "@/components/language-provider";
import { PrintEditorShell, type EditorSection } from "@/components/print-editor-shell";
import { useReportPrintDirty } from "@/components/print-formats/invoice-type-tabs";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BACKUP_BILL_TEMPLATE_ID, type BillCardText } from "@/lib/invoice-templates/utility-bill/config";
import { UTILITY_BILL_LIMITS, type UtilityBillSettingsInput } from "@/lib/invoice-templates/utility-bill/settings";

/** Card text fields of the backup generation bill, in the order they appear on the printed bill. */
const BACKUP_CARD_FIELDS: { key: keyof BillCardText; label: string }[] = [
  { key: "securityTitle", label: "Security card title" },
  { key: "securityPhones", label: "Security phone numbers" },
  { key: "securityHours", label: "Security hours" },
  { key: "securityEmail", label: "Security email" },
  { key: "customerTitle", label: "Customer services title" },
  { key: "billingLine", label: "Billing contact line" },
  { key: "urduHeading", label: "Urdu notice heading" },
  { key: "urduNotice", label: "Urdu notice" },
];
import {
  RENTAL_BILL_TEMPLATE_ID,
  UTILITY_BILL_TEMPLATE_ID,
  billDefaultConfigFor,
  type UtilityBillConfig,
} from "@/lib/invoice-templates/utility-bill/config";
import { UtilityBillLivePreview } from "@/components/print-formats/utility-bill-live-preview";

type Bank = UtilityBillSettingsInput["bankAccounts"][number];

/**
 * Company settings for the electricity bill, laid out like the standard invoice editor: one row of
 * menus (tariff, due date, bank accounts, contacts, payment text) with Reset and Save settings, and
 * the bill preview below at full width. Saved as the company's template override; Reset puts the
 * bundle defaults back.
 */
export function UtilityBillSettingsForm({
  templateId = UTILITY_BILL_TEMPLATE_ID,
  initial,
  hasOverride,
  savedConfig,
  company,
}: {
  /** Which bill this form configures (electricity or monthly rental). */
  templateId?: string;
  initial: UtilityBillSettingsInput;
  hasOverride: boolean;
  /** Effective settings as last saved; the preview falls back to these while the form is invalid. */
  savedConfig: UtilityBillConfig;
  company: { name: string; ntn: string; strn: string; address: string; province: string };
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [form, setForm] = useState<UtilityBillSettingsInput>(initial);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  // Save stays disabled until the form differs from the last saved settings. A saved or reset
  // company refreshes `initial`, which becomes the new baseline.
  const initialSnapshot = JSON.stringify(initial);
  const [savedSnapshot, setSavedSnapshot] = useState(initialSnapshot);
  const hasChanges = JSON.stringify(form) !== savedSnapshot;
  useEffect(() => {
    setForm(initial);
    setSavedSnapshot(initialSnapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-sync only when the saved settings change
  }, [initialSnapshot]);

  function set<K extends keyof UtilityBillSettingsInput>(key: K, value: UtilityBillSettingsInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function setBank(index: number, patch: Partial<Bank>) {
    setForm((current) => ({
      ...current,
      bankAccounts: current.bankAccounts.map((bank, i) => (i === index ? { ...bank, ...patch } : bank)),
    }));
  }

  function setList(key: "customerServicePhones" | "complaintEmails", index: number, value: string) {
    setForm((current) => ({
      ...current,
      [key]: current[key].map((item, i) => (i === index ? value : item)),
    }));
  }

  function save() {
    startTransition(async () => {
      const result = await saveUtilityBillSettings(form, templateId);
      if (result.ok) {
        setErrors([]);
        toast.success(t("invoice.billSettings.saved"));
        router.refresh();
      } else {
        setErrors(result.errors);
        toast.error(t("invoice.billSettings.fixErrors"));
      }
    });
  }

  function reset() {
    startTransition(async () => {
      const result = await resetUtilityBillSettings(templateId);
      if (result.ok) {
        setErrors([]);
        toast.success(t("invoice.billSettings.resetDone"));
        router.refresh();
      } else {
        setErrors(result.errors);
      }
    });
  }

  // Header: the logo and title are moved and resized by dragging them in the bill preview (electricity and rental).
  const isRental = templateId === RENTAL_BILL_TEMPLATE_ID;
  const headerMenu = (
    <FieldGroup className="gap-3">
      <p className="text-xs text-muted-foreground">
        {isRental
          ? "Drag the logo or title in the preview. Blue corner resizes the title."
          : "Drag the title in the preview. Blue corner resizes it."}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => set("header", billDefaultConfigFor(templateId).header)}
      >
        Reset
      </Button>
    </FieldGroup>
  );

  const tariffMenu = (
    <FieldGroup className="gap-3">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-description" className="text-xs">{t("invoice.billSettings.description")}</FieldLabel>
        <Input id="bill-description" value={form.electricity.description} onChange={(e) => set("electricity", { ...form.electricity, description: e.target.value })} />
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-hs" className="text-xs">{t("invoice.billSettings.hsCode")}</FieldLabel>
        <Input id="bill-hs" data-ltr inputMode="decimal" value={form.electricity.hsCode} onChange={(e) => set("electricity", { ...form.electricity, hsCode: e.target.value })} />
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-uom" className="text-xs">{t("invoice.billSettings.uom")}</FieldLabel>
        <Input id="bill-uom" value={form.electricity.uom} onChange={(e) => set("electricity", { ...form.electricity, uom: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field className="gap-1.5">
          <FieldLabel htmlFor="bill-rate" className="text-xs">{t("invoice.billSettings.rate")}</FieldLabel>
          <Input id="bill-rate" data-ltr inputMode="decimal" className="text-end" value={String(form.electricity.rate)} onChange={(e) => set("electricity", { ...form.electricity, rate: e.target.value })} />
        </Field>
        <Field className="gap-1.5">
          <FieldLabel htmlFor="bill-tax" className="text-xs">{t("invoice.billSettings.taxRate")}</FieldLabel>
          <Input id="bill-tax" data-ltr inputMode="decimal" className="text-end" value={String(form.electricity.taxRate)} onChange={(e) => set("electricity", { ...form.electricity, taxRate: e.target.value })} />
        </Field>
      </div>
    </FieldGroup>
  );

  const billingMenu = (
    <FieldGroup className="gap-3">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-due-days" className="text-xs">{t("invoice.billSettings.dueDays")}</FieldLabel>
        <Input id="bill-due-days" data-ltr inputMode="numeric" className="text-end" value={String(form.dueDays)} onChange={(e) => set("dueDays", e.target.value)} />
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-surcharge" className="text-xs">{t("invoice.billSettings.surcharge")}</FieldLabel>
        <Input id="bill-surcharge" data-ltr inputMode="decimal" className="text-end" value={String(form.lateSurchargePercent)} onChange={(e) => set("lateSurchargePercent", e.target.value)} />
      </Field>
    </FieldGroup>
  );

  const banksMenu = (
    <FieldGroup className="gap-3">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-account-title" className="text-xs">{t("invoice.billSettings.accountTitle")}</FieldLabel>
        <Input id="bill-account-title" value={form.accountTitle} onChange={(e) => set("accountTitle", e.target.value)} />
      </Field>
      {form.bankAccounts.map((bank, index) => (
        <div key={index} className="flex flex-col gap-2 rounded-lg border bg-background p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">{t("invoice.billSettings.banks")} {index + 1}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-destructive hover:text-destructive"
              onClick={() => set("bankAccounts", form.bankAccounts.filter((_, i) => i !== index))}
              aria-label={t("invoice.billSettings.remove")}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`bank-name-${index}`} className="text-xs">{t("invoice.billSettings.bankName")}</FieldLabel>
            <Input id={`bank-name-${index}`} value={bank.bankName} onChange={(e) => setBank(index, { bankName: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`bank-branch-${index}`} className="text-xs">{t("invoice.billSettings.branchCode")}</FieldLabel>
              <Input id={`bank-branch-${index}`} data-ltr value={bank.branchCode} onChange={(e) => setBank(index, { branchCode: e.target.value })} />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`bank-account-${index}`} className="text-xs">{t("invoice.billSettings.accountNo")}</FieldLabel>
              <Input id={`bank-account-${index}`} data-ltr value={bank.accountNo} onChange={(e) => setBank(index, { accountNo: e.target.value })} />
            </Field>
          </div>
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`bank-iban-${index}`} className="text-xs">{t("invoice.billSettings.iban")}</FieldLabel>
            <Input id={`bank-iban-${index}`} data-ltr value={bank.iban} onChange={(e) => setBank(index, { iban: e.target.value })} />
          </Field>
        </div>
      ))}
      {form.bankAccounts.length < UTILITY_BILL_LIMITS.maxBanks ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5 self-start"
          onClick={() => set("bankAccounts", [...form.bankAccounts, { bankName: "", branchCode: "", accountNo: "", iban: "" }])}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t("invoice.billSettings.addBank")}
        </Button>
      ) : null}
    </FieldGroup>
  );

  const contactsMenu = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {form.customerServicePhones.map((phone, index) => (
          <div key={index} className="flex gap-2">
            <Input aria-label={t("invoice.billSettings.contacts")} data-ltr className="flex-1" value={phone} onChange={(e) => setList("customerServicePhones", index, e.target.value)} />
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={t("invoice.billSettings.remove")} onClick={() => set("customerServicePhones", form.customerServicePhones.filter((_, i) => i !== index))}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {form.customerServicePhones.length < UTILITY_BILL_LIMITS.maxPhones ? (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 self-start" onClick={() => set("customerServicePhones", [...form.customerServicePhones, ""])}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("invoice.billSettings.addPhone")}
          </Button>
        ) : null}
      </div>

      <p className="pt-1 text-xs font-medium text-muted-foreground">{t("invoice.billSettings.emails")}</p>
      <div className="flex flex-col gap-2">
        {form.complaintEmails.map((email, index) => (
          <div key={index} className="flex gap-2">
            <Input aria-label={t("invoice.billSettings.emails")} data-ltr inputMode="email" className="flex-1" value={email} onChange={(e) => setList("complaintEmails", index, e.target.value)} />
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={t("invoice.billSettings.remove")} onClick={() => set("complaintEmails", form.complaintEmails.filter((_, i) => i !== index))}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {form.complaintEmails.length < UTILITY_BILL_LIMITS.maxEmails ? (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 self-start" onClick={() => set("complaintEmails", [...form.complaintEmails, ""])}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("invoice.billSettings.addEmail")}
          </Button>
        ) : null}
      </div>
    </div>
  );

  const paymentMenu = (
    <FieldGroup className="gap-3">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-note" className="text-xs">{t("invoice.billSettings.note")}</FieldLabel>
        <Textarea id="bill-note" rows={2} maxLength={UTILITY_BILL_LIMITS.maxNoteLength} value={form.payment.note} onChange={(e) => set("payment", { ...form.payment, note: e.target.value })} />
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="bill-disclaimer" className="text-xs">{t("invoice.billSettings.disclaimer")}</FieldLabel>
        <Textarea id="bill-disclaimer" rows={3} maxLength={UTILITY_BILL_LIMITS.maxDisclaimerLength} value={form.payment.disclaimer} onChange={(e) => set("payment", { ...form.payment, disclaimer: e.target.value })} />
      </Field>
    </FieldGroup>
  );

  const cardValues = (form.card ?? {}) as Partial<BillCardText>;
  const cardMenu = (
    <FieldGroup className="gap-3">
      {BACKUP_CARD_FIELDS.map((field) => (
        <Field key={field.key} className="gap-1.5">
          <FieldLabel htmlFor={`bill-card-${field.key}`} className="text-xs">{field.label}</FieldLabel>
          <Textarea
            id={`bill-card-${field.key}`}
            rows={field.key === "urduNotice" ? 4 : 1}
            maxLength={field.key === "urduNotice" ? UTILITY_BILL_LIMITS.maxUrduNoticeLength : UTILITY_BILL_LIMITS.maxCardLineLength}
            value={cardValues[field.key] ?? ""}
            onChange={(e) => set("card", { ...cardValues, [field.key]: e.target.value })}
          />
        </Field>
      ))}
    </FieldGroup>
  );

  const sections: EditorSection[] = [
    { id: "header", label: "Header", summary: "Logo and title position", content: headerMenu },
    { id: "tariff", label: t("invoice.billSettings.tariff"), summary: `Rs ${form.electricity.rate} per unit · ${form.electricity.taxRate}% tax`, content: tariffMenu },
    { id: "billing", label: t("invoice.billSettings.billing"), summary: `Due in ${form.dueDays} days · ${form.lateSurchargePercent}% surcharge`, content: billingMenu },
    { id: "banks", label: t("invoice.billSettings.banks"), summary: `${form.bankAccounts.length} account${form.bankAccounts.length === 1 ? "" : "s"}`, content: banksMenu },
    { id: "contacts", label: t("invoice.billSettings.contacts"), summary: `${form.customerServicePhones.length} numbers · ${form.complaintEmails.length} emails`, content: contactsMenu },
    { id: "payment", label: t("invoice.billSettings.payment"), summary: "Note and disclaimer", content: paymentMenu },
    ...(templateId === BACKUP_BILL_TEMPLATE_ID ? [{ id: "card", label: "Card text", summary: "Security and customer service card", content: cardMenu }] : []),
  ];

  useReportPrintDirty(templateId, hasChanges);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {errors.length ? (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="mb-2 font-medium text-destructive">{t("invoice.billSettings.fixErrors")}</p>
          <ul className="list-disc space-y-1 pl-5">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <PrintEditorShell
        sections={sections}
        dirty={hasChanges}
        saving={pending}
        onSave={save}
        onDiscard={() => setForm(JSON.parse(savedSnapshot) as UtilityBillSettingsInput)}
        restore={hasOverride ? { onConfirm: reset } : undefined}
        showFbrHint={false}
        renderPreview={(zoom) => (
          <UtilityBillLivePreview
            settings={form}
            savedConfig={savedConfig}
            company={company}
            templateId={templateId}
            zoomOverride={zoom}
            onHeaderChange={(header) => set("header", header)}
          />
        )}
      />
    </div>
  );
}
