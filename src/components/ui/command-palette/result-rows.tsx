"use client";

import type { ElementType, ReactNode } from "react";
import { Command as CommandPrimitive } from "cmdk";
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Copy,
  CornerDownLeft,
  FileText,
  Hash,
  MessageCircle,
  Package,
  Pin,
  PinOff,
  Printer,
  Truck,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import type {
  CommandCompanyHit,
  CommandDocumentHit,
  CommandHsHit,
  CommandItemHit,
  CommandPartyHit,
  CommandReceivableHit,
  CommandWhatsAppHit,
} from "@/lib/command-search-types";
import type { NavEntry } from "@/lib/sidebar-entries";
import type { InsightsCommandJumpItem } from "@/lib/insights-hub/command-index";
import { cn } from "@/lib/utils";

const ROW_BASE =
  "erp-cmdk-row group/cmdk-row relative flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-start text-sm outline-none select-none transition-[background-color,box-shadow] duration-100";

function IconTile({
  icon: Icon,
  tone = "neutral",
}: {
  icon: ElementType;
  tone?: "neutral" | "indigo" | "amber" | "emerald" | "violet";
}) {
  return (
    <Icon
      className={cn(
        "size-[18px] shrink-0",
        tone === "neutral" && "text-[var(--color-ink)]/75",
        tone === "indigo" && "text-[#2F4DB8] dark:text-[#8FB0FF]",
        tone === "amber" && "text-[var(--color-warning-ink)]",
        tone === "emerald" && "text-[var(--color-success-ink)]",
        tone === "violet" && "text-[var(--color-violet-deep)] dark:text-[#C6B2FF]",
      )}
      strokeWidth={1.7}
      aria-hidden
    />
  );
}

function RowActionButton({
  label,
  icon: Icon,
  active = false,
  onClick,
}: {
  label: string;
  icon: ElementType;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        "hidden size-7 shrink-0 items-center justify-center rounded-lg border border-transparent transition-colors hover:border-[var(--color-border-subtle)] hover:bg-card/85 hover:text-[var(--color-ink)] group-hover/cmdk-row:inline-flex group-data-[selected=true]/cmdk-row:inline-flex max-sm:inline-flex",
        active
          ? "text-[#2F4DB8] dark:text-[#C6D6FF]"
          : "text-[var(--color-muted-on-field)]",
      )}
    >
      <Icon className="size-3.5" strokeWidth={1.8} aria-hidden />
    </button>
  );
}

function StatusChip({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "emerald" | "amber" | "indigo" | "violet" | "red";
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4",
        tone === "neutral" && "bg-[var(--color-ink)]/[0.06] text-[var(--color-muted-on-field)]",
        tone === "emerald" && "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
        tone === "amber" && "bg-amber-500/14 text-amber-800 dark:text-amber-200",
        tone === "indigo" && "bg-[#E6ECFF] text-[#2F4DB8] dark:bg-[#5B86F5]/20 dark:text-[#C6D6FF]",
        tone === "violet" && "bg-[var(--color-violet-soft)]/70 text-[var(--color-violet-deep)] dark:bg-[#7B4FD6]/25 dark:text-[#D5C5FF]",
        tone === "red" && "bg-red-500/12 text-red-700 dark:text-red-300",
      )}
    >
      {children}
    </span>
  );
}

function formatPkr(amount: number): string {
  return `PKR ${amount.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

export function NavEntryRow({
  value,
  entry,
  query,
  pinned,
  canPin,
  badgeText,
  onSelect,
  onTogglePin,
  onRemove,
}: {
  value: string;
  entry: Pick<NavEntry, "title" | "href" | "icon" | "parent">;
  query: string;
  pinned: boolean;
  canPin: boolean;
  badgeText?: string;
  onSelect: () => void;
  onTogglePin?: () => void;
  onRemove?: () => void;
}) {
  const { t } = useI18n();
  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={entry.icon} />
      <span className="min-w-0 flex-1 truncate font-medium text-[var(--color-ink)]">
        <HighlightedText text={entry.title} query={query} />
      </span>
      {badgeText || entry.parent ? (
        <span className="shrink-0 truncate rounded-full bg-[var(--color-ink)]/[0.06] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-muted-on-field)]">
          {badgeText ?? entry.parent}
        </span>
      ) : null}
      {canPin && onTogglePin ? (
        <RowActionButton
          label={pinned ? t("sidebar.unpin") : t("sidebar.pin")}
          icon={pinned ? PinOff : Pin}
          active={pinned}
          onClick={onTogglePin}
        />
      ) : null}
      {onRemove ? (
        <RowActionButton label={t("cmdk.removeRecent")} icon={X} onClick={onRemove} />
      ) : null}
      <CornerDownLeft
        className="hidden size-3.5 shrink-0 text-[#2F4DB8] group-data-[selected=true]/cmdk-row:block dark:text-[#C6D6FF]"
        aria-hidden
      />
    </CommandPrimitive.Item>
  );
}

export function SimpleActionRow({
  value,
  icon,
  title,
  subtitle,
  query,
  tone = "neutral",
  badge,
  onSelect,
}: {
  value: string;
  icon: ElementType;
  title: string;
  subtitle?: string;
  query: string;
  tone?: "neutral" | "indigo" | "amber" | "emerald" | "violet";
  badge?: string;
  onSelect: () => void;
}) {
  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={icon} tone={tone} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-[var(--color-ink)]">
          <HighlightedText text={title} query={query} />
        </span>
        {subtitle ? (
          <span className="truncate text-xs text-[var(--color-muted-on-field)]">{subtitle}</span>
        ) : null}
      </span>
      {badge ? <StatusChip tone={tone === "neutral" ? "indigo" : tone}>{badge}</StatusChip> : null}
      <CornerDownLeft
        className="hidden size-3.5 shrink-0 text-[#2F4DB8] group-data-[selected=true]/cmdk-row:block dark:text-[#C6D6FF]"
        aria-hidden
      />
    </CommandPrimitive.Item>
  );
}

export function DocumentHitRow({
  value,
  doc,
  query,
  onSelect,
  onPrint,
  onCopyNumber,
}: {
  value: string;
  doc: CommandDocumentHit;
  query: string;
  onSelect: () => void;
  onPrint: () => void;
  onCopyNumber: () => void;
}) {
  const { t } = useI18n();
  const statusChip = (() => {
    if (doc.cancelled || doc.status === "cancelled") return { label: t("cmdk.cancelled"), tone: "red" as const };
    if (doc.fbrStatus === "fiscalized") return { label: t("cmdk.fiscalized"), tone: "emerald" as const };
    if (doc.fbrStatus === "failed") return { label: t("cmdk.fbrFailed"), tone: "red" as const };
    if (doc.fbrStatus === "pending") return { label: t("cmdk.pendingFbr"), tone: "amber" as const };
    if (doc.status === "draft") return { label: t("cmdk.draft"), tone: "neutral" as const };
    return { label: t("cmdk.posted"), tone: "indigo" as const };
  })();

  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={FileText} tone="indigo" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold text-[var(--color-ink)] tabular-nums" dir="ltr">
            <HighlightedText text={doc.number} query={query} />
          </span>
          {doc.partyName ? (
            <span className="min-w-0 truncate text-xs font-medium text-[var(--color-muted-on-field)]">
              · <HighlightedText text={doc.partyName} query={query} />
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-[var(--color-muted-on-field)] tabular-nums">
          <span className="truncate">{doc.typeTitle}</span>
          {doc.date ? (
            <>
              <span aria-hidden>·</span>
              <span dir="ltr">{doc.date}</span>
            </>
          ) : null}
        </span>
      </span>
      <StatusChip tone={statusChip.tone}>{statusChip.label}</StatusChip>
      <span className="hidden shrink-0 text-xs font-semibold tabular-nums text-[var(--color-ink)] sm:inline" dir="ltr">
        {formatPkr(doc.grandTotal)}
      </span>
      {doc.canPrint ? (
        <RowActionButton label={t("cmdk.print")} icon={Printer} onClick={onPrint} />
      ) : null}
      <RowActionButton label={t("cmdk.copyNumber")} icon={Copy} onClick={onCopyNumber} />
    </CommandPrimitive.Item>
  );
}

export function PartyHitRow({
  value,
  party,
  query,
  onSelect,
  onCopyDetail,
}: {
  value: string;
  party: CommandPartyHit;
  query: string;
  onSelect: () => void;
  onCopyDetail: (text: string) => void;
}) {
  const { t } = useI18n();
  const isVendor = party.kind === "vendor";
  const copyTarget = party.ntn || party.phone || party.email;

  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={isVendor ? Truck : UserRound} tone={isVendor ? "amber" : "emerald"} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-[var(--color-ink)]">
          <HighlightedText text={party.name} query={query} />
        </span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--color-muted-on-field)] tabular-nums">
          {party.ntn ? (
            <span dir="ltr">
              NTN <HighlightedText text={party.ntn} query={query} />
            </span>
          ) : null}
          {party.phone ? (
            <span dir="ltr">
              <HighlightedText text={party.phone} query={query} />
            </span>
          ) : null}
          {!party.ntn && !party.phone && party.email ? (
            <span className="truncate" dir="ltr">
              <HighlightedText text={party.email} query={query} />
            </span>
          ) : null}
        </span>
      </span>
      <StatusChip tone={isVendor ? "amber" : "emerald"}>
        {isVendor ? t("cmdk.vendor") : t("cmdk.client")}
      </StatusChip>
      {copyTarget ? (
        <RowActionButton
          label={party.ntn ? t("cmdk.copyNtn") : t("cmdk.copyValue")}
          icon={Copy}
          onClick={() => onCopyDetail(copyTarget)}
        />
      ) : null}
    </CommandPrimitive.Item>
  );
}

export function ItemHitRow({
  value,
  item,
  query,
  onSelect,
  onCopyCode,
}: {
  value: string;
  item: CommandItemHit;
  query: string;
  onSelect: () => void;
  onCopyCode: (text: string) => void;
}) {
  const { t } = useI18n();
  const copyValue = item.hsCode || item.sku;

  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={Package} tone="violet" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-[var(--color-ink)]">
          <HighlightedText text={item.name} query={query} />
        </span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--color-muted-on-field)] tabular-nums">
          {item.sku ? (
            <span dir="ltr">
              SKU <HighlightedText text={item.sku} query={query} />
            </span>
          ) : null}
          {item.hsCode ? (
            <span dir="ltr">
              HS <HighlightedText text={item.hsCode} query={query} />
            </span>
          ) : null}
        </span>
      </span>
      <span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--color-ink)]" dir="ltr">
        {formatPkr(item.saleRate)}
      </span>
      {copyValue ? (
        <RowActionButton
          label={item.hsCode ? t("cmdk.copyHs") : t("cmdk.copySku")}
          icon={Copy}
          onClick={() => onCopyCode(copyValue)}
        />
      ) : null}
    </CommandPrimitive.Item>
  );
}

export function ReceivableHitRow({
  value,
  receivable,
  query,
  onSelect,
}: {
  value: string;
  receivable: CommandReceivableHit;
  query: string;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={Wallet} tone={receivable.overdue ? "amber" : "indigo"} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate font-semibold text-[var(--color-ink)] tabular-nums" dir="ltr">
            <HighlightedText text={receivable.referenceNo} query={query} />
          </span>
          {receivable.partyName ? (
            <span className="min-w-0 truncate text-xs text-[var(--color-muted-on-field)]">
              · <HighlightedText text={receivable.partyName} query={query} />
            </span>
          ) : null}
        </span>
        {receivable.dueDate ? (
          <span className="text-xs text-[var(--color-muted-on-field)] tabular-nums" dir="ltr">
            {receivable.dueDate}
          </span>
        ) : null}
      </span>
      {receivable.overdue ? <StatusChip tone="red">{t("cmdk.overdue")}</StatusChip> : null}
      <span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--color-ink)]" dir="ltr">
        {formatPkr(receivable.outstanding)}
      </span>
    </CommandPrimitive.Item>
  );
}

export function WhatsAppHitRow({
  value,
  chat,
  query,
  onSelect,
}: {
  value: string;
  chat: CommandWhatsAppHit;
  query: string;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={MessageCircle} tone={chat.needsHuman ? "amber" : "emerald"} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-[var(--color-ink)]">
          <HighlightedText text={chat.name} query={query} />
        </span>
        <span className="truncate text-xs text-[var(--color-muted-on-field)]">
          {chat.preview || (chat.recipient.startsWith("+") ? chat.recipient : `+${chat.recipient}`)}
        </span>
      </span>
      {chat.needsHuman ? <StatusChip tone="amber">{t("cmdk.needsHuman")}</StatusChip> : null}
    </CommandPrimitive.Item>
  );
}

export function HsHitRow({
  value,
  hs,
  query,
  onCopy,
}: {
  value: string;
  hs: CommandHsHit;
  query: string;
  onCopy: () => void;
}) {
  const { t } = useI18n();
  return (
    <CommandPrimitive.Item value={value} onSelect={onCopy} className={ROW_BASE}>
      <IconTile icon={Hash} tone="indigo" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-mono text-[13px] font-semibold text-[var(--color-ink)] tabular-nums" dir="ltr">
          <HighlightedText text={hs.hsCode} query={query} />
        </span>
        <span className="line-clamp-1 text-xs text-[var(--color-muted-on-field)]">
          <HighlightedText text={hs.description} query={query} />
        </span>
      </span>
      <StatusChip tone="indigo">{t("cmdk.copyHs")}</StatusChip>
    </CommandPrimitive.Item>
  );
}

export function CompanyHitRow({
  value,
  company,
  query,
  onSelect,
}: {
  value: string;
  company: CommandCompanyHit;
  query: string;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={Building2} tone={company.active ? "indigo" : "amber"} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-[var(--color-ink)]">
          <HighlightedText text={company.name} query={query} />
        </span>
        <span className="flex items-center gap-2 text-xs text-[var(--color-muted-on-field)] tabular-nums">
          {company.ntn ? <span dir="ltr">NTN {company.ntn}</span> : null}
          {company.email ? <span className="truncate" dir="ltr">{company.email}</span> : null}
        </span>
      </span>
      {!company.active ? <StatusChip tone="red">{t("cmdk.inactive")}</StatusChip> : null}
    </CommandPrimitive.Item>
  );
}

export function AskAiHandoffRow({
  value,
  question,
  onSelect,
}: {
  value: string;
  question: string;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  return (
    <CommandPrimitive.Item
      value={value}
      onSelect={onSelect}
      className={cn(
        ROW_BASE,
        "border border-[#DCE0F7]/90 bg-gradient-to-r from-[#507DF5]/10 via-[#7B4FD6]/8 to-[#EB6E8C]/8 dark:border-[#C6D6FF]/15",
      )}
    >
      <GeminiMark className="size-5 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="bg-gradient-to-r from-[#2F5BE0] to-[#7B4FD6] bg-clip-text text-[13px] font-semibold text-transparent dark:from-[#8FB0FF] dark:to-[#B79CFF]">
          {t("cmdk.askAiTitle")}
        </span>
        <span className="truncate text-xs text-[var(--color-ink)]">
          “{question}”
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#DCE0F7] bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#2F4DB8] dark:border-white/10 dark:bg-white/10 dark:text-[#C6D6FF]">
        {t("cmdk.askAiOpen")}
        <ArrowUpRight className="size-3" aria-hidden />
      </span>
    </CommandPrimitive.Item>
  );
}

export function InsightsJumpRow({
  value,
  item,
  query,
  onSelect,
}: {
  value: string;
  item: InsightsCommandJumpItem;
  query: string;
  onSelect: () => void;
}) {
  return (
    <CommandPrimitive.Item value={value} onSelect={onSelect} className={ROW_BASE}>
      <IconTile icon={BarChart3} tone="violet" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-[var(--color-ink)]">
          <HighlightedText text={item.title} query={query} />
        </span>
        <span className="truncate text-xs text-[var(--color-muted-on-field)]">
          <HighlightedText text={item.subtitle} query={query} />
        </span>
      </span>
      <StatusChip tone="violet">{item.badge}</StatusChip>
      <CornerDownLeft
        className="hidden size-3.5 shrink-0 text-[#2F4DB8] group-data-[selected=true]/cmdk-row:block dark:text-[#C6D6FF]"
        aria-hidden
      />
    </CommandPrimitive.Item>
  );
}
