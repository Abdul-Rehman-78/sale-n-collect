"use client";

import { useI18n } from "@/components/language-provider";
import { EmailSegmentedControl } from "@/components/email-center/ui";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { useEmailTabNavigation } from "./email-tab-transition";
import { PLATFORM_EMAIL_TABS, type PlatformEmailTab } from "./email-tabs";

const TAB_LABEL_KEY: Record<PlatformEmailTab, MessageKey> = {
  platform: "emailSuper.tab.platform",
  organizations: "emailSuper.tab.organizations",
  templates: "emailSuper.tab.templates",
  requests: "emailSuper.tab.requests",
};

/**
 * Page tabs: Platform, Organizations, Templates and Requests. A change navigates to its URL and
 * shows the new tab as selected straight away, while its content loads.
 */
export function PlatformEmailTabNav({ active }: { active: PlatformEmailTab }) {
  const { t } = useI18n();
  const { pendingTarget, navigate } = useEmailTabNavigation();
  const selected = pendingTarget?.tab ?? active;
  return (
    <EmailSegmentedControl
      ariaLabel={t("emailSuper.tab.nav_label")}
      value={selected}
      options={PLATFORM_EMAIL_TABS.map((tab) => ({
        value: tab,
        label: t(TAB_LABEL_KEY[tab]),
      }))}
      onChange={(value) => {
        if (value !== selected) navigate({ tab: value as PlatformEmailTab });
      }}
      className="grid w-full grid-cols-2 sm:grid-cols-4 md:flex md:w-auto"
    />
  );
}
