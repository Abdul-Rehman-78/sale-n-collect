"use client";

import { useId, type ReactNode } from "react";
import { useI18n } from "@/components/language-provider";
import { orgMonogram } from "@/components/superadmin/organizations/organization-list-logic";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import { PlatformEmailTabNav } from "./platform-email-tab-nav";
import type { EmailHeaderView } from "./email-page-header-view";
import type { PlatformEmailTab } from "./email-tabs";

/**
 * App header for the superadmin Email page. It portals into the shell's sticky header slot, so it
 * sits on the breadcrumb row (Platform / Settings / Email) on md and up. On phones it takes the full
 * width below the breadcrumb.
 *
 * It holds the primary tabs (Platform, Organizations, Templates, Requests). `children` carries the
 * organization select and Test Emails on the organization detail.
 */
export function EmailAppHeaderActions({
  active,
  leading,
  trailing,
}: {
  active: PlatformEmailTab;
  /** Shown before the tabs (the organization select on the organization detail). */
  leading?: ReactNode;
  /** Shown after the tabs (Test Emails on the organization detail). */
  trailing?: ReactNode;
}) {
  return (
    <SuperadminHeaderActions>
      <div className="flex w-full min-w-0 flex-col gap-2 md:w-auto md:max-w-full md:shrink md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-3">
        {leading}
        <PlatformEmailTabNav active={active} />
        {trailing}
      </div>
    </SuperadminHeaderActions>
  );
}

/**
 * Body header for the superadmin Email page, on the organization detail only: one row (wrapping on
 * phones) with the avatar, the organization name and slug, then `children`, the section sub-tabs
 * (Overview, Limits, Access). The other tabs show no title block. The description stays an
 * accessible description only.
 */
export function EmailPageHeader({ view, children }: { view: EmailHeaderView; children?: ReactNode }) {
  const { t } = useI18n();
  const descriptionId = useId();
  if (view.title.kind !== "organization") return null;
  const org = view.title;

  return (
    <header aria-describedby={descriptionId} className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:gap-6">
      <div className="flex min-w-0 items-center gap-3 md:max-w-[55%]">
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 select-none items-center justify-center rounded-xl bg-[var(--color-violet-soft)] text-sm font-semibold tracking-tight text-[var(--color-ink)]"
        >
          {orgMonogram(org.name, org.tenantId)}
        </span>
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 className="erp-title min-w-0 truncate text-2xl">{org.name}</h1>
          <span className="max-w-[45%] shrink-0 truncate text-sm text-muted-foreground">{org.tenantId}</span>
        </div>
        <p id={descriptionId} className="sr-only">
          {t(view.subtitleKey)}
        </p>
      </div>
      {children ? <div className="min-w-0 md:flex-1">{children}</div> : null}
    </header>
  );
}
