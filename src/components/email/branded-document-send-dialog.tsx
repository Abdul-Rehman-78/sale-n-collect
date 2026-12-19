"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Mail, MessageSquare } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { announceDocumentEmailSent } from "@/components/email/document-email-events";
import {
  enhanceBrandedDocumentEmailWithAi,
  getBrandedDocumentSendDraft,
  refreshBrandedDocumentSendPreview,
  sendBrandedDocumentEmail,
  sendDocumentWhatsAppAction,
  type BrandedDocumentSendDraftDto,
  type BrandedDocumentSendFooterDraft,
} from "@/actions/branded-document-send";
import { BrandedDocumentSendFooterPanel } from "@/components/email/branded-document-send-footer-panel";
import {
  buildBrandedDocumentEmailClientPayload,
  mintBrandedDocumentSendIdempotencyKey,
  resolveWhatsAppChannelState,
} from "@/components/email/document-send-payloads";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { DocumentCcField, invalidCcEntries } from "@/components/email/document-cc-field";
import { DocumentToField, isToValueValid, splitToEntries } from "@/components/email/document-to-field";
import { FollowUpBodyEditor } from "@/components/email/follow-up-body-editor";
import { WhatsAppChatPreview } from "@/components/superadmin/templates/whatsapp-chat-preview";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { DocumentSendAsideSkeleton, DocumentSendFieldsSkeleton } from "@/components/email/document-send-skeleton";
import { Input } from "@/components/ui/input";
import { ERP_FORM_FIELD, ERP_FORM_FOCUS_RING, ERP_FORM_LABEL, ErpFormDialog, ErpFormField } from "@/components/ui/erp-form-dialog";
import {
  ERP_ASIDE_LABEL,
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideSegments,
  ErpAsideStat,
  ErpAsideStatus,
} from "@/components/ui/erp-dialog-aside";
import { Textarea } from "@/components/ui/textarea";
import { subjectLooksLikeRecipientAutofill } from "@/lib/document-email/recipients";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { parsePkMobile } from "@/lib/phone-pk";
import type { DocumentEmailBrandId } from "@/lib/document-email/followup-shell/theme";
import { plainTextToEmailHtml } from "@/lib/document-email/placeholders";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

type Channel = "email" | "whatsapp";
type BodyMode = "html" | "plain";

const draftInflight = new Map<string, Promise<BrandedDocumentSendDraftDto>>();

function footerToInput(footer: BrandedDocumentSendFooterDraft) {
  return {
    name: footer.name,
    ntn: footer.ntn,
    strn: footer.strn || undefined,
    address: footer.address,
    province: footer.province,
    phone: footer.phone,
    landline: footer.landline || undefined,
    logoDataUrl: footer.logoDataUrl,
  };
}

export function BrandedDocumentSendDialog({
  open,
  onOpenChange,
  documentType,
  documentId,
  clientIdempotencyKey,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentType: string;
  documentId: string;
  clientIdempotencyKey: string;
}) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const [sendChannel, setSendChannel] = useState<"email" | "whatsapp" | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiFullScreen, setAiFullScreen] = useState(false);
  const [channel, setChannel] = useState<Channel>("email");
  const [bodyMode, setBodyMode] = useState<BodyMode>("html");
  const [draftMeta, setDraftMeta] = useState<BrandedDocumentSendDraftDto | null>(null);

  const [to, setTo] = useState("");
  const [toOptions, setToOptions] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [middleHtml, setMiddleHtml] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewKey, setPreviewKey] = useState("");
  const [plainBody, setPlainBody] = useState("");
  const [footer, setFooter] = useState<BrandedDocumentSendFooterDraft | null>(null);
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [emailBrand, setEmailBrand] = useState<DocumentEmailBrandId>("jadeedx");

  const brandRef = useRef(emailBrand);
  const footerDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subjectRef = useRef(subject);
  const intendedSubjectRef = useRef("");
  const middleRef = useRef(middleHtml);
  const onOpenChangeRef = useRef(onOpenChange);
  const tRef = useRef(t);
  /** Footer object returned by the draft. Preview refresh skips this value. */
  const appliedFooterRef = useRef<BrandedDocumentSendFooterDraft | null>(null);

  useEffect(() => {
    brandRef.current = emailBrand;
    subjectRef.current = subject;
    middleRef.current = middleHtml;
    onOpenChangeRef.current = onOpenChange;
    tRef.current = t;
  });

  const whatsappState = useMemo(() => {
    if (!draftMeta) {
      return resolveWhatsAppChannelState({
        typeAllowed: false,
        grantEnabled: false,
        templateApproved: false,
      });
    }
    return resolveWhatsAppChannelState({
      typeAllowed: draftMeta.whatsapp.typeAllowed,
      grantEnabled: draftMeta.whatsapp.grantEnabled,
      templateApproved: draftMeta.whatsapp.templateApproved,
    });
  }, [draftMeta]);

  const whatsappPhoneValid = useMemo(() => {
    const parsed = parsePkMobile(whatsappPhone);
    return parsed.ok === true && parsed.blank === false && Boolean(parsed.e164);
  }, [whatsappPhone]);

  /** Full-page overlay for sending and AI refinement only. Opening the dialog shows a skeleton instead. */
  function setBusy(next: boolean) {
    setLoading(next);
  }

  const rebuildPreview = useCallback(
    async (
      subjectValue: string,
      middle: string,
      footerValue: BrandedDocumentSendFooterDraft,
      brand: DocumentEmailBrandId = brandRef.current,
    ) => {
      const result = await refreshBrandedDocumentSendPreview({
        documentType,
        documentId,
        subject: subjectValue,
        middleHtml: middle,
        footer: footerToInput(footerValue),
        emailBrand: brand,
      });
      setPreviewHtml(result.previewHtml);
      setPreviewKey(`${Date.now()}-${result.previewHtml.slice(0, 32)}`);
    },
    [documentType, documentId],
  );

  useEffect(() => {
    if (!open) {
      setBusy(false);
      return;
    }
    let cancelled = false;
    const requestKey = `${documentType}\0${documentId}`;
    appliedFooterRef.current = null;
    setDraftMeta(null);
    setFooter(null);
    let pending = draftInflight.get(requestKey);
    if (!pending) {
      pending = getBrandedDocumentSendDraft(documentType, documentId);
      draftInflight.set(requestKey, pending);
      void pending.finally(() => {
        if (draftInflight.get(requestKey) === pending) draftInflight.delete(requestKey);
      });
    }
    void pending
      .then((draft) => {
        if (cancelled) return;
        appliedFooterRef.current = draft.footer;
        setDraftMeta(draft);
        setTo(draft.to);
        setToOptions(draft.toOptions);
        setCc(draft.defaultCc);
        intendedSubjectRef.current = draft.subject;
        setSubject(draft.subject);
        setMiddleHtml(draft.middleHtml);
        setPreviewHtml(draft.previewHtml);
        setPreviewKey(draft.previewHtml.slice(0, 48));
        setPlainBody(draft.plainBody);
        setFooter(draft.footer);
        setWhatsappPhone(
          draft.whatsapp.phone.trim()
            ? formatPhoneInputAsYouType(draft.whatsapp.phone)
            : "",
        );
        setEmailBrand(draft.emailBrand);
        setBodyMode("html");
        setChannel("email");
      })
      .catch((e) => {
        if (cancelled) return;
        toast.error(e instanceof Error ? e.message : tRef.current("brandedDocumentSend.loadFailed"));
        onOpenChangeRef.current(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, documentType, documentId]);

  useEffect(() => {
    if (!open || !footer || bodyMode !== "html") return;
    if (footer === appliedFooterRef.current) return;
    if (footerDebounceRef.current) clearTimeout(footerDebounceRef.current);
    footerDebounceRef.current = setTimeout(() => {
      void rebuildPreview(subjectRef.current, middleRef.current, footer).catch((e) => {
        toast.error(e instanceof Error ? e.message : tRef.current("brandedDocumentSend.previewFailed"));
      });
    }, 500);
    return () => {
      if (footerDebounceRef.current) clearTimeout(footerDebounceRef.current);
    };
  }, [footer, open, bodyMode, rebuildPreview]);

  function switchBodyMode(next: BodyMode) {
    if (next === bodyMode) return;
    if (next === "plain") {
      setPlainBody(
        middleHtml
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<[^>]+>/g, "")
          .trim() || plainBody,
      );
      setBodyMode("plain");
      return;
    }
    const html = plainBody.trim() ? plainTextToEmailHtml(plainBody) : middleHtml;
    setMiddleHtml(html);
    setBodyMode("html");
    if (footer) {
      void rebuildPreview(subject, html, footer);
    }
  }

  function handleAi() {
    setAiFullScreen(true);
    void enhanceBrandedDocumentEmailWithAi(documentType, documentId, subject, middleHtml)
      .then(async (result) => {
        intendedSubjectRef.current = result.subject;
        setSubject(result.subject);
        setMiddleHtml(result.middleHtml);
        if (footer) {
          await rebuildPreview(result.subject, result.middleHtml, footer);
        }
        toast.success(t("brandedDocumentSend.aiUpdated"));
      })
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : t("brandedDocumentSend.aiFailed"));
      })
      .finally(() => setAiFullScreen(false));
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

  function handleToBlur() {
    reconcileSubjectAfterToChange(to);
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

  function handleSendEmail() {
    if (!footer) return;
    if (!isToValueValid(to)) {
      toast.error(t("brandedDocumentSend.invalidEmail"));
      return;
    }
    const badCc = invalidCcEntries(cc);
    if (badCc.length > 0) {
      toast.error(t("documentCc.invalid", { emails: badCc.slice(0, 3).join(", ") }));
      return;
    }
    const payload = buildBrandedDocumentEmailClientPayload({
      documentType,
      documentId,
      clientIdempotencyKey,
      mode: bodyMode,
      to: splitToEntries(to).join(", "),
      cc,
      subject,
      middleHtml,
      bodyText: plainBody,
      footer: footerToInput(footer),
      emailBrand,
    });

    setSendChannel("email");
    setBusy(true);
    start(async () => {
      try {
        const result = await sendBrandedDocumentEmail(payload);
        if (result.ok) {
          toast.success(result.message);
          announceDocumentEmailSent(documentType, documentId);
          onOpenChange(false);
        } else {
          toast.error(result.message);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("brandedDocumentSend.sendFailed"));
      } finally {
        setBusy(false);
        setSendChannel(null);
      }
    });
  }

  function handleSendWhatsApp() {
    if (whatsappState.disabled) return;
    setSendChannel("whatsapp");
    setBusy(true);
    start(async () => {
      try {
        const result = await sendDocumentWhatsAppAction({
          documentType,
          documentId,
          clientIdempotencyKey,
          phone: whatsappPhone.trim(),
        });
        if (result.ok) {
          toast.success(result.message);
          onOpenChange(false);
        } else {
          toast.error(result.message);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("brandedDocumentSend.sendFailed"));
      } finally {
        setBusy(false);
        setSendChannel(null);
      }
    });
  }

  const fieldsDisabled = pending || loading || !footer;

  return (
    <>
      {aiFullScreen ? (
        <JadeedXLoader variant="overlay" message={t("brandedDocumentSend.aiLoading")} />
      ) : null}
      {loading ? (
        <JadeedXLoader variant="overlay" messageKey={sendChannel === "whatsapp" ? "loading.sendingWhatsApp" : sendChannel === "email" ? "loading.sendingEmail" : "loading.preparingEmail"} />
      ) : null}

      <ErpFormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={t("brandedDocumentSend.title")}
        size="lg"
        busy={pending}
        submitIcon={channel === "email" ? <Mail className="size-[18px]" aria-hidden /> : <MessageSquare className="size-[18px]" aria-hidden />}
        submitLabel={channel === "email" ? t("brandedDocumentSend.sendEmail") : t("brandedDocumentSend.sendWhatsApp")}
        busyLabel={t("brandedDocumentSend.sending")}
        cancelLabel={t("brandedDocumentSend.cancel")}
        submitDisabled={
          channel === "email"
            ? !to.trim() || fieldsDisabled
            : whatsappState.disabled || !whatsappPhoneValid || fieldsDisabled
        }
        onSubmit={channel === "email" ? handleSendEmail : handleSendWhatsApp}
        aside={
          !draftMeta ? (
            <DocumentSendAsideSkeleton />
          ) : (
          <>
            <ErpAsideIdentity
              name={draftMeta?.partyName || ""}
              phone={whatsappPhone}
              sub={[draftMeta?.whatsapp.typeLabel, draftMeta?.documentNumber].filter(Boolean).join(" · ") || undefined}
            />
            <div>
              <span className={ERP_ASIDE_LABEL}>{t("brandedDocumentSend.channelLabel")}</span>
              <ErpAsideSegments
                label={t("brandedDocumentSend.channelLabel")}
                value={channel}
                onChange={setChannel}
                options={[
                  { value: "email", label: <><Mail className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />{t("brandedDocumentSend.channelEmail")}</> },
                  {
                    value: "whatsapp",
                    label: <><MessageSquare className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />{t("brandedDocumentSend.channelWhatsApp")}</>,
                    disabled: whatsappState.disabled,
                    title: whatsappState.reasonKey ? t(whatsappState.reasonKey) : undefined,
                  },
                ]}
              />
              {draftMeta && whatsappState.disabled && whatsappState.reasonKey ? (
                <div className="mt-3"><ErpAsideStatus tone="part">{t(whatsappState.reasonKey)}</ErpAsideStatus></div>
              ) : null}
            </div>
            {channel === "email" ? <AsideAddresses label={t("brandedDocumentSend.to")} list={splitToEntries(to)} /> : <ErpAsideStat label={t("brandedDocumentSend.whatsappPhone")} value={whatsappPhone || "—"} />}
            {channel === "email" && cc.length > 0 ? <AsideAddresses label={t("documentCc.label")} list={cc} /> : null}
            {channel === "email" ? (
              <ErpAsideFooter>
                <button
                  type="button"
                  disabled={fieldsDisabled || aiFullScreen}
                  onClick={handleAi}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#E1E1F0] bg-card bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.14),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.10),transparent_60%)] px-4 text-[15px] leading-none font-semibold shadow-xs transition hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-lime)] disabled:opacity-50 dark:border-border/80"
                >
                  {aiFullScreen ? <Spinner className="size-4" /> : <GeminiMark className="size-5 shrink-0" />}
                  <span className="bg-gradient-to-r from-[#2F5BE0] to-[#7B4FD6] bg-clip-text text-transparent dark:from-[#8FB0FF] dark:to-[#B79CFF]">{t("brandedDocumentSend.refineAi")}</span>
                </button>
              </ErpAsideFooter>
            ) : null}
          </>
          )
        }
      >
        {!draftMeta ? (
          <DocumentSendFieldsSkeleton />
        ) : channel === "email" ? (
          <form className="flex flex-col gap-4" autoComplete="on" onSubmit={(event) => event.preventDefault()}>
            {draftMeta && draftMeta.emailBrands.length > 1 ? (
              <ErpFormField label={t("brandedDocumentSend.emailTemplate")} htmlFor="branded-email-template">
                <select
                  id="branded-email-template"
                  className={ERP_FORM_FIELD}
                  value={emailBrand}
                  disabled={fieldsDisabled}
                  onChange={(e) => {
                    const next = e.target.value as DocumentEmailBrandId;
                    setEmailBrand(next);
                    if (footer && bodyMode === "html") {
                      void rebuildPreview(subject, middleHtml, footer, next).catch((err) => {
                        toast.error(err instanceof Error ? err.message : t("brandedDocumentSend.previewFailed"));
                      });
                    }
                  }}
                >
                  {draftMeta.emailBrands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.label}
                    </option>
                  ))}
                </select>
              </ErpFormField>
            ) : null}
            <ErpFormField label={t("brandedDocumentSend.to")} htmlFor="branded-email-to">
              <DocumentToField
                id="branded-email-to"
                options={toOptions}
                inputClassName={ERP_FORM_FIELD}
                value={to}
                disabled={fieldsDisabled}
                onChange={handleToChange}
                onBlur={handleToBlur}
              />
            </ErpFormField>
            <DocumentCcField
              id="branded-email-cc"
              value={cc}
              defaultValue={draftMeta?.defaultCc ?? []}
              onChange={setCc}
              disabled={fieldsDisabled}
            />
            <ErpFormField label={t("brandedDocumentSend.subject")} htmlFor="branded-email-subject">
              <Input
                id="branded-email-subject"
                name="document-email-subject"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className={ERP_FORM_FIELD}
                value={subject}
                disabled={fieldsDisabled}
                onChange={(e) => handleSubjectChange(e.target.value)}
              />
            </ErpFormField>
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className={cn(ERP_FORM_LABEL, "mb-0")}>{t("brandedDocumentSend.message")}</span>
                <div role="group" className="flex gap-1 rounded-full bg-[var(--color-field)] p-1">
                  {(["html", "plain"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={bodyMode === mode}
                      className={cn(
                        "min-h-9 rounded-full px-3.5 text-xs font-semibold transition-colors",
                        ERP_FORM_FOCUS_RING,
                        bodyMode === mode ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                      )}
                      onClick={() => switchBodyMode(mode)}
                      disabled={fieldsDisabled}
                    >
                      {mode === "html" ? t("brandedDocumentSend.modeHtml") : t("brandedDocumentSend.modePlain")}
                    </button>
                  ))}
                </div>
              </div>
              {bodyMode === "html" ? (
                <FollowUpBodyEditor
                  htmlBody={middleHtml}
                  previewHtml={previewHtml}
                  documentKey={previewKey}
                  onHtmlBodyChange={setMiddleHtml}
                  disabled={fieldsDisabled}
                  iframeTitle={t("brandedDocumentSend.message")}
                  ariaLabel={t("brandedDocumentSend.message")}
                />
              ) : (
                <Textarea
                  className="scrollbar-hide min-h-40 resize-none rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] leading-relaxed shadow-none"
                  value={plainBody}
                  disabled={fieldsDisabled}
                  onChange={(e) => setPlainBody(e.target.value)}
                />
              )}
            </div>
            {footer ? (
              <BrandedDocumentSendFooterPanel footer={footer} disabled={fieldsDisabled} onChange={setFooter} />
            ) : null}
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <ErpFormField label={t("brandedDocumentSend.whatsappPhone")} htmlFor="branded-whatsapp-phone">
              <Input
                id="branded-whatsapp-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={whatsappPhone}
                disabled={fieldsDisabled}
                data-ltr
                className={cn(ERP_FORM_FIELD, "tabular-nums")}
                placeholder={t("brandedDocumentSend.whatsappPhonePlaceholder")}
                onChange={(e) => setWhatsappPhone(formatPhoneInputAsYouType(e.target.value))}
              />
              {whatsappPhone.trim() && !whatsappPhoneValid ? (
                <p className="mt-1.5 text-xs text-destructive">{t("brandedDocumentSend.whatsappPhoneInvalid")}</p>
              ) : null}
            </ErpFormField>
            {draftMeta ? (
              <>
                <WhatsAppChatPreview
                  bodyText={draftMeta.whatsapp.previewBody}
                  buttons={[]}
                  documentFileName={
                    draftMeta.documentNumber
                      ? `${draftMeta.documentNumber.replace(/[^\w.-]+/g, "_")}.pdf`
                      : undefined
                  }
                />
                <p className="text-xs text-muted-foreground">{t("brandedDocumentSend.whatsappPdfHeader")}</p>
              </>
            ) : null}
          </div>
        )}
      </ErpFormDialog>
    </>
  );
}

export { mintBrandedDocumentSendIdempotencyKey };

/** Aside card for email addresses: one row when there is a single address, otherwise a row per address. */
function AsideAddresses({ label, list }: { label: string; list: readonly string[] }) {
  if (list.length <= 1) return <ErpAsideStat label={label} value={list[0] ?? "—"} />;
  return (
    <div className="rounded-2xl bg-white/10 px-4 py-3.5">
      <span className="text-[13.5px] text-white/85">{label}</span>
      <ul className="mt-2 flex flex-col gap-1.5" dir="ltr">
        {list.map((address) => (
          <li key={address} className="truncate text-[15px] font-semibold">
            {address}
          </li>
        ))}
      </ul>
    </div>
  );
}
