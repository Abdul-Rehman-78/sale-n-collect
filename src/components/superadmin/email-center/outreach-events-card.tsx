"use client";

import { toast } from "sonner";
import { useI18n } from "@/components/language-provider";
import { EmailStatusBadge } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { EMAIL_BUTTON, SectionCard } from "./ui";

/**
 * Outreach delivery events (reference 2.5). Shows the Resend Sending webhook URL with a
 * Copy control. The URL is built on the server from the app's public origin.
 */
export function OutreachEventsCard({ id, url, secretSaved }: { id: string; url: string; secretSaved: boolean }) {
  const { t } = useI18n();

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("emailSuper.receiving.copied"));
    } catch {
      toast.error(t("emailSuper.receiving.copy_failed"));
    }
  }

  return (
    <SectionCard
      id={id}
      title={t("emailSuper.org.outreach_title")}
      badge={
        <EmailStatusBadge
          tone={secretSaved ? "active" : "warning"}
          label={secretSaved ? t("emailSuper.org.secret_saved") : t("emailSuper.org.secret_missing")}
        />
      }
    >
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <code className="min-w-0 flex-1 break-all rounded-xl bg-card px-3 py-2 text-sm">{url}</code>
        <Button type="button" variant="outline" className={EMAIL_BUTTON} onClick={copyUrl}>
          {t("emailSuper.outreach.copy")}
        </Button>
      </div>
    </SectionCard>
  );
}
