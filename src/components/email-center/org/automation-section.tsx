"use client";

import { useState } from "react";
import { CornerUpLeft } from "lucide-react";

import { saveAutoReplyAction } from "@/actions/email-center/org";
import { EmailSwitch } from "@/components/email-center/ui";

import { InlineNotice, Pill, useEmailAction, useTr } from "./org-primitives";
import { RulesCard } from "./rules-ui";
import { autoReplyLock, deriveFlowReadiness, managedFlags, type OrgEmailView } from "./view-model";

/**
 * Auto-reply on first inbound email. Locked until send, receive and a verified From
 * identity are ready (shown as three checks), and always locked when Superadmin manages email.
 */
export function AutomationSection({ view }: { view: OrgEmailView }) {
  const t = useTr();
  const { run, loader, busy } = useEmailAction();
  const flags = managedFlags({ managementMode: view.managementMode, canWrite: view.canWrite, canSend: view.canSend });
  const flow = deriveFlowReadiness(view);
  const lock = autoReplyLock({
    managedBySuperadmin: flags.autoReplyManagedBySuperadmin,
    sendReady: flow.sendReady,
    receiveReady: flow.receiveReady,
    fromVerified: flow.fromVerified,
  });
  const [enabled, setEnabled] = useState(view.autoReplyEnabled);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    const result = await run(() => saveAutoReplyAction({ enabled: next }), { silent: true });
    if (result.ok) {
      setEnabled(next);
      setError(null);
    } else {
      setError(result.message ?? t("emailOrg.common.error"));
    }
  }

  const checks = [
    { ok: flow.sendReady, label: "emailOrg.rules2.auto.send" },
    { ok: flow.receiveReady, label: "emailOrg.rules2.auto.receive" },
    { ok: flow.fromVerified, label: "emailOrg.rules2.auto.from" },
  ];

  return (
    <RulesCard
      id="email-automation"
      icon={CornerUpLeft}
      title={t("emailOrg.autoReply.enabled")}
      badge={flags.managedBadge ? <Pill>{t("emailOrg.managed.badge")}</Pill> : null}
      action={
        <EmailSwitch
          checked={enabled}
          disabled={lock.locked || busy}
          aria-label={t("emailOrg.autoReply.enabled")}
          onCheckedChange={(next) => void toggle(next)}
        />
      }
    >
      <ul className="flex flex-wrap gap-2 border-t border-[var(--color-border-subtle)] pt-4">
        {checks.map((check) => (
          <li key={check.label}>
            <Pill tone={check.ok ? "active" : "muted"}>{t(check.label)}</Pill>
          </li>
        ))}
      </ul>
      {lock.locked && lock.reasonKey ? <InlineNotice tone="info">{t(lock.reasonKey)}</InlineNotice> : null}
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      {loader}
    </RulesCard>
  );
}
