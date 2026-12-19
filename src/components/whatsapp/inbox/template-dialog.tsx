"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  BellOff,
  Calculator,
  ChevronRight,
  Copy,
  CreditCard,
  FileX,
  Paperclip,
  Undo2,
  UserX,
  ClipboardList,
  FileText,
  CircleDollarSign,
  Headset,
  Landmark,
  LoaderCircle,
  MessageSquareText,
  Send,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import { normalizeInboxTemplateParameter } from "@/lib/whatsapp/inbox/bank-details";
import {
  APOLOGY_SCENARIOS,
  apologyScenarioOf,
  apologySlotDefaults,
  apologySlotVariable,
  isApologyTemplateName,
  type ApologyScenario,
} from "@/lib/whatsapp/inbox/apology-templates";
import {
  INBOX_TEMPLATE_TITLE_KEYS,
  renderWhatsAppText,
} from "@/lib/whatsapp/inbox/presentation";
import {
  INBOX_REPLY_TEMPLATE_NAMES,
  allowedMimes,
  inboxTemplateLanguageGroup,
  isInboxReplyTemplate,
  mediaKind,
  mediaLimit,
  renderFreeFormText,
  slots,
  templateFreeFormConvertible,
  templateUnsupported,
  templateVariableValues,
  type InboxReplyTemplateName,
  type InboxTemplate,
} from "@/lib/whatsapp/inbox/types";
import type { MessageKey } from "@/lib/i18n/message-keys";

const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)] aria-invalid:border-destructive";
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";

const TEMPLATE_PRESENTATION: Record<
  InboxReplyTemplateName,
  { title: MessageKey; description: MessageKey; icon: LucideIcon }
> = {
  erp_payment_thanks_partial: {
    title: INBOX_TEMPLATE_TITLE_KEYS.erp_payment_thanks_partial,
    description: "inbox.templatePaymentPartialDescription",
    icon: CircleDollarSign,
  },
  erp_payment_thanks: {
    title: INBOX_TEMPLATE_TITLE_KEYS.erp_payment_thanks,
    description: "inbox.templatePaymentFullDescription",
    icon: BadgeCheck,
  },
  request_follow_up: {
    title: INBOX_TEMPLATE_TITLE_KEYS.request_follow_up,
    description: "inbox.templateRequestDescription",
    icon: MessageSquareText,
  },
  waiting_for_details: {
    title: INBOX_TEMPLATE_TITLE_KEYS.waiting_for_details,
    description: "inbox.templateDetailsDescription",
    icon: ClipboardList,
  },
  quote_follow_up: {
    title: INBOX_TEMPLATE_TITLE_KEYS.quote_follow_up,
    description: "inbox.templateQuoteDescription",
    icon: FileText,
  },
  support_follow_up: {
    title: INBOX_TEMPLATE_TITLE_KEYS.support_follow_up,
    description: "inbox.templateSupportDescription",
    icon: Headset,
  },
  bank_account_details: {
    title: INBOX_TEMPLATE_TITLE_KEYS.bank_account_details,
    description: "inbox.templateBankDescription",
    icon: Landmark,
  },
};

const APOLOGY_PRESENTATION: Record<
  ApologyScenario,
  { title: MessageKey; description: MessageKey; icon: LucideIcon }
> = {
  wrong_invoice: {
    title: "inbox.apologyWrongInvoiceTitle",
    description: "inbox.apologyWrongInvoiceDescription",
    icon: FileX,
  },
  wrong_amount: {
    title: "inbox.apologyWrongAmountTitle",
    description: "inbox.apologyWrongAmountDescription",
    icon: Calculator,
  },
  duplicate_invoice: {
    title: "inbox.apologyDuplicateInvoiceTitle",
    description: "inbox.apologyDuplicateInvoiceDescription",
    icon: Copy,
  },
  wrong_recipient: {
    title: "inbox.apologyWrongRecipientTitle",
    description: "inbox.apologyWrongRecipientDescription",
    icon: UserX,
  },
  wrong_payment_details: {
    title: "inbox.apologyWrongPaymentDetailsTitle",
    description: "inbox.apologyWrongPaymentDetailsDescription",
    icon: CreditCard,
  },
  wrong_reminder: {
    title: "inbox.apologyWrongReminderTitle",
    description: "inbox.apologyWrongReminderDescription",
    icon: BellOff,
  },
  wrong_attachment: {
    title: "inbox.apologyWrongAttachmentTitle",
    description: "inbox.apologyWrongAttachmentDescription",
    icon: Paperclip,
  },
  wrong_message: {
    title: "inbox.apologyWrongMessageTitle",
    description: "inbox.apologyWrongMessageDescription",
    icon: Undo2,
  },
};

/** Copy and icon for a reply or apology template; null for names with no card. */
function presentationFor(templateName: string) {
  const scenario = apologyScenarioOf(templateName);
  if (scenario) return APOLOGY_PRESENTATION[scenario];
  return TEMPLATE_PRESENTATION[templateName as InboxReplyTemplateName] ?? null;
}

function orderedApologyTemplates(templates: InboxTemplate[]) {
  const order = (name: string) =>
    APOLOGY_SCENARIOS.indexOf(apologyScenarioOf(name) ?? APOLOGY_SCENARIOS[0]);
  return templates
    .filter((template) => isApologyTemplateName(template.name) && isInboxReplyTemplate(template))
    .sort((a, b) => order(a.name) - order(b.name));
}

function orderedReplyTemplates(templates: InboxTemplate[]) {
  return templates
    .filter(isInboxReplyTemplate)
    .filter((template) => !isApologyTemplateName(template.name))
    // One card per reply; the Urdu translation is picked inside the form.
    .filter(
      (template) =>
        inboxTemplateLanguageGroup(template.language) === "en" ||
        !templates.some(
          (other) => other.name === template.name && inboxTemplateLanguageGroup(other.language) === "en",
        ),
    )
    .sort(
      (a, b) =>
        INBOX_REPLY_TEMPLATE_NAMES.indexOf(
          a.name as InboxReplyTemplateName,
        ) -
        INBOX_REPLY_TEMPLATE_NAMES.indexOf(
          b.name as InboxReplyTemplateName,
        ),
    );
}

export function TemplateDialog({
  open,
  loading,
  busy,
  templates,
  variableDefaults,
  template,
  onTemplateChange,
  error,
  onErrorChange,
  values,
  onValuesChange,
  headerFile,
  onHeaderFileChange,
  headerFilePreview,
  uploadProgress,
  freeForm = false,
  apologiesOnly = false,
  onClose,
  onSend,
}: {
  open: boolean;
  /** Reply window is open: the reply is sent as plain text, so no template charge applies. */
  freeForm?: boolean;
  /** Send-only company: the only choice is the apology templates, so the list opens on them without tabs. */
  apologiesOnly?: boolean;
  loading: boolean;
  busy: boolean;
  templates: InboxTemplate[];
  variableDefaults: Record<string, string>;
  template: InboxTemplate | null;
  onTemplateChange: (template: InboxTemplate | null) => void;
  error: string;
  onErrorChange: (error: string) => void;
  values: Record<string, string>;
  onValuesChange: (values: Record<string, string>) => void;
  headerFile: File | null;
  onHeaderFileChange: (file: File | null) => void;
  headerFilePreview: string;
  uploadProgress: number | null;
  onClose: () => void;
  onSend: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [tabChoice, setTab] = useState<"replies" | "apologies">("replies");
  const tab = apologiesOnly ? "apologies" : tabChoice;
  const visibleTemplates = useMemo(() => orderedReplyTemplates(templates), [templates]);
  const apologyTemplates = useMemo(() => orderedApologyTemplates(templates), [templates]);
  const listed = tab === "apologies" ? apologyTemplates : visibleTemplates;
  const selectedCopy = template ? presentationFor(template.name) : null;
  function previewPlaceholder(key: string) {
    if (key === "customer_name") return `[${t("inbox.templateCustomerName")}]`;
    if (key === "company_name") return `[${t("inbox.templateCompanyName")}]`;
    if (key === "reference") return `[${t("inbox.templateQuoteReference")}]`;
    if (key === "payment_amount") return `[${t("inbox.templatePaymentAmount")}]`;
    if (key === "invoice_no") return `[${t("inbox.templatePaymentInvoice")}]`;
    if (key === "remaining_balance") return `[${t("inbox.templatePaymentRemaining")}]`;
    if (key === "bank_details") return `[${t("company.bankDetails")}]`;
    if (key === "bank_name") return `[${t("company.bankName")}]`;
    if (key === "account_title") return `[${t("company.bankAccountTitle")}]`;
    if (key === "account_number") return `[${t("company.bankAccountNumber")}]`;
    if (key === "iban_number") return `[${t("company.bankIban")}]`;
    return "[…]";
  }
  const previewText = renderFreeFormText(
    template?.components ?? [],
    (componentType, key) => {
      const value = normalizeInboxTemplateParameter(values[`${componentType}:${key}`] ?? "", key);
      return value || previewPlaceholder(apologySlotVariable(template?.name ?? "", key));
    },
    "\n\n",
  );

  const translations = template
    ? templates.filter(
        (item) => item.name === template.name && isInboxReplyTemplate(item) && templateFreeFormConvertible(item.components),
      )
    : [];
  const hasTranslations =
    new Set(translations.map((item) => inboxTemplateLanguageGroup(item.language)).filter(Boolean)).size > 1;
  const activeLanguageGroup = template ? inboxTemplateLanguageGroup(template.language) : null;

  function switchLanguage(language: "en" | "ur") {
    const next = translations.find((item) => inboxTemplateLanguageGroup(item.language) === language);
    if (next && next.language !== template?.language) {
      onTemplateChange(next);
      onErrorChange("");
    }
  }

  function selectTemplate(selected: InboxTemplate) {
    onTemplateChange(selected);
    onValuesChange(templateVariableValues(selected, apologySlotDefaults(selected.name, variableDefaults)));
    onErrorChange("");
    onHeaderFileChange(null);
  }

  function returnToChoices() {
    onTemplateChange(null);
    onValuesChange({});
    onErrorChange("");
    onHeaderFileChange(null);
  }

  function variableLabel(key: string) {
    if (key === "customer_name") return t("inbox.templateCustomerName");
    if (key === "company_name") return t("inbox.templateCompanyName");
    if (key === "reference") return t("inbox.templateQuoteReference");
    if (key === "payment_amount") return t("inbox.templatePaymentAmount");
    if (key === "invoice_no") return t("inbox.templatePaymentInvoice");
    if (key === "remaining_balance") return t("inbox.templatePaymentRemaining");
    if (key === "bank_details") return t("company.bankDetails");
    if (key === "bank_name") return t("company.bankName");
    if (key === "account_title") return t("company.bankAccountTitle");
    if (key === "account_number") return t("company.bankAccountNumber");
    if (key === "iban_number") return t("company.bankIban");
    return key.replaceAll("_", " ");
  }

  function setVariable(componentType: string, key: string, value: string) {
    onValuesChange({ ...values, [`${componentType}:${key}`]: value });
    onErrorChange("");
  }

  function handleSend() {
    if (!template) return;
    const missingText = template.components.some(
      (component) =>
        slots(component.text).some(
          (key) => !values[`${component.type}:${key}`]?.trim(),
        ) ||
        component.buttons?.some((button, index) =>
          slots(button.url).some(() => !values[`button:${index}`]?.trim()),
        ),
    );
    const missingMedia = template.components.some(
      (component) =>
        component.type === "HEADER" &&
        ["IMAGE", "VIDEO", "DOCUMENT"].includes(component.format ?? "") &&
        !headerFile,
    );
    if (missingText || missingMedia) {
      onErrorChange(t("inbox.fillRequired"));
      return;
    }
    void onSend();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted active:scale-[0.96] transition-transform max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] border-0 bg-card p-0 shadow-2xl sm:max-w-[min(34rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:h-[94dvh] max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <DialogHeader className="shrink-0 gap-3 px-6 pb-4 pt-4 pe-16 md:pt-6">
          <span aria-hidden="true" className="mx-auto h-1.5 w-10 rounded-full bg-border md:hidden" />
          {template && selectedCopy ? (
            <div className="flex min-w-0 items-center gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("inbox.chooseAnotherReply")}
                onClick={returnToChoices}
                className="-ms-2 size-11 shrink-0 rounded-full active:scale-[0.96]"
              >
                <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden />
              </Button>
              <div className="min-w-0">
                <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight text-balance">
                  {t(selectedCopy.title)}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {t("inbox.templatePersonalizeDescription")}
                </DialogDescription>
              </div>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-3.5">
              <span
                aria-hidden="true"
                className="size-9 shrink-0 bg-[var(--color-forest)] dark:bg-[var(--color-lime)]"
                style={{
                  mask: 'url("/branding/whatsapp-mono.svg") center / contain no-repeat',
                  WebkitMask: 'url("/branding/whatsapp-mono.svg") center / contain no-repeat',
                }}
              />
              <div className="min-w-0">
                <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">
                  {t("inbox.templatesTitle")}
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-[13px] leading-snug text-pretty">
                  {freeForm
                    ? t("inbox.chooseReplyOpenDescription")
                    : apologiesOnly
                      ? t("inbox.apologyTemplatesDescription")
                      : t("inbox.templatesDescription")}
                </DialogDescription>
              </div>
            </div>
          )}
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:auto] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[color-mix(in_oklab,var(--color-foreground)_28%,transparent)]">
          <div className="space-y-3 px-6 pb-5 pt-1">
            {loading && visibleTemplates.length === 0 ? (
              <div role="status" className="space-y-2.5" aria-label={t("inbox.loading")}>
                {INBOX_REPLY_TEMPLATE_NAMES.map((name) => (
                  <div key={name} aria-hidden="true" className="flex min-h-[78px] items-center gap-3.5 rounded-[18px] border border-border p-3.5">
                    <div className="erp-ld-bone size-11 shrink-0 rounded-full" />
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="erp-ld-bone h-3.5 w-32 rounded-md" />
                      <div className="erp-ld-bone h-3 w-4/5 rounded-md" />
                    </div>
                  </div>
                ))}
              </div>
            ) : !template ? (
              <>
              {!apologiesOnly && <div role="tablist" aria-label={t("inbox.templatesTitle")} className="mb-3 flex gap-2">
                {(["replies", "apologies"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={cn(
                      "h-10 rounded-full px-5 text-sm font-semibold transition-[background-color,color,transform] active:scale-[0.96]",
                      FOCUS_RING,
                      tab === key ? "bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "bg-[var(--color-field)] text-foreground hover:bg-muted",
                    )}
                  >
                    {key === "replies" ? t("inbox.templatesTabReplies") : t("inbox.templatesTabApologies")}
                  </button>
                ))}
              </div>}
              {listed.length ? (
                <div className="space-y-2.5">
                  {listed.map((item) => {
                    const presentation = presentationFor(item.name);
                    if (!presentation) return null;
                    const Icon = presentation.icon;
                    const disabled = templateUnsupported(item);
                    return (
                      <button
                        key={`${item.name}:${item.language}`}
                        type="button"
                        disabled={disabled}
                        aria-label={t(presentation.title)}
                        onClick={() => selectTemplate(item)}
                        className={cn("group flex min-h-[78px] w-full items-center gap-3.5 rounded-[18px] border border-border bg-card p-3.5 text-start transition-[border-color,background-color,transform] hover:border-[var(--color-forest)]/40 hover:bg-[var(--color-field)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50", FOCUS_RING)}
                      >
                        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-field)] text-[var(--color-forest)] transition-colors group-hover:bg-[var(--color-forest)] group-hover:text-[var(--color-on-forest)] dark:text-[var(--color-lime)]">
                          <Icon className="size-5" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold leading-5 text-foreground">
                            {t(presentation.title)}
                          </span>
                          <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                            {t(presentation.description)}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180" aria-hidden />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-[18px] border border-dashed border-border px-5 py-10 text-center">
                  <MessageSquareText className="mx-auto size-8 text-muted-foreground/70" aria-hidden />
                  <p className="mt-3 text-sm font-medium text-foreground">
                    {tab === "apologies" ? t("inbox.noApologyTemplates") : t("inbox.noReplyTemplates")}
                  </p>
                </div>
              )}
              </>
            ) : (
              <div className="space-y-5">
                <section aria-labelledby="template-preview-heading">
                  <div className="mb-2.5 flex items-center justify-between gap-3">
                    <h3 id="template-preview-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                      {t("inbox.templatePreview")}
                    </h3>
                  </div>
                  <div className="rounded-[18px] bg-[var(--color-field)] p-3.5">
                    <div className="ms-auto max-w-[94%] rounded-2xl rounded-te-md bg-[var(--color-lime)] px-4 py-3 text-[14.5px] leading-6 text-[#1d2b24] shadow-sm">
                      <p dir="auto" className="whitespace-pre-wrap text-pretty">
                        {renderWhatsAppText(previewText)}
                      </p>
                    </div>
                  </div>
                </section>

                <section className="space-y-4" aria-labelledby="template-fields-heading">
                  <div>
                    <h3 id="template-fields-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                      {t("inbox.personalizeMessage")}
                    </h3>
                  </div>
                  {hasTranslations && (
                    <div role="radiogroup" aria-label={t("inbox.templateLanguage")} className="flex gap-2">
                      {([["en", "English"], ["ur", "اردو"]] as const).map(([code, label]) => (
                        <button
                          key={code}
                          type="button"
                          role="radio"
                          aria-checked={activeLanguageGroup === code}
                          disabled={!translations.some((item) => inboxTemplateLanguageGroup(item.language) === code)}
                          onClick={() => switchLanguage(code)}
                          className={cn(
                            "h-10 rounded-full px-5 text-sm font-semibold transition-[background-color,color,transform] active:scale-[0.96] disabled:opacity-40",
                            FOCUS_RING,
                            activeLanguageGroup === code ? "bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "bg-[var(--color-field)] text-foreground hover:bg-muted",
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {template.components.map((component, index) => (
                    <div key={`${component.type}:${index}`} className="space-y-3">
                      {slots(component.text).map((key) => {
                        const field = `${component.type}:${key}`;
                        const label = key === "bank_details"
                          ? t("company.bankDetails")
                          : variableLabel(apologySlotVariable(template.name, key));
                        const invalid = Boolean(error && !values[field]?.trim());
                        return (
                          <div key={field}>
                            <label htmlFor={`template-${field}`} className={LABEL}>
                              {label}
                            </label>
                            {key === "bank_details" ? (
                              <Textarea
                                id={`template-${field}`}
                                dir="ltr"
                                aria-invalid={invalid}
                                className={cn("min-h-32 resize-y rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card", invalid && "border-destructive")}
                                value={values[field] ?? ""}
                                onChange={(event) => setVariable(component.type, key, event.target.value)}
                              />
                            ) : (
                              <Input
                                id={`template-${field}`}
                                dir="auto"
                                inputMode={key === "payment_amount" || key === "remaining_balance" ? "decimal" : undefined}
                                aria-invalid={invalid}
                                placeholder={label}
                                className={cn(FIELD, invalid && "border-destructive")}
                                value={values[field] ?? ""}
                                onChange={(event) => setVariable(component.type, key, event.target.value)}
                              />
                            )}
                          </div>
                        );
                      })}
                      {component.type === "HEADER" && ["IMAGE", "VIDEO", "DOCUMENT"].includes(component.format ?? "") && (
                        <div>
                          <label className={LABEL}>{t("inbox.attach")}</label>
                          <input
                            aria-label={t("inbox.attach")}
                            type="file"
                            accept={component.format === "IMAGE" ? "image/jpeg,image/png" : component.format === "VIDEO" ? "video/mp4,video/3gpp" : "application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"}
                            onChange={(event) => {
                              const file = event.target.files?.[0] ?? null;
                              if (file && (!allowedMimes.has(file.type) || mediaKind(file.type) !== component.format?.toLowerCase() || file.size > mediaLimit(file.type))) {
                                onHeaderFileChange(null);
                                onErrorChange(t("inbox.invalidFile"));
                              } else {
                                onHeaderFileChange(file);
                                onErrorChange("");
                              }
                              event.target.value = "";
                            }}
                          />
                          {headerFile && <div className="mt-2.5 flex min-h-12 items-center gap-3 rounded-[14px] bg-[var(--color-field)] px-3 text-[13px]">
                            {headerFilePreview && <Image src={headerFilePreview} alt="" width={40} height={40} unoptimized className="size-10 shrink-0 rounded-lg object-cover outline outline-1 outline-black/10 dark:outline-white/10" />}
                            <span className="min-w-0 flex-1 truncate">{headerFile.name}</span>
                            <span className="shrink-0 text-muted-foreground">{uploadProgress === null ? t("inbox.fileReady") : t("inbox.uploadProgress", { progress: uploadProgress })}</span>
                          </div>}
                        </div>
                      )}
                      {component.buttons?.map((button, buttonIndex) => slots(button.url).length ? (
                        <div key={buttonIndex}>
                          <label htmlFor={`template-button-${buttonIndex}`} className={LABEL}>{button.text}</label>
                          <Input
                            id={`template-button-${buttonIndex}`}
                            dir="auto"
                            aria-invalid={Boolean(error && !values[`button:${buttonIndex}`]?.trim())}
                            value={values[`button:${buttonIndex}`] ?? ""}
                            onChange={(event) => { onValuesChange({ ...values, [`button:${buttonIndex}`]: event.target.value }); onErrorChange(""); }}
                            className={FIELD}
                          />
                        </div>
                      ) : <span className="me-2 text-xs" key={buttonIndex}>{button.text}</span>)}
                    </div>
                  ))}
                </section>
                {error && <p role="alert" className="rounded-[14px] border border-destructive/30 bg-destructive/10 px-4 py-3 text-[13px] font-medium text-destructive">{error}</p>}
              </div>
            )}
          </div>
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 md:pb-6">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
            className="h-12 rounded-[14px] px-5 text-[15px] font-semibold"
          >
            {t("inbox.cancel")}
          </Button>
          {template && (
            <Button
              type="button"
              disabled={busy || templateUnsupported(template)}
              onClick={handleSend}
              className="h-12 rounded-[14px] bg-[var(--color-forest)] px-5 text-[15px] font-semibold text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90 max-md:flex-1"
            >
              {busy ? <LoaderCircle className="size-[18px] animate-spin" aria-hidden /> : <Send className="size-[18px]" aria-hidden />}
              {busy ? t("inbox.sending") : t("inbox.sendTemplate")}
            </Button>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
