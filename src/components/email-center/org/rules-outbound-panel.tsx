"use client";

import Link from "next/link";
import { useId } from "react";
import { ArrowUpRight, Lock, Mail, PenLine, Users } from "lucide-react";

import { Textarea } from "@/components/ui/textarea";

import { Pill, useTr } from "./org-primitives";
import { RULES_FIELD, RULES_INPUT, RULES_LABEL, RulesCard, RulesChipField } from "./rules-ui";

export type SenderDraft = {
  senderName: string;
  senderEmail: string;
  replyTo: string;
  sameReply: boolean;
  cc: string[];
  bcc: string[];
  signature: string;
};

const MAX_CHIPS = 20;
const BANK_TOKEN = "{{bank_details}}";

/** Outbound cards: Sender, Always copy, Email footer. Controlled by the Rules form. */
export function RulesOutboundPanel({
  draft,
  onChange,
  readOnly,
  fromVerified,
  bankDetails,
}: {
  draft: SenderDraft;
  onChange: (patch: Partial<SenderDraft>) => void;
  readOnly: boolean;
  fromVerified: boolean;
  bankDetails: string;
}) {
  const t = useTr();
  const id = useId();
  const bank = bankDetails.trim();
  const replyValue = draft.sameReply ? draft.senderEmail : draft.replyTo;

  return (
    <>
      <RulesCard icon={Mail} title={t("emailOrg.rules2.sender.title")}>
        <div className="grid min-w-0 gap-4 [grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))]">
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor={`${id}-name`} className={RULES_LABEL}>
              {t("emailOrg.sender.senderName")}
            </label>
            <div className={`${RULES_FIELD} flex h-12 items-center px-4`}>
              <input
                id={`${id}-name`}
                value={draft.senderName}
                disabled={readOnly}
                placeholder={t("emailOrg.rules2.sender.namePlaceholder")}
                onChange={(event) => onChange({ senderName: event.target.value })}
                className={RULES_INPUT}
              />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor={`${id}-from`} className={RULES_LABEL}>
              {t("emailOrg.sender.senderEmail")}
            </label>
            <div className={`${RULES_FIELD} flex h-12 items-center gap-2 ps-4 pe-2.5`}>
              <input
                id={`${id}-from`}
                type="email"
                inputMode="email"
                value={draft.senderEmail}
                disabled={readOnly}
                onChange={(event) => onChange({ senderEmail: event.target.value })}
                className={RULES_INPUT}
              />
              {fromVerified ? (
<span className="shrink-0">
                  <Pill tone="active">{t("emailOrg.rules2.sender.verified")}</Pill>
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-2 [grid-column:1/-1]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={`${id}-reply`} className={RULES_LABEL}>
                {t("emailOrg.sender.replyTo")}
              </label>
              <label className="inline-flex min-h-7 cursor-pointer items-center gap-2 text-[13px] text-foreground/80">
                <input
                  type="checkbox"
                  checked={draft.sameReply}
                  disabled={readOnly}
                  onChange={(event) =>
                    onChange({ sameReply: event.target.checked, replyTo: draft.replyTo || draft.senderEmail })
                  }
                  className="size-[18px] accent-[var(--color-forest)]"
                />
                {t("emailOrg.rules2.sender.sameAsFrom")}
              </label>
            </div>
            <div className={`${RULES_FIELD} flex h-12 items-center px-4 ${draft.sameReply ? "opacity-60" : ""}`}>
              <input
                id={`${id}-reply`}
                type="email"
                inputMode="email"
                value={replyValue}
                disabled={readOnly || draft.sameReply}
                onChange={(event) => onChange({ replyTo: event.target.value })}
                className={RULES_INPUT}
              />
            </div>
          </div>
        </div>
      </RulesCard>

      <RulesCard icon={Users} title={t("emailOrg.rules2.copy.title")}>
        <div className="grid min-w-0 gap-5 [grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))]">
          <RulesChipField
            id={`${id}-cc`}
            label={t("emailOrg.sender.defaultCc")}
            value={draft.cc}
            onChange={(cc) => onChange({ cc })}
            max={MAX_CHIPS}
            validate="email"
            placeholder={t("emailOrg.rules2.copy.add")}
            hint={t("emailOrg.rules2.copy.ccHint")}
            disabled={readOnly}
          />
          <RulesChipField
            id={`${id}-bcc`}
            label={t("emailOrg.sender.defaultBcc")}
            value={draft.bcc}
            onChange={(bcc) => onChange({ bcc })}
            max={MAX_CHIPS}
            validate="email"
            placeholder={t("emailOrg.rules2.copy.add")}
            hint={t("emailOrg.rules2.copy.bccHint")}
            disabled={readOnly}
          />
        </div>
      </RulesCard>

      <RulesCard icon={PenLine} title={t("emailOrg.rules2.footer.title")}>
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor={`${id}-sig`} className={RULES_LABEL}>
            {t("emailOrg.sender.signature")}
          </label>
          <div className={`${RULES_FIELD} px-4 py-3`}>
            <Textarea
              id={`${id}-sig`}
              value={draft.signature}
              disabled={readOnly}
              rows={4}
              onChange={(event) => onChange({ signature: event.target.value })}
              className="min-h-0 w-full resize-y border-0 bg-transparent p-0 text-sm leading-6 shadow-none focus-visible:ring-0"
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`${RULES_LABEL} inline-flex items-center gap-2`}>
              {t("company.bankDetails")}
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                <Lock className="size-3" aria-hidden />
                {t("emailOrg.rules2.bank.synced")}
              </span>
            </span>
            <Link
              href="/settings/company#bank-details"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--color-forest)] underline-offset-2 hover:underline dark:text-[var(--color-lime)]"
            >
              {t("emailOrg.rules2.bank.edit")}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <div
            dir="ltr"
            className="min-w-0 whitespace-pre-line break-words rounded-xl border border-dashed border-[var(--color-border-subtle)] px-4 py-3.5 text-sm leading-relaxed [overflow-wrap:anywhere]"
          >
            {bank || <span className="text-muted-foreground">{t("emailOrg.rules2.bank.empty")}</span>}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("emailOrg.rules2.bank.token", { token: BANK_TOKEN })}
          </p>
        </div>
      </RulesCard>
    </>
  );
}
