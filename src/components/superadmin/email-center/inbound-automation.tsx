"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveCompanyAutoReplyAction, saveCompanySyncRulesAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailChipInput, EmailSwitch } from "@/components/email-center/ui";
import { SYNC_LOOKBACK_OPTIONS } from "@/components/email-center/org/view-model";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldLabel } from "@/components/ui/field";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { MAX_SYNC_KEYWORDS } from "./inbound-rules";
import { EMAIL_BUTTON, toastResult } from "./ui";

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Inbound rules for one company, editable by the superadmin: the manual sync lookback and
 * the shared keyword rules. Save writes the same row the company screen reads.
 */
export function InboundRulesEditor({
  tenantId,
  lookbackMinutes,
  keywords,
}: {
  tenantId: string;
  lookbackMinutes: number;
  keywords: string[];
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lookback, setLookback] = useState(String(lookbackMinutes));
  const [draftKeywords, setDraftKeywords] = useState<string[]>(keywords);

  const lookbackOptions = useMemo(
    () => SYNC_LOOKBACK_OPTIONS.map((option) => ({ value: String(option.minutes), label: t(option.labelKey as MessageKey) })),
    [t],
  );
  const dirty = Number(lookback) !== lookbackMinutes || !sameList(draftKeywords, keywords);

  function save() {
    startTransition(async () => {
      const result = await saveCompanySyncRulesAction(tenantId, {
        syncLookbackMinutes: Number(lookback),
        syncKeywords: draftKeywords,
      });
      toastResult(t, result, "emailSuper.org.rules_saved");
      router.refresh();
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Field className="min-w-0 gap-1.5">
        <FieldLabel>{t("emailSuper.org.lookback_label")}</FieldLabel>
        <ErpDropdown
          value={lookback}
          onChange={setLookback}
          options={lookbackOptions}
          aria-label={t("emailSuper.org.lookback_label")}
          size="lg"
          disabled={pending}
          className="w-full sm:max-w-xs"
        />
      </Field>

      <EmailChipInput
        value={draftKeywords}
        onChange={setDraftKeywords}
        label={t("emailSuper.org.keywords_label")}
        removeLabel={t("emailSuper.org.keyword_remove")}
        maxItems={MAX_SYNC_KEYWORDS}
        disabled={pending}
      />

      <div className="flex min-w-0 justify-end">
        <Button type="button" className={EMAIL_BUTTON} disabled={!dirty || pending} onClick={save}>
          {t("emailSuper.org.save_rules")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Auto-reply on first inbound mail. The switch saves on change. Turning it on needs the
 * send and receive routes ready and a verified From identity.
 */
export function AutoReplyEditor({ tenantId, enabled }: { tenantId: string; enabled: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Shows the requested value until the server answers. The stored value comes back with the refresh.
  const [requested, setRequested] = useState<boolean | null>(null);
  const shown = requested ?? enabled;

  function change(next: boolean) {
    setRequested(next);
    startTransition(async () => {
      const result = await saveCompanyAutoReplyAction(tenantId, next);
      if (result.ok) {
        toast.success(t("emailSuper.org.automation_saved"));
      } else {
        toast.error(result.code === "not_ready" ? t("emailSuper.org.auto_reply_blocked") : t("emailSuper.error.failed"));
      }
      setRequested(null);
      router.refresh();
    });
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{t("emailSuper.org.auto_reply_label")}</p>
      </div>
      <EmailSwitch
        checked={shown}
        disabled={pending}
        aria-label={t("emailSuper.org.auto_reply_label")}
        onCheckedChange={change}
      />
    </div>
  );
}
