"use client";

import { useI18n } from "@/components/language-provider";
import { EmailStatusBadge } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { SectionCard, EMAIL_BUTTON } from "@/components/superadmin/email-center/ui";
import type { QuotaPolicyView } from "@/components/superadmin/email-center/quota-form";
import type { QuotaLaneView, QuotaUsageView } from "@/components/superadmin/email-center/view-types";
import type { CapacityState } from "@/lib/email-center/quota/policy";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";

function barTone(warning: CapacityState): string {
  switch (warning) {
    case "blocked":
      return "bg-destructive";
    case "warning90":
      return "bg-[var(--color-warning-ink)]";
    case "warning80":
      return "bg-[var(--color-warning-soft)]";
    case "unknown":
      return "bg-muted-foreground/40";
    case "ok":
      return "bg-[var(--color-forest)]";
  }
}

function modeKey(mode: QuotaPolicyView["mode"]): MessageKey {
  switch (mode) {
    case "off":
      return "emailSuper.quota.mode.off";
    case "observe":
      return "emailSuper.quota.mode.observe";
    case "enforce":
      return "emailSuper.quota.mode.enforce";
  }
}

/** One lane: its name, the committed count against its limit, and a bar. */
function LaneSummary({
  label,
  lane,
  unlimitedLabel,
  countLabel,
}: {
  label: string;
  lane: QuotaLaneView;
  unlimitedLabel: string;
  countLabel: (committed: number, limit: number) => string;
}) {
  const committed = lane.used + lane.reserved;
  const percent = lane.limit && lane.limit > 0 ? Math.min(100, Math.round((committed / lane.limit) * 100)) : 0;
  const unlimited = lane.unlimited || lane.limit === null;
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 items-center justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-medium">{label}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {unlimited ? unlimitedLabel : countLabel(committed, lane.limit ?? 0)}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-field)]" role="presentation">
        <div
          className={cn("h-full rounded-full transition-[width]", barTone(lane.warning))}
          style={{ width: unlimited ? "0%" : `${percent}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Today's usage for one organization: the summary line, the conversation and outreach
 * lanes, the pooled total, and the reset time. The idle card and the policy editor both
 * render this, so they always show the same numbers.
 */
export function EmailAllowanceUsageBody({ usage, stacked = false }: { usage: QuotaUsageView; stacked?: boolean }) {
  const { t } = useI18n();
  const resets = new Date(usage.resetsAt).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: usage.timezone,
  });
  const manualCommitted = usage.manual.used + usage.manual.reserved;
  const automationCommitted = usage.automation.used + usage.automation.reserved;
  /** In merged mode the two lanes share one pool, so the summary and bar show only the pool. */
  const pooled = usage.pool === "merged" ? usage.pooled : null;
  const pooledCommitted = pooled ? pooled.used + pooled.reserved : 0;
  const laneSummary = [
    usage.manual.unlimited || usage.manual.limit === null
      ? t("emailSuper.allowance.summary_unlimited", { lane: t("emailSuper.allowance.conversation") })
      : t("emailSuper.allowance.summary", {
          used: manualCommitted,
          limit: usage.manual.limit,
          lane: t("emailSuper.allowance.conversation"),
        }),
    usage.automation.unlimited || usage.automation.limit === null
      ? t("emailSuper.allowance.summary_unlimited", { lane: t("emailSuper.allowance.outreach") })
      : t("emailSuper.allowance.summary", {
          used: automationCommitted,
          limit: usage.automation.limit,
          lane: t("emailSuper.allowance.outreach"),
        }),
  ].join(" · ");
  const summary = pooled
    ? pooled.unlimited || pooled.limit === null
      ? t("emailSuper.allowance.summary_unlimited", { lane: t("emailSuper.allowance.combined") })
      : t("emailSuper.allowance.summary_combined", { used: pooledCommitted, limit: pooled.limit })
    : laneSummary;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="break-words text-sm font-medium tabular-nums text-foreground">{summary}</p>
      {pooled ? (
        <LaneSummary
          label={t("emailSuper.allowance.combined")}
          lane={pooled}
          unlimitedLabel={t("emailSuper.allowance.unlimited")}
          countLabel={(committed, limit) => t("emailSuper.allowance.used_of", { used: committed, limit })}
        />
      ) : (
        <div className={cn("grid min-w-0 gap-4", !stacked && "md:grid-cols-2")}>
          <LaneSummary
            label={t("emailSuper.allowance.conversation")}
            lane={usage.manual}
            unlimitedLabel={t("emailSuper.allowance.unlimited")}
            countLabel={(committed, limit) => t("emailSuper.allowance.used_of", { used: committed, limit })}
          />
          <LaneSummary
            label={t("emailSuper.allowance.outreach")}
            lane={usage.automation}
            unlimitedLabel={t("emailSuper.allowance.unlimited")}
            countLabel={(committed, limit) => t("emailSuper.allowance.used_of", { used: committed, limit })}
          />
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {t("emailSuper.allowance.resets", { time: resets, timezone: usage.timezone, reserve: usage.reservePercent })}
      </p>
    </div>
  );
}

/**
 * Email allowance for one organization, idle state: enforcement badge, today's usage,
 * and the Edit policy action. Editing replaces this card with the policy editor.
 */
export function SuperadminEmailAllowanceCard({
  usage,
  policy,
  onEdit,
}: {
  usage: QuotaUsageView;
  policy: QuotaPolicyView;
  onEdit: () => void;
}) {
  const { t } = useI18n();
  const tone = policy.mode === "enforce" ? (policy.confirmed ? "active" : "warning") : policy.mode === "observe" ? "pending" : "neutral";

  return (
    <SectionCard
      id="email-allowance"
      title={t("emailSuper.allowance.title")}
      description={t("emailSuper.allowance.description")}
      badge={<EmailStatusBadge tone={tone} label={t(modeKey(usage.mode))} />}
      action={
        <Button type="button" variant="outline" className={EMAIL_BUTTON} onClick={onEdit}>
          {t("emailSuper.allowance.edit_policy")}
        </Button>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <EmailAllowanceUsageBody usage={usage} />
        {policy.confirmed || policy.mode !== "enforce" ? null : (
          <p className="text-sm text-destructive">{t("emailSuper.limits.unconfirmed_enforce")}</p>
        )}
        {policy.pendingTimezone ? (
          <p className="text-xs text-muted-foreground">
            {t("emailSuper.allowance.pending_timezone", { timezone: policy.pendingTimezone })}
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}
