"use client";

import { GeminiMark } from "@/components/ui/gemini-mark";
import { DocumentToField, isToValueValid, splitToEntries } from "@/components/email/document-to-field";
import { DocumentCcField, invalidCcEntries } from "@/components/email/document-cc-field";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react";
import { Check, Send } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { announceDocumentEmailSent } from "@/components/email/document-email-events";
import {
  enhanceDocumentEmailWithAi,
  getDocumentEmailDraft,
  sendDocumentEmailAction,
} from "@/actions/document-email";
import { escapeHtml } from "@/lib/document-email/escape";
import { buildLakeCityBillEmailHtml } from "@/lib/document-email/lake-city-bill-shell";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { isValidEmail, subjectLooksLikeRecipientAutofill } from "@/lib/document-email/recipients";
import { plainTextToEmailHtml } from "@/lib/document-email/placeholders";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { DocumentSendFieldsSkeleton } from "@/components/email/document-send-skeleton";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import "@/components/insights/assistant/assistant-studio.css";
import { cn } from "@/lib/utils";

/** Matches ERP AI assistant panel maximize easing. */
const PANEL_SPRING_CLASS =
  "transition-[max-width,max-height] duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]";

// Same look as the Record payment dialog in Collections.
const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
const FOREST_BTN =
  "border-transparent bg-[var(--color-chart-sales)] text-[var(--color-on-forest)] shadow-none hover:bg-[color-mix(in_oklab,var(--color-chart-sales)_88%,black)] dark:bg-[var(--color-lime)] dark:hover:bg-[var(--color-lime-strong)]";
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";
/** The normal invoice wording, as opposed to a bill template id. */
const STANDARD_TEMPLATE = "standard";

type TemplateOption = { id: string; name: string };

function stripHtmlToPlain(value: string): string {
  if (!value.includes("<")) return value;
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function syncHtmlFromText(text: string): string {
  return plainTextToEmailHtml(text);
}

export function LegacyDocumentEmailDialog({
  open,
  onOpenChange,
  documentType,
  documentId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentType: string;
  documentId: string;
}) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const [sending, setSending] = useState(false);
  const [aiPending, setAiPending] = useState(false);
  const [to, setTo] = useState("");
  const [toOptions, setToOptions] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [defaultCc, setDefaultCc] = useState<string[]>([]);
  const [fromEmail, setFromEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [templateId, setTemplateId] = useState(STANDARD_TEMPLATE);
  const [templateOptions, setTemplateOptions] = useState<TemplateOption[]>([]);
  const [partyName, setPartyName] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [total, setTotal] = useState("");
  const [logoDataUrl, setLogoDataUrl] = useState("");
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const intendedSubjectRef = useRef("");

  function loadDraft() {
    setHydrated(false);
    setTab("edit");
    start(async () => {
      try {
        const draft = await getDocumentEmailDraft(documentType, documentId);
        const plain = stripHtmlToPlain(draft.bodyText);
        setTo(draft.to);
        setToOptions(draft.toOptions);
        setCc(draft.defaultCc);
        setDefaultCc(draft.defaultCc);
        setFromEmail(draft.fromEmail);
        intendedSubjectRef.current = draft.subject;
        setSubject(draft.subject);
        setBodyText(plain);
        setTemplateId(draft.templateId);
        setTemplateOptions(draft.templateOptions);
        setPartyName(draft.partyName);
        setDocumentNumber(draft.documentNumber);
        setTotal(draft.totalFormatted);
        setLogoDataUrl(draft.logoDataUrl);
        setHydrated(true);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("documentEmail.loadFailed"));
        onOpenChange(false);
      }
    });
  }

  /** Switch template: the wording and layout change, the recipients stay as they are. */
  function handleTemplateChange(next: string) {
    if (next === templateId || fieldsDisabled) return;
    start(async () => {
      try {
        const draft = await getDocumentEmailDraft(documentType, documentId, next);
        intendedSubjectRef.current = draft.subject;
        setSubject(draft.subject);
        setBodyText(stripHtmlToPlain(draft.bodyText));
        setTemplateId(draft.templateId);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("documentEmail.loadFailed"));
      }
    });
  }

  const loadOnOpen = useEffectEvent(loadDraft);
  useEffect(() => { if (open) loadOnOpen(); }, [open, documentType, documentId]);

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setHydrated(false);
    }
  }

  function handleSend() {
    if (!isToValueValid(to)) {
      toast.error(t("documentEmail.invalidRecipient"));
      return;
    }
    if (fromEmail.trim() && !isValidEmail(fromEmail.trim())) {
      toast.error(t("documentEmail.invalidFrom"));
      return;
    }
    const badCc = invalidCcEntries(cc);
    if (badCc.length > 0) {
      toast.error(t("documentCc.invalid", { emails: badCc.slice(0, 3).join(", ") }));
      return;
    }
    const html = syncHtmlFromText(bodyText);
    setSending(true);
    start(async () => {
      try {
        const result = await sendDocumentEmailAction({
          documentType,
          documentId,
          to: splitToEntries(to).join(", "),
          ccList: cc,
          fromEmail,
          subject,
          bodyHtml: html,
          bodyText,
          templateId,
        });
        if (result.ok) {
          toast.success(result.message);
          announceDocumentEmailSent(documentType, documentId);
          onOpenChange(false);
        } else {
          toast.error(result.message);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("documentEmail.sendFailed"));
      } finally {
        setSending(false);
      }
    });
  }

  function handleAi() {
    setAiPending(true);
    void enhanceDocumentEmailWithAi(documentType, documentId, templateId)
      .then((draft) => {
        const plain = stripHtmlToPlain(draft.bodyText);
        intendedSubjectRef.current = draft.subject;
        setSubject(draft.subject);
        setBodyText(plain);
        toast.success(t("documentEmail.draftUpdated"));
      })
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : t("documentEmail.aiUnavailable"));
      })
      .finally(() => {
        setAiPending(false);
      });
  }

  function reconcileSubjectAfterToChange(nextTo: string) {
    setSubject((current) =>
      subjectLooksLikeRecipientAutofill(current, nextTo, intendedSubjectRef.current)
        ? intendedSubjectRef.current
        : current,
    );
  }

  function handleToChange(nextTo: string) {
    setTo(nextTo);
    reconcileSubjectAfterToChange(nextTo);
  }

  function handleSubjectChange(nextSubject: string) {
    setSubject(nextSubject);
    const trimmed = nextSubject.trim();
    if (
      trimmed &&
      !subjectLooksLikeRecipientAutofill(trimmed, to, intendedSubjectRef.current)
    ) {
      intendedSubjectRef.current = nextSubject;
    }
  }

  const fieldsDisabled = pending || aiPending;

  // The preview is the email as the recipient gets it, built right here so it appears at once. The logo
  // is the public asset; the sent email carries the same image inline.
  const previewHtml = useMemo(() => {
    if (tab !== "preview") return "";
    if (templateId !== STANDARD_TEMPLATE) {
      return buildLakeCityBillEmailHtml({
        bodyText,
        logoSrc: logoDataUrl,
        preheader: subject,
      });
    }
    return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f2ec;font-family:Arial,Helvetica,sans-serif;"><div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #e6e1d3;border-radius:12px;padding:28px 32px;font-size:15px;line-height:1.65;color:#1f2933;">${bodyText
      .split("\n")
      .map((line) => escapeHtml(line))
      .join("<br />")}</div></body></html>`;
  }, [tab, templateId, bodyText, subject, logoDataUrl]);

  const chip = (active: boolean) =>
    cn(
      "flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl border px-4 text-start text-[13px] font-semibold transition-colors md:min-h-10",
      FOCUS_RING,
      "focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-[var(--color-forest)]",
      active
        ? "border-[var(--color-lime)] bg-[var(--color-lime)] text-[#1d2b24]"
        : "border-white/40 bg-transparent text-[var(--color-on-forest)] hover:bg-white/10",
    );
  const tabButton = (active: boolean) =>
    cn(
      "min-h-9 rounded-full px-4 text-[13px] font-semibold transition-colors",
      FOCUS_RING,
      active ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
    );
  const templateChoices: TemplateOption[] = [
    { id: STANDARD_TEMPLATE, name: t("documentEmail.templateStandard") },
    ...templateOptions,
  ];

  return (
    <>
      {sending ? <JadeedXLoader variant="overlay" messageKey="loading.sendingEmail" /> : null}

      {aiPending ? <JadeedXLoader variant="overlay" messageKey="loading.generatingEmail" /> : null}

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          dir="ltr"
          closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
          className={cn(
            "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(56rem,calc(100vw-2rem))]",
            "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
          )}
        >
          <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
            <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
              <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
              <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">{t("documentEmail.title")}</DialogTitle>
              <DialogDescription className="text-[13px] text-muted-foreground">{t("documentEmail.pdfAttached")}</DialogDescription>
            </header>

            <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
              <div className="flex items-center gap-3">
                <PartyAvatar name={partyName || "—"} className="size-11" />
                <div className="min-w-0">
                  <p className="break-words text-base font-semibold leading-tight">{partyName || "—"}</p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-white/80">{documentNumber}</p>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3.5">
                <span className="text-[13.5px] text-white/85">{t("documentEmail.invoiceTotal")}</span>
                <span className="text-base font-semibold tabular-nums">{total}</span>
              </div>

              {templateOptions.length > 0 ? (
                <div>
                  <p className="mb-2.5 text-[13px] font-semibold">{t("documentEmail.template")}</p>
                  <div className="flex flex-col gap-2" role="radiogroup" aria-label={t("documentEmail.template")}>
                    {templateChoices.map((choice) => {
                      const active = choice.id === templateId;
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={fieldsDisabled || !hydrated}
                          className={chip(active)}
                          onClick={() => handleTemplateChange(choice.id)}
                        >
                          <span className="min-w-0 break-words">{choice.name}</span>
                          {active ? <Check className="size-4 shrink-0" strokeWidth={2.4} aria-hidden="true" /> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="md:mt-auto">
                <button
                  type="button"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-white/40 px-4 text-[14px] font-semibold text-[var(--color-on-forest)] transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-lime)] disabled:opacity-50"
                  disabled={aiPending || pending || !hydrated}
                  onClick={handleAi}
                >
                  {aiPending ? <Spinner className="size-4" /> : <GeminiMark className="size-5 shrink-0" />}
                  {t("documentEmail.refineAi")}
                </button>
              </div>
            </aside>

            <div className="scrollbar-hide min-h-0 overflow-y-auto overscroll-y-contain px-6 py-4 md:col-start-2 md:row-start-2 md:px-8">
              {!hydrated ? <DocumentSendFieldsSkeleton compact /> : (
                <div className="flex flex-col gap-4">
                  <div role="tablist" className="inline-flex w-fit gap-1 rounded-full bg-[var(--color-field)] p-1">
                    <button type="button" role="tab" aria-selected={tab === "edit"} className={tabButton(tab === "edit")} onClick={() => setTab("edit")}>
                      {t("documentEmail.tabEdit")}
                    </button>
                    <button type="button" role="tab" aria-selected={tab === "preview"} className={tabButton(tab === "preview")} onClick={() => setTab("preview")}>
                      {t("documentEmail.tabPreview")}
                    </button>
                  </div>

                  {tab === "preview" ? (
                    <div className="flex flex-col gap-3">
                      <div className="rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px]">
                        <span className="font-semibold text-muted-foreground">{t("documentEmail.subject")}: </span>
                        <span className="font-semibold">{subject}</span>
                      </div>
                      <div className="overflow-hidden rounded-[18px] border border-border bg-[#f4f2ec]">
                        <iframe
                          title={t("documentEmail.tabPreview")}
                          sandbox=""
                          srcDoc={previewHtml}
                          className="block h-[min(52dvh,32rem)] w-full border-0"
                        />
                      </div>
                    </div>
                  ) : (
                    <form
                      className="flex flex-col gap-4"
                      autoComplete="on"
                      onSubmit={(event) => event.preventDefault()}
                    >
                      <Field>
                        <FieldLabel htmlFor="email-to" className="text-[13px] font-semibold">{t("documentEmail.to")}</FieldLabel>
                        <DocumentToField
                          id="email-to"
                          options={toOptions}
                          inputClassName={FIELD}
                          value={to}
                          disabled={fieldsDisabled}
                          onChange={handleToChange}
                          onBlur={() => reconcileSubjectAfterToChange(to)}
                          placeholder={t("documentEmail.toPlaceholder")}
                        />
                      </Field>
                      <DocumentCcField id="email-cc" value={cc} defaultValue={defaultCc} onChange={setCc} disabled={fieldsDisabled} />
                      <Field>
                        <FieldLabel htmlFor="email-from" className="text-[13px] font-semibold">{t("documentEmail.from")}</FieldLabel>
                        <Input
                          id="email-from"
                          name="document-sender-email"
                          type="email"
                          autoComplete="off"
                          inputMode="email"
                          data-ltr
                          className={FIELD}
                          value={fromEmail}
                          disabled={fieldsDisabled}
                          onChange={(e) => setFromEmail(e.target.value)}
                          placeholder={t("documentEmail.fromPlaceholder")}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="email-subject" className="text-[13px] font-semibold">{t("documentEmail.subject")}</FieldLabel>
                        <Input
                          id="email-subject"
                          name="document-email-subject"
                          type="text"
                          autoComplete="off"
                          autoCorrect="off"
                          spellCheck={false}
                          className={FIELD}
                          value={subject}
                          disabled={fieldsDisabled}
                          onChange={(e) => handleSubjectChange(e.target.value)}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="email-body" className="text-[13px] font-semibold">{t("documentEmail.message")}</FieldLabel>
                        <Textarea
                          id="email-body"
                          className="scrollbar-hide min-h-[12rem] w-full resize-y rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] leading-relaxed shadow-none"
                          value={bodyText}
                          disabled={fieldsDisabled}
                          onChange={(e) => setBodyText(e.target.value)}
                        />
                      </Field>
                    </form>
                  )}
                </div>
              )}
            </div>

            <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-[14px] px-5 text-[15px] font-semibold"
                onClick={() => onOpenChange(false)}
                disabled={pending}
              >
                {t("documentEmail.cancel")}
              </Button>
              <Button
                type="button"
                className={cn(FOREST_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
                onClick={handleSend}
                disabled={pending || !to.trim() || aiPending || !hydrated}
              >
                <Send className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
                {t("documentEmail.send")}
              </Button>
            </footer>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export { stripHtmlToPlain, syncHtmlFromText, PANEL_SPRING_CLASS };
