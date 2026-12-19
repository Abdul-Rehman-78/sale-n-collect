"use client";

import type { ReactNode } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppLink as Link } from "@/components/loading/app-link";
import { useLoadingRouter } from "@/components/loading/loading-provider";
import { useI18n } from "@/components/language-provider";

/** Compact pill button for an approval card's action row. */
export function ApprovalGoToInvoiceLink({ href }: { href: string }) {
  const { t } = useI18n();
  return (
    <Link
      href={href}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--color-ink-solid)] px-3 text-sm font-medium text-[var(--color-on-ink)] hover:opacity-90"
    >
      <Send className="size-4" aria-hidden />
      {t("teamAccess.goToInvoice")}
    </Link>
  );
}

export function ApprovalInvoiceNextStep({ href, children }: { href: string; children?: ReactNode }) {
  const router = useLoadingRouter();
  const { t } = useI18n();
  return (
    <section className="erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
      <h2 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">{t("teamAccess.nextStep")}</h2>
      <p className="mb-3 text-sm text-muted-foreground">{t("teamAccess.approvedHelp")}</p>
      <div className="flex flex-col gap-2.5">
        <Button type="button" className="min-h-11 w-full" onClick={() => router.push(href)}><Send />{t("teamAccess.goToInvoice")}</Button>
        {children}
      </div>
    </section>
  );
}
