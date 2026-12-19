"use client";

import { EyeOff } from "lucide-react";

import { useTr } from "./org-primitives";
import type { SenderDraft } from "./rules-outbound-panel";

/** Sticky sample email that mirrors the Outbound draft. Nothing is sent from here. */
export function RulesPreview({ draft, bankDetails }: { draft: SenderDraft; bankDetails: string }) {
  const t = useTr();
  const name = draft.senderName.trim() || draft.senderEmail;
  const reply = draft.sameReply ? draft.senderEmail : draft.replyTo;
  const dash = "—";
  return (
    <aside className="min-w-0 space-y-3.5 rounded-[var(--radius-card)] bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{t("emailOrg.rules2.preview.title")}</h2>
        <span className="rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
          {t("emailOrg.rules2.preview.sample")}
        </span>
      </div>
      <div className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)]">
        <dl className="grid grid-cols-[3.9rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 border-b border-[var(--color-border-subtle)] bg-[var(--color-field)]/60 p-4 text-[12.5px] leading-snug">
          <dt className="text-muted-foreground">{t("emailOrg.rules2.preview.from")}</dt>
          <dd className="[overflow-wrap:anywhere]">
            <b className="font-semibold">{name || dash}</b> &lt;{draft.senderEmail || dash}&gt;
          </dd>
          <dt className="text-muted-foreground">{t("emailOrg.rules2.preview.to")}</dt>
          <dd>customer@example.com</dd>
          <dt className="text-muted-foreground">CC</dt>
          <dd className="[overflow-wrap:anywhere]">{draft.cc.length ? draft.cc.join(", ") : dash}</dd>
          <dt className="text-muted-foreground">BCC</dt>
          <dd className="[overflow-wrap:anywhere]">
            {draft.bcc.length ? draft.bcc.join(", ") : dash}{" "}
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11.5px] text-muted-foreground">
              <EyeOff className="size-3" aria-hidden />
              {t("emailOrg.rules2.preview.hidden")}
            </span>
          </dd>
          <dt className="text-muted-foreground">{t("emailOrg.sender.replyTo")}</dt>
          <dd className="[overflow-wrap:anywhere]">{reply || dash}</dd>
        </dl>
        <div className="space-y-3.5 p-4">
          <p className="text-sm font-semibold [overflow-wrap:anywhere]">{t("emailOrg.rules2.preview.subject", { name: name || dash })}</p>
          <div className="space-y-2" aria-hidden>
            <i className="block h-2 w-[92%] rounded bg-[var(--color-field)]" />
            <i className="block h-2 w-[78%] rounded bg-[var(--color-field)]" />
            <i className="block h-2 w-[55%] rounded bg-[var(--color-field)]" />
          </div>
          <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-3.5">
            {draft.signature.trim() ? (
              <p className="whitespace-pre-line text-[13px] leading-relaxed [overflow-wrap:anywhere]">{draft.signature}</p>
            ) : (
              <p className="text-[12.5px] italic text-muted-foreground">{t("emailOrg.rules2.preview.noSig")}</p>
            )}
            {bankDetails.trim() ? (
              <div className="whitespace-pre-line rounded-lg bg-[var(--color-field)] px-3 py-2.5 text-xs leading-relaxed [overflow-wrap:anywhere]">
                <b className="mb-0.5 block font-semibold">{t("company.bankDetails")}</b>
                {bankDetails.trim()}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("emailOrg.rules2.preview.note")}</p>
    </aside>
  );
}
