"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/language-provider";
import { EmailSettingsSkeleton } from "@/components/email-center/org/email-settings-skeletons";
import { EMAIL_WORKSPACE_CLASS } from "@/components/email-center/org/workspace-layout";
import type { MessageKey } from "@/lib/i18n/message-keys";

/** In-page error for a failed Email settings load. Retry re-reads the server view. */
export function EmailLoadError() {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (pending) return <EmailSettingsSkeleton />;
  return (
    <div className={EMAIL_WORKSPACE_CLASS}>
      <h1 className="text-xl font-semibold tracking-[-0.02em]">{t("emailOrg.title" as MessageKey)}</h1>
      <section
        role="alert"
        className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5"
      >
        <h2 className="text-base font-medium">{t("emailOrg.loadError.title" as MessageKey)}</h2>
        <p className="text-sm break-words text-muted-foreground">{t("emailOrg.loadError.body" as MessageKey)}</p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 md:min-h-8"
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {t("emailOrg.loadError.retry" as MessageKey)}
        </Button>
      </section>
    </div>
  );
}
