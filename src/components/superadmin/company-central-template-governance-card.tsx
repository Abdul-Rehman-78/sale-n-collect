"use client";

import { useEffect, useState, useTransition, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { setSuperadminCompanyTemplateGrant } from "@/actions/superadmin-template-test";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import {
  formatTemplateChannelLabel,
  formatTemplateModuleLabel,
} from "@/lib/templates/catalog";
import type { TenantResolvedTemplate } from "@/lib/templates/service";
import type { MetaTemplateApproval } from "@/lib/superadmin/template-catalog-list";
import type { TemplateChannel } from "@/types/database";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/language-provider";

const CARD =
  "min-w-0 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card";

const CHANNEL_ORDER: TemplateChannel[] = ["email", "whatsapp", "invoice"];

function GrantSwitch({
  checked,
  disabled,
  onCheckedChange,
  label,
}: {
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (enabled: boolean) => void;
  label: string;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        onCheckedChange(!checked);
      }}
      className={cn(
        "relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors before:absolute before:-inset-y-2 before:inset-x-0 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-[var(--color-forest)] dark:bg-primary" : "bg-muted-foreground/35",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute start-0.5 top-0.5 size-6 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}

export function CompanyCentralTemplateGovernanceCard({
  tenantId,
  initialMatrix,
  onGrantChanged,
  compact = false,
  initialChannel = "invoice",
  selectedTemplateId,
  platformApprovals,
}: {
  tenantId: string;
  initialMatrix: TenantResolvedTemplate[];
  onGrantChanged?: (templateId: string, granted: boolean) => void;
  compact?: boolean;
  initialChannel?: TemplateChannel;
  selectedTemplateId?: string;
  /** Meta approval state on the platform WhatsApp number, keyed by catalog template id. */
  platformApprovals?: Partial<Record<string, MetaTemplateApproval>>;
}) {
  const { t, dir } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [activeChannel, setActiveChannel] = useState<TemplateChannel>(initialChannel);
  const [grantedMap, setGrantedMap] = useState<Record<string, boolean>>(() => {
    const out: Record<string, boolean> = {};
    for (const item of initialMatrix) {
      out[item.template.id] = item.granted;
    }
    return out;
  });

  useEffect(() => {
    const out: Record<string, boolean> = {};
    for (const item of initialMatrix) {
      out[item.template.id] = item.granted;
    }
    setGrantedMap(out);
  }, [initialMatrix]);

  // Filter out platform_only templates (OTP, password reset) since those are platform-level only
  const governable = initialMatrix.filter(
    (m) => m.template.grantPolicy !== "platform_only",
  );

  const visibleItems = governable.filter((m) => m.template.channel === activeChannel);
  if (compact && selectedTemplateId) {
    visibleItems.sort((a, b) => Number(b.template.id === selectedTemplateId) - Number(a.template.id === selectedTemplateId));
  }

  function handleToggle(templateId: string, enabled: boolean) {
    const prev = grantedMap[templateId] ?? false;
    setGrantedMap((curr) => ({ ...curr, [templateId]: enabled }));
    startTransition(async () => {
      const res = await setSuperadminCompanyTemplateGrant({
        tenantId,
        templateId,
        granted: enabled,
      });
      if (!res.ok) {
        setGrantedMap((curr) => ({ ...curr, [templateId]: prev }));
        toast.error(res.message ?? "Could not update template grant.");
        return;
      }
      toast.success("Template access updated.");
      onGrantChanged?.(templateId, enabled);
      router.refresh({ feedback: "silent" });
    });
  }

  function handleChannelKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = CHANNEL_ORDER.length - 1;
    else if (event.key === "ArrowRight") next = (index + (dir === "rtl" ? -1 : 1) + CHANNEL_ORDER.length) % CHANNEL_ORDER.length;
    else if (event.key === "ArrowLeft") next = (index + (dir === "rtl" ? 1 : -1) + CHANNEL_ORDER.length) % CHANNEL_ORDER.length;
    else return;
    event.preventDefault();
    setActiveChannel(CHANNEL_ORDER[next]);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  if (compact) {
    return (
      <section className="min-w-0 p-4">
        <h2 className="text-sm font-semibold">{t("studio.access")}</h2>
        <div role="tablist" aria-label={t("studio.channels")} className="mt-3 grid w-full grid-cols-3 gap-0.5 rounded-xl bg-muted p-1">
          {CHANNEL_ORDER.map((ch, index) => {
            const count = governable.filter((item) => item.template.channel === ch).length;
            return (
              <button key={ch} type="button" role="tab" aria-selected={activeChannel === ch} tabIndex={activeChannel === ch ? 0 : -1} onClick={() => setActiveChannel(ch)} onKeyDown={(event) => handleChannelKeyDown(event, index)} className={cn("flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring", activeChannel === ch ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
                <span className="truncate">{ch === "invoice" ? t("studio.print") : formatTemplateChannelLabel(ch)}</span><span className="shrink-0 tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
        {visibleItems.length ? <ul className="mt-3 divide-y divide-[var(--color-border-subtle)]">
          {visibleItems.map((item) => {
            const isSelected = item.template.id === selectedTemplateId;
            const isGranted = grantedMap[item.template.id] ?? item.granted;
            const approvedOnPlatform = item.template.channel === "whatsapp" && platformApprovals?.[item.template.id]?.state === "approved";
            return <li key={item.template.id} className="flex min-w-0 items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <p className="break-words text-[13px] font-medium leading-snug">{item.template.name}</p>
                  {approvedOnPlatform ? <span title={t("studio.metaPlatform")} className="inline-flex shrink-0 items-center rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium leading-none text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">{t("studio.metaPlatform")}</span> : null}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{isSelected ? `${t("studio.selectedTemplate")} · ` : ""}{formatTemplateModuleLabel(item.template.module)}{item.hasOverride ? ` · ${t("studio.customized")}` : ""}</p>
              </div>
              <GrantSwitch compact checked={isGranted} disabled={pending} label={`${item.template.name}: ${t("studio.accessShort")}`} onCheckedChange={(enabled) => handleToggle(item.template.id, enabled)} />
            </li>;
          })}
        </ul> : <p className="py-6 text-xs text-muted-foreground">{t("studio.noTemplates")}</p>}
      </section>
    );
  }

  return (
    <section id="company-central-template-governance" className={cn(CARD, "scroll-mt-6")}>
      <header className="flex flex-col gap-3 border-b border-[var(--color-border-subtle)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <h2 className="text-base font-semibold">
            Centralized template catalog &amp; module access
          </h2>
          <p className="text-pretty text-sm text-muted-foreground">
            Control which Email, WhatsApp, and Invoice templates are available to this company across Sales, Purchases, and Collections.
          </p>
        </div>
        <div
          role="tablist"
          aria-label="Template channel filter"
          className="inline-flex shrink-0 rounded-xl bg-muted p-1"
        >
          {CHANNEL_ORDER.map((ch) => {
            const count = governable.filter((m) => m.template.channel === ch).length;
            const active = activeChannel === ch;
            return (
              <button
                key={ch}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveChannel(ch)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {formatTemplateChannelLabel(ch)} ({count})
              </button>
            );
          })}
        </div>
      </header>

      <ul className="divide-y divide-[var(--color-border-subtle)] p-4 sm:p-5">
        {visibleItems.map((item) => {
          const tpl = item.template;
          const isGranted = grantedMap[tpl.id] ?? item.granted;
          return (
            <li
              key={tpl.id}
              className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{tpl.name}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {formatTemplateModuleLabel(tpl.module)}
                  </span>
                  {item.hasOverride ? (
                    <span className="rounded-full bg-[var(--color-lavender-soft,#ede9fe)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                      Customized by company
                    </span>
                  ) : null}
                  {tpl.metaTemplateName ? (
                    <code className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                      {tpl.metaTemplateName}
                    </code>
                  ) : null}
                </div>
                {tpl.description ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {tpl.description}
                  </p>
                ) : null}
              </div>
              <GrantSwitch
                checked={isGranted}
                disabled={pending}
                label={`Enable ${tpl.name}`}
                onCheckedChange={(enabled) => handleToggle(tpl.id, enabled)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
