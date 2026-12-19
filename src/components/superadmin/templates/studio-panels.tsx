"use client";

import { FileText, Mail, MessageCircle, Search } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { CompanyAvatar } from "@/components/superadmin/company-avatar";
import { Button } from "@/components/ui/button";
import { EmailPreviewFrame } from "./email-preview-frame";
import { InvoicePreviewFrame } from "./invoice-preview-frame";
import { WhatsAppChatPreview } from "./whatsapp-chat-preview";
import { TEMPLATE_CATALOG, type TemplateId, type TemplateChannel, type TemplatePreview, type MetaTemplateApproval, metaApprovalDisplayLabel } from "@/lib/superadmin/template-catalog-list";
import type { TenantResolvedTemplate } from "@/lib/templates/service";
import { cn } from "@/lib/utils";
import type { SyncedMetaTemplate } from "@/lib/whatsapp/template-sync-types";

export type StudioChannelFilter = TemplateChannel | "all" | "attention";

const icons = { email: Mail, whatsapp: MessageCircle, invoice: FileText };

export function StudioLibrary({ items, selectedId, search, onSearch, channel, onChannel, onSelect, matrix, companySelected, approvals, approvalsLoading, approvalsUnavailable, metaItems, metaCount, metaAttentionCount, selectedMetaKey, onSelectMeta }: {
  items: typeof TEMPLATE_CATALOG[number][];
  selectedId: TemplateId;
  search: string;
  onSearch: (value: string) => void;
  channel: StudioChannelFilter;
  onChannel: (channel: StudioChannelFilter) => void;
  onSelect: (id: TemplateId) => void;
  matrix: Map<string, TenantResolvedTemplate>;
  companySelected: boolean;
  approvals: Partial<Record<TemplateId, MetaTemplateApproval>>;
  approvalsLoading: boolean;
  approvalsUnavailable: boolean;
  metaItems: SyncedMetaTemplate[];
  metaCount: number;
  metaAttentionCount: number;
  selectedMetaKey: string | null;
  onSelectMeta: (item: SyncedMetaTemplate) => void;
}) {
  const { t } = useI18n();
  const channels = [["all", "email", "invoice"], ["whatsapp", "attention"]] as const;
  const labels = { all: t("studio.all"), email: "Email", whatsapp: "WhatsApp", invoice: t("studio.print"), attention: t("studio.attention") };
  const needsAttention = (id: TemplateId) => ["not_found", "pending", "rejected"].includes(approvals[id]?.state ?? "");
  const groups = [...new Set(items.map(item => `${item.channel}:${item.group}`))];
  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="shrink-0 space-y-3 p-4 pb-2">
      <div className="relative"><Search aria-hidden className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" /><input type="search" value={search} onChange={event => onSearch(event.target.value)} placeholder={t("studio.search")} aria-label={t("studio.search")} className="h-10 min-h-11 w-full rounded-full border-0 bg-card pe-4 ps-11 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-violet-500 md:min-h-10" /></div>
      <div aria-label={t("studio.channels")} className="space-y-2">{channels.map(row => <div key={row[0]} className="flex flex-wrap gap-2">{row.map(ch => <button key={ch} type="button" aria-pressed={channel === ch} onClick={() => onChannel(ch)} className={cn("studio-filter inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring", ch === "attention" && "studio-filter-warn", channel === ch && "is-active")}><span>{labels[ch]}</span><span className="tabular-nums opacity-70">{ch === "attention" && (approvalsLoading || approvalsUnavailable) ? approvalsLoading ? "…" : "—" : TEMPLATE_CATALOG.filter(item => ch === "attention" ? needsAttention(item.id) : ch === "all" || item.channel === ch).length + (ch === "all" || ch === "whatsapp" ? metaCount : ch === "attention" ? metaAttentionCount : 0)}</span></button>)}</div>)}</div>
    </div>
    <nav aria-label={t("studio.library")} className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 scrollbar-hide">
      {groups.map(group => {
        const groupItems = items.filter(item => `${item.channel}:${item.group}` === group);
        const first = groupItems[0];
        return <div key={group} className="mb-2"><p className="px-3 pb-1.5 pt-4 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{first.channel === "invoice" ? t("studio.print") : first.channel === "email" ? "Email" : "WhatsApp"} · {first.group}</p><ul className="space-y-1">{groupItems.map(item => {
          const Icon = icons[item.channel];
          const resolved = matrix.get(item.id);
          const approval = approvals[item.id];
          const meta = item.channel === "whatsapp" && approval ? metaApprovalDisplayLabel(approval) : resolved?.hasOverride ? t("studio.customized") : resolved ? resolved.granted ? t("studio.enabled") : t("studio.disabled") : companySelected ? t("studio.company") : t("studio.inherited");
          return <li key={item.id}><button type="button" onClick={() => onSelect(item.id)} aria-current={!selectedMetaKey && item.id === selectedId ? "true" : undefined} className={cn("studio-library-row flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-2xl border border-transparent px-3 py-2.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-ring", !selectedMetaKey && item.id === selectedId && "is-active")}><span className={cn("studio-channel-icon grid size-[34px] shrink-0 place-items-center rounded-[11px]", `studio-channel-${item.channel}`)}><Icon aria-hidden className="size-[18px]" /></span><span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]">{item.label}</span><span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{meta}</span></span>{needsAttention(item.id) ? <span role="img" aria-label={t("studio.attention")} className="size-2 shrink-0 rounded-full bg-destructive" /> : null}</button></li>;
        })}</ul></div>;
      })}
      {metaItems.length ? <div className="mb-2"><p className="px-3 pb-1.5 pt-4 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">WhatsApp · {t("studio.metaOther")}</p><ul className="space-y-1">{metaItems.map(item => { const key = `${item.id}:${item.language}`; return <li key={key}><button type="button" aria-current={selectedMetaKey === key ? "true" : undefined} onClick={() => onSelectMeta(item)} className={cn("studio-library-row flex min-h-16 w-full items-center gap-3 rounded-2xl border border-transparent px-3 py-2.5 text-start", selectedMetaKey === key && "is-active")}><span className="studio-channel-icon studio-channel-whatsapp grid size-[34px] shrink-0 place-items-center rounded-[11px]"><MessageCircle className="size-[18px]" /></span><span className="min-w-0"><span className="block break-all text-[13px] font-semibold">{item.name}</span><span className="block text-[11px] text-muted-foreground">{item.language} · {item.status}</span></span></button></li>; })}</ul></div> : null}
      {!items.length && !metaItems.length ? <p className="px-3 py-10 text-center text-sm leading-relaxed text-muted-foreground">{t("studio.noTemplates")}</p> : null}
    </nav>
  </div>;
}

export function StudioPreview({ preview, selected, loading, error, actionsContainer, emailDevice = "desktop", onRetry }: { preview: TemplatePreview | null; selected: string; loading: boolean; error: string | null; actionsContainer: HTMLElement | null; emailDevice?: "desktop" | "mobile"; onRetry: () => void }) {
  const { t } = useI18n();
  return <div className="min-w-0 p-3 sm:p-5 2xl:p-6">

    {error ? <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"><span>{error}</span><Button variant="outline" onClick={onRetry}>{t("studio.retry")}</Button></div> : null}
    {!preview && !error ? <div role="status" className="grid min-h-96 place-items-center text-sm text-muted-foreground">{loading ? t("studio.loading") : t("studio.previewError")}</div> : null}
    {preview?.channel === "email" ? <div className="mx-auto w-full transition-[max-width] duration-200 motion-reduce:transition-none" style={{ maxWidth: emailDevice === "mobile" ? 375 : 640 }}><div className="rounded-t-[14px] border border-b-0 border-[var(--color-border-subtle)] bg-card px-4 py-3 text-[13px] [overflow-wrap:anywhere]"><span className="me-3 text-xs text-muted-foreground">{t("studio.subject")}</span>{preview.subject}</div><div className="studio-email-frame-wrap"><EmailPreviewFrame html={preview.html} title={selected} /></div><details className="mt-4 text-sm"><summary className="min-h-11 cursor-pointer text-muted-foreground">{t("studio.plainText")}</summary><pre className="whitespace-pre-wrap break-words rounded-xl bg-card p-4 font-sans text-sm leading-relaxed">{preview.text}</pre></details></div> : null}
    {preview?.channel === "whatsapp" ? <div className="mx-auto max-w-[390px] py-4"><WhatsAppChatPreview bodyText={preview.bodyText} buttons={preview.buttons} documentFileName={preview.documentFileName} businessName={preview.businessName} headerText={preview.headerText} headerFormat={preview.headerFormat} footerText={preview.footerText} /><p className="mt-3 text-center text-xs text-muted-foreground">{preview.bodySource === "meta" ? t("studio.metaCopy") : t("studio.sampleCopy")}</p>{preview.unsupportedComponents?.length ? <p className="mt-2 text-center text-xs text-muted-foreground">{t("studio.metaUnsupported")}: {preview.unsupportedComponents.join(", ")}</p> : null}</div> : null}
    {preview?.channel === "invoice" ? <InvoicePreviewFrame html={preview.html} title={selected} actionsContainer={actionsContainer} /> : null}
  </div>;
}

export function StudioAssignments({ rows, disabled, onToggle, onManage }: {
  rows: import("@/actions/superadmin-template-test").TemplateCompanyAssignmentRow[];
  disabled: boolean;
  onToggle: (id: string, enabled: boolean) => void;
  onManage: (id: string) => void;
}) {
  const { t } = useI18n();
  return <div className="mt-4 divide-y divide-[var(--color-border-subtle)]">{rows.map(row => <div key={row.tenantId} className="flex min-h-[72px] items-center gap-3 py-3">
    <CompanyAvatar name={row.companyName} index={row.avatarIndex} className="size-9 rounded-[11px] text-xs" />
    <button type="button" onClick={() => onManage(row.tenantId)} className="min-h-11 min-w-0 flex-1 cursor-pointer text-start focus-visible:outline-2 focus-visible:outline-ring"><span className="block break-words text-[13px] font-semibold">{row.companyName}</span><span className="mt-1 block text-[11px] text-muted-foreground">{row.ntn} · {row.hasOverride ? t("studio.customized") : row.granted ? t("studio.enabled") : t("studio.disabled")}</span></button>
    <button type="button" role="switch" aria-checked={row.granted} aria-label={`${t("studio.access")}: ${row.companyName}`} disabled={disabled} onClick={() => onToggle(row.tenantId, !row.granted)} className={cn("relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors before:absolute before:-inset-y-2 before:inset-x-0 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50", row.granted ? "bg-[var(--color-forest)] dark:bg-primary" : "bg-muted-foreground/35")}><span aria-hidden className={cn("absolute start-0.5 top-0.5 size-6 rounded-full bg-white shadow-sm transition-transform", row.granted && "translate-x-5 rtl:-translate-x-5")} /></button>
  </div>)}</div>;
}
