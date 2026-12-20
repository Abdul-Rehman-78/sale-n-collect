"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  resetEmailTemplateAction,
  saveEmailTemplateAction,
} from "@/actions/document-email";
import { EmailSectionCard } from "@/components/email-center/ui";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { PLATFORM_TOOLBAR_CONTROL } from "@/components/platform/platform-list-toolbar";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EffectiveDocumentEmailTemplateItem } from "@/lib/document-email/settings-store";
import { plainTextToHtmlBody, renderTemplateString } from "@/lib/templates/placeholders";
import { cn } from "@/lib/utils";

export function CompanyDocumentEmailTemplatesEditor({
  initialTemplates,
  companyName,
  bankDetails = "",
  signature = "",
}: {
  initialTemplates: EffectiveDocumentEmailTemplateItem[];
  companyName: string;
  bankDetails?: string;
  /** The company's saved email signature (Settings → Email → Rules). */
  signature?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const grantedTemplates = useMemo(
    () => initialTemplates.filter((t) => t.granted),
    [initialTemplates],
  );
  const [templates, setTemplates] = useState<EffectiveDocumentEmailTemplateItem[]>(
    grantedTemplates,
  );
  const [selectedDocType, setSelectedDocType] = useState<string>(
    grantedTemplates[0]?.documentType ?? "sale_invoice",
  );

  const selected =
    templates.find((t) => t.documentType === selectedDocType) ?? templates[0];

  const [subject, setSubject] = useState(selected?.subject ?? "");
  const [bodyText, setBodyText] = useState(selected?.bodyText ?? "");

  function handleSelectDocType(docType: string) {
    setSelectedDocType(docType);
    const next = templates.find((t) => t.documentType === docType);
    if (next) {
      setSubject(next.subject);
      setBodyText(next.bodyText);
    }
  }

  const pickerOptions = useMemo(
    () =>
      templates.map((t) => ({
        value: t.documentType,
        label: `${t.module === "purchases" ? "Purchases" : "Sales"} — ${t.name}${
          t.customized ? " (Customized)" : ""
        }`,
      })),
    [templates],
  );

  const sampleVars = useMemo(
    () => ({
      party_name: "Al-Noor Enterprises",
      invoice_number: "SI-2026-0042",
      bill_month: "Nov 2026",
      doc_number: "DOC-2026-0042",
      doc_date: "12 Nov 2026",
      due_date: "26 Nov 2026",
      currency: "PKR",
      total_amount: "PKR 245,000",
      amount_due: "PKR 245,000",
      company_name: companyName || "Your Company",
      items_table: "• Standard Supply & Services (Qty: 1) — PKR 245,000",
      bank_details: bankDetails.trim() || "[Bank details from My Company]",
      signature: signature.trim() || "Best regards,\n" + (companyName || "Your Company"),
    }),
    [companyName, bankDetails, signature],
  );

  const renderedSubject = useMemo(
    () => renderTemplateString(subject, sampleVars),
    [subject, sampleVars],
  );
  const renderedBody = useMemo(
    () => renderTemplateString(bodyText, sampleVars),
    [bodyText, sampleVars],
  );

  if (!selected) {
    return null;
  }
  const readOnly = Boolean(selected.readOnly);

  function handleSave() {
    if (!selected) return;
    const trimmedSubject = subject.trim();
    const trimmedBody = bodyText.trim();
    if (!trimmedSubject || !trimmedBody) {
      toast.error("Subject and message body are required.");
      return;
    }

    startTransition(async () => {
      try {
        const bodyHtml = plainTextToHtmlBody(trimmedBody);
        await saveEmailTemplateAction(selected.documentType, {
          subject: trimmedSubject,
          bodyText: trimmedBody,
          bodyHtml,
        });
        setTemplates((curr) =>
          curr.map((item) =>
            item.documentType === selected.documentType
              ? {
                  ...item,
                  subject: trimmedSubject,
                  bodyText: trimmedBody,
                  bodyHtml,
                  customized: true,
                }
              : item,
          ),
        );
        toast.success(`${selected.name} template saved.`);
        router.refresh({ feedback: "silent" });
      } catch {
        toast.error("Could not save template.");
      }
    });
  }

  function handleReset() {
    if (!selected) return;
    startTransition(async () => {
      try {
        await resetEmailTemplateAction(selected.documentType);
        setSubject(selected.defaultSubject);
        setBodyText(selected.defaultBodyText);
        setTemplates((curr) =>
          curr.map((item) =>
            item.documentType === selected.documentType
              ? {
                  ...item,
                  subject: item.defaultSubject,
                  bodyText: item.defaultBodyText,
                  bodyHtml: plainTextToHtmlBody(item.defaultBodyText),
                  customized: false,
                }
              : item,
          ),
        );
        toast.success(`Reset ${selected.name} to platform default.`);
        router.refresh({ feedback: "silent" });
      } catch {
        toast.error("Could not reset template.");
      }
    });
  }

  function insertVariable(variable: string) {
    setBodyText((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}{{${variable}}}`);
  }

  return (
    <EmailSectionCard title="Document email templates (Sales & Purchases)">
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <Field className="min-w-0 flex-1 sm:max-w-md">
            <FieldLabel htmlFor="company-doc-email-picker">Document type</FieldLabel>
            <ErpDropdown
              id="company-doc-email-picker"
              value={selected.documentType}
              options={pickerOptions}
              onChange={handleSelectDocType}
              size="md"
              className={cn(PLATFORM_TOOLBAR_CONTROL, "w-full rounded-xl! px-3")}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
                selected.customized
                  ? "bg-primary/10 text-primary"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {readOnly
                ? "Managed by Amekit Sales and Collect"
                : selected.customized
                  ? "Customized by your company"
                  : "Using platform default"}
            </span>
          </div>
        </div>

        {selected.description ? (
          <p className="text-sm text-muted-foreground">{selected.description}</p>
        ) : null}

        {selected.variables.length > 0 && !readOnly ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Insert variable:
            </span>
            {!readOnly && selected.variables.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => insertVariable(v)}
                className="rounded-md border border-[var(--color-border-subtle)] bg-muted/40 px-2 py-0.5 font-mono text-xs text-foreground transition-colors hover:bg-muted"
              >
                {`{{${v}}}`}
              </button>
            ))}
          </div>
        ) : null}

        <div className="grid min-w-0 gap-5 xl:grid-cols-2">
          <FieldGroup className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="doc-email-subject">Subject template</FieldLabel>
              <Input
                id="doc-email-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={200}
                readOnly={readOnly}
                className="min-h-11 text-base"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="doc-email-body">Message body template</FieldLabel>
              <Textarea
                id="doc-email-body"
                rows={8}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                readOnly={readOnly}
                className="text-sm leading-relaxed"
              />
            </Field>
            {readOnly ? (
              <p className="text-sm text-muted-foreground">
                This email is sent automatically with matching bills. Its wording is managed by Amekit Sales and Collect.
              </p>
            ) : null}
            <div className={cn("flex flex-wrap items-center gap-3", readOnly && "hidden")}>
              <Button
                type="button"
                onClick={handleSave}
                disabled={pending}
                className="min-h-11 w-full sm:w-auto"
              >
                {pending ? "Saving..." : "Save template"}
              </Button>
              {selected.customized ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReset}
                  disabled={pending}
                  className="min-h-11 w-full sm:w-auto"
                >
                  Reset to platform default
                </Button>
              ) : null}
            </div>
          </FieldGroup>

          <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-muted/25 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Live sample preview
            </p>
            <div className="rounded-xl border border-[var(--color-border-subtle)] bg-card px-3.5 py-2.5 text-sm">
              <span className="font-medium text-muted-foreground">Subject: </span>
              <span className="font-medium text-foreground">{renderedSubject}</span>
            </div>
            <div className="min-h-48 whitespace-pre-wrap rounded-xl border border-[var(--color-border-subtle)] bg-card p-4 text-sm leading-relaxed text-foreground">
              {renderedBody}
            </div>
          </div>
        </div>
      </div>
    </EmailSectionCard>
  );
}
