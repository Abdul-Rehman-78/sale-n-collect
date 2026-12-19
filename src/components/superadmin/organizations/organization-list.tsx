"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/components/language-provider";
import { AppLink as Link } from "@/components/loading/app-link";
import { EmailStatusBadge, healthToneFor } from "@/components/email-center/ui";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import { healthLabelKey } from "@/components/superadmin/email-center/health-view";
import { platformEmailHref } from "@/components/superadmin/email-center/email-tabs";
import type { OrganizationListRow } from "@/components/superadmin/email-center/view-types";
import type { MessageKey } from "@/lib/i18n/message-keys";
import {
  filterOrganizations,
  orgMonogram,
  ORG_HEALTH_FILTERS,
  parseOrgHealthFilter,
  type OrgHealthFilter,
} from "./organization-list-logic";

const HEALTH_LABEL: Record<OrgHealthFilter, MessageKey> = {
  all: "emailSuper.org.filter.all",
  attention: "emailSuper.org.filter.attention",
  ready: "emailSuper.org.filter.ready",
  pending: "emailSuper.org.filter.pending",
  legacy: "emailSuper.org.filter.legacy",
};

/** Searchable, filterable grid of organizations. Each card opens that organization's email detail. */
export function OrganizationList({ rows }: { rows: OrganizationListRow[] }) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [health, setHealth] = useState<OrgHealthFilter>("all");

  const visible = useMemo(() => filterOrganizations(rows, { query, health }), [rows, query, health]);
  const healthOptions = ORG_HEALTH_FILTERS.map((value) => ({ value, label: t(HEALTH_LABEL[value]) }));

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Input
          type="search"
          aria-label={t("emailSuper.org.search_label")}
          placeholder={t("emailSuper.org.search_placeholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-11"
        />
        <ErpDropdown
          id="organization-health-filter"
          aria-label={t("emailSuper.org.health_label")}
          value={health}
          options={healthOptions}
          onChange={(value) => setHealth(parseOrgHealthFilter(value))}
          size="lg"
          className="w-full"
        />
      </div>

      {visible.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-6 text-center text-sm text-muted-foreground">
          {rows.length === 0 ? t("emailSuper.org.list_empty") : t("emailSuper.org.list_no_match")}
        </p>
      ) : (
        <ul className="grid min-w-0 gap-3 md:grid-cols-2">
          {visible.map((row) => {
            const name = row.companyName || row.tenantId;
            const status = row.activeSendHealth;
            return (
              <li key={row.tenantId} className="min-w-0">
                <Link
                  href={platformEmailHref("organizations", { org: row.tenantId })}
                  className="flex min-h-[5.5rem] min-w-0 items-center gap-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 transition-colors hover:bg-[var(--color-field)]/60"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex size-10 shrink-0 select-none items-center justify-center rounded-xl bg-[var(--color-violet-soft)] text-sm font-semibold tracking-tight text-[var(--color-ink)]"
                  >
                    {orgMonogram(row.companyName, row.tenantId)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{row.tenantId}</span>
                    <span className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
                      {status ? (
                        <EmailStatusBadge tone={healthToneFor(status)} label={t(healthLabelKey(status))} />
                      ) : (
                        <EmailStatusBadge tone="not_enabled" label={t("emailSuper.health.not_configured")} />
                      )}
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {t("emailSuper.org.inbound_n", { count: row.inboundCount })}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
