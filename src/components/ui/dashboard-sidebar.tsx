"use client";

import { LoadingActionForm } from "@/components/loading/loading-action-form";

import { AppLink as Link } from "@/components/loading/app-link";
import { useLoadingRouter } from "@/components/loading/loading-provider";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import { logout } from "@/actions/auth";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, EllipsisVertical, LogOut, PanelLeftClose, Pin, PinOff, Plus, Search } from "lucide-react";
import { ErpAssistantFooterButton } from "@/components/erp-assistant-footer-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { LanguageToggle } from "@/components/language-toggle";
import { useI18n } from "@/components/language-provider";
import { isRtlLocale, localeToDir } from "@/lib/i18n/locale";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { translateRole } from "@/lib/i18n/translate";
import { findOpenGroupId, findOpenNavParentId, isNavItemHrefActive } from "@/lib/erp-nav-groups";
import { cn } from "@/lib/utils";
import type { NavGroupData, NavItemData } from "@/lib/nav-types";
import { useSidebarLayoutOptional } from "@/components/sidebar-layout-provider";
import { SidebarReorderList } from "@/components/ui/dashboard-sidebar-reorder";
import { SidebarSearchDialog } from "@/components/ui/sidebar-search";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { availableQuickCreate, flattenNavEntries, type NavEntry, type QuickCreateDef } from "@/lib/sidebar-entries";
import { useSidebarPins } from "@/lib/use-sidebar-pins";
import { allowInvoiceNavigation } from "@/components/sale-invoice/use-invoice-navigation-guard";
import type { CommandSearchMode } from "@/lib/command-search-types";
import { COMMAND_PALETTE_OPEN_EVENT, type OpenCommandPaletteDetail } from "@/lib/command-palette-bridge";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { useCommandRecents } from "@/lib/use-command-recents";

export type { NavGroupData, NavItemData };

/** Groups with more pages than this get sub-headings inside their list. */
const SUBHEADING_MIN_CHILDREN = 8;

function hasContiguousSubgroups(children: NavItemData[]): boolean {
  const seen = new Set<string>();
  let prev: string | undefined;
  for (const child of children) {
    const sub = child.subgroup;
    if (sub && sub !== prev) {
      if (seen.has(sub)) return false;
      seen.add(sub);
    }
    prev = sub;
  }
  return seen.size > 0;
}

const JADEEDX_ERP_LOGO_SRC = "/branding/jadeedx-erp-logo.svg";

const railTileClass =
  "relative flex h-10 w-12 shrink-0 items-center justify-center rounded-[12px] text-[var(--color-ink)]/80 outline-none transition-[background-color,transform] duration-150 hover:bg-[var(--color-field)] focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] active:scale-[0.96] data-[popup-open]:bg-[var(--color-field)]";

const flyoutClass =
  "w-64 gap-0 rounded-[20px] border border-[var(--color-border-subtle)] bg-popover p-2 text-popover-foreground shadow-lg ring-0";

function WorkspaceSwitcher({
  companyName,
  companyLogoUrl,
  workspaceSubtitle,
  collapsed = false,
  className,
}: {
  companyName: string;
  companyLogoUrl?: string | null;
  workspaceSubtitle?: string;
  collapsed?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const subtitle = workspaceSubtitle ?? t("sidebar.digitalInvoicing");
  // Fall back to the Amekit Sales and Collect logo (same mark the superadmin sidebar shows)
  // when the company has not uploaded its own logo.
  const logoUrl = companyLogoUrl?.trim() || JADEEDX_ERP_LOGO_SRC;
  return (
    <div
      className={cn(
        "flex items-center",
        collapsed ? "justify-center" : "gap-2.5",
        className
      )}
    >
      <div
        className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-white"
        title={companyName}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- tenant logo is a data URL from Print Formats; fallback is a static SVG */}
        <img src={logoUrl} alt="" className="size-full object-contain p-0.5" />
      </div>
      <div
        className={cn(
          "erp-sidebar-reveal min-w-0 flex-1",
          collapsed && "erp-sidebar-reveal--hidden"
        )}
        aria-hidden={collapsed}
      >
        <p
          className="truncate text-[13.5px] font-semibold leading-[1.25] tracking-[-0.01em] text-[var(--color-ink)]"
          title={companyName}
        >
          {companyName}
        </p>
        <p
          className="mt-0.5 truncate text-[11.5px] font-medium leading-[1.2] text-[var(--color-muted-on-field)]"
          title={subtitle}
        >
          {subtitle}
        </p>
      </div>
    </div>
  );
}

/** Count pill. Approvals read amber, inboxes green with a soft ring so new work is noticed. */
function BadgePill({ item, rail = false }: { item: NavItemData; rail?: boolean }) {
  if (item.badge == null) return null;
  const amber = item.href === "/approvals/fiscalize";
  const value = Number(item.badge) > 99 ? "99+" : item.badge;
  return (
    <span
      aria-label={`${item.badge}`}
      className={cn(
        "text-center font-bold tabular-nums",
        amber
          ? "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
          : "erp-badge-ping bg-[var(--color-forest)] text-white",
        rail
          ? "absolute -end-1 -top-1 min-w-[18px] rounded-full px-1 text-[10.5px] leading-[18px] ring-2 ring-card"
          : "ms-auto min-w-[22px] rounded-full px-[7px] text-[11.5px] leading-[22px]"
      )}
    >
      {value}
    </span>
  );
}

function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 px-3 pb-1.5 pt-[18px] text-[11px] font-semibold uppercase leading-4 tracking-[0.07em] text-[var(--color-muted-on-field)]",
        className
      )}
    >
      {children}
    </p>
  );
}

function PinButton({ pinned, title, onToggle, className }: { pinned: boolean; title: string; onToggle: () => void; className?: string }) {
  const { t } = useI18n();
  const Icon = pinned ? PinOff : Pin;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={pinned}
      aria-label={`${pinned ? t("sidebar.unpin") : t("sidebar.pin")}: ${title}`}
      title={pinned ? t("sidebar.unpin") : t("sidebar.pin")}
      className={cn(
        "absolute end-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-[9px] text-[var(--color-muted-on-field)] opacity-0 outline-none transition-opacity hover:text-[var(--color-ink)] focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] group-hover/row:opacity-100",
        pinned && "text-[var(--color-violet-deep)] opacity-100",
        className
      )}
    >
      <Icon className="size-3.5" strokeWidth={1.8} />
    </button>
  );
}

function NavItem({
  item,
  pathname,
  onNavigate,
  onSelectHref,
  openId,
  onToggleOpen,
  drawer = false,
  canPin = true,
  pins,
  onTogglePin,
}: {
  item: NavItemData;
  pathname: string;
  onNavigate?: () => void;
  onSelectHref?: (href: string) => void;
  openId: string | null;
  onToggleOpen: (id: string | null) => void;
  drawer?: boolean;
  canPin?: boolean;
  pins: string[];
  onTogglePin: (href: string) => void;
}) {
  const { t } = useI18n();
  const hasChildren = !!item.children?.length;
  const isActive = !hasChildren && item.href ? isNavItemHrefActive(pathname, item.href, item.exactHref) : false;
  const childActive = item.children?.some((c) => c.href && isNavItemHrefActive(pathname, c.href, c.exactHref)) ?? false;
  const isOpen = hasChildren && openId === item.id;

  const rowClass = cn(
    "erp-nav-item group flex w-full items-center gap-3 px-3 text-start font-medium text-[var(--color-ink)] select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-violet-deep)]",
    isActive && "erp-nav-item--active !font-semibold",
    childActive && "!font-semibold"
  );

  if (!hasChildren) {
    const body = (
      <>
        <item.icon
          className={cn("erp-nav-icon size-5 shrink-0", isActive ? "text-current" : "text-[var(--color-ink)]/80")}
          strokeWidth={1.65}
        />
        <span className="erp-nav-label min-w-0 flex-1 text-[14.5px] leading-[1.3]" title={item.title}>
          {item.title}
        </span>
        <BadgePill item={item} />
      </>
    );
    return item.href ? (
      <Link
        href={item.href}
        onClick={onNavigate}
        onNavigate={(event) => {
          if (!onSelectHref) return;
          event.preventDefault();
          onSelectHref(item.href!);
        }}
        className={rowClass}
        aria-current={isActive ? "page" : undefined}
      >
        {body}
      </Link>
    ) : (
      <div className={rowClass}>{body}</div>
    );
  }

  const children = item.children!;
  const labelled = children.length >= SUBHEADING_MIN_CHILDREN && hasContiguousSubgroups(children);

  return (
    <div className="flex w-full flex-col">
      <button
        type="button"
        className={cn(rowClass, "cursor-pointer")}
        onClick={() => onToggleOpen(isOpen ? null : item.id)}
        aria-expanded={isOpen}
        suppressHydrationWarning
      >
        <item.icon className="erp-nav-icon size-5 shrink-0 text-[var(--color-ink)]/80" strokeWidth={1.65} />
        <span className="erp-nav-label min-w-0 flex-1 text-[14.5px] leading-[1.3]" title={item.title}>
          {item.title}
        </span>
        <BadgePill item={item} />
        {childActive && !isOpen ? (
          <span role="img" aria-label={t("sidebar.containsCurrent")} className="size-[7px] shrink-0 rounded-full bg-[var(--color-violet-deep)]" />
        ) : null}
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-[var(--color-muted-on-field)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
            !isOpen && "-rotate-90 rtl:rotate-90"
          )}
          strokeWidth={1.65}
          aria-hidden
        />
      </button>

      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
          isOpen ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="flex min-h-0 flex-col overflow-hidden" role="group" aria-label={item.title}>
          <div
            data-open={isOpen ? "true" : undefined}
            className="erp-nav-panel mx-1 mb-2 mt-0.5 flex flex-col gap-0.5 rounded-[20px] p-1.5"
          >
            {children.map((child, index) => {
              const active = !!child.href && isNavItemHrefActive(pathname, child.href, child.exactHref);
              const pinned = !!child.href && pins.includes(child.href);
              const showHeading = labelled && child.subgroup && child.subgroup !== children[index - 1]?.subgroup;
              return (
                <div key={child.id} className="flex flex-col">
                  {showHeading ? (
                    <SectionLabel className={cn("px-2.5 pb-1 pt-3", index === 0 && "pt-1.5")}>
                      {t(`sidebar.sub.${child.subgroup}` as MessageKey)}
                    </SectionLabel>
                  ) : null}
                  <div className="group/row relative">
                    <Link
                      href={child.href ?? "#"}
                      onClick={onNavigate}
                      onNavigate={(event) => {
                        if (!onSelectHref || !child.href) return;
                        event.preventDefault();
                        onSelectHref(child.href);
                      }}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "erp-nav-item erp-nav-item--child flex w-full scroll-mb-28 scroll-mt-32 items-center gap-3 px-2.5 text-start text-sm font-medium text-[var(--color-ink)] outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-violet-deep)]",
                        !drawer && canPin && child.href && "pe-10",
                        active && "erp-nav-item--active !font-semibold"
                      )}
                    >
                      <child.icon
                        className={cn("size-[18px] shrink-0", active ? "text-current" : "text-[var(--color-muted-on-field)]")}
                        strokeWidth={1.65}
                      />
                      <span className="erp-nav-label min-w-0 flex-1 leading-[1.3]" title={child.title}>
                        {child.title}
                      </span>
                    </Link>
                    {!drawer && canPin && child.href ? (
                      <PinButton pinned={pinned} title={child.title} onToggle={() => onTogglePin(child.href!)} />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function PinnedRows({
  entries,
  pathname,
  onNavigate,
  onSelectHref,
  onTogglePin,
}: {
  entries: NavEntry[];
  pathname: string;
  onNavigate?: () => void;
  onSelectHref?: (href: string) => void;
  onTogglePin: (href: string) => void;
}) {
  const { t } = useI18n();
  if (!entries.length) return null;
  return (
    <div className="flex flex-col gap-0.5" data-pinned-nav>
      <SectionLabel className="pt-1">
        <Pin className="size-3" strokeWidth={2} aria-hidden />
        {t("sidebar.pinned")}
      </SectionLabel>
      {entries.map((entry) => {
        const active = isNavItemHrefActive(pathname, entry.href, entry.exactHref);
        return (
          <div key={entry.href} className="group/row relative">
            <Link
              href={entry.href}
              onClick={onNavigate}
              onNavigate={(event) => {
                if (!onSelectHref) return;
                event.preventDefault();
                onSelectHref(entry.href);
              }}
              aria-current={active ? "page" : undefined}
              className={cn(
                "erp-nav-item erp-nav-item--pinned flex w-full items-center gap-3 ps-3 pe-10 text-start text-[14.5px] font-medium text-[var(--color-ink)] outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-violet-deep)]",
                active && "erp-nav-item--active !font-semibold"
              )}
            >
              <entry.icon className={cn("size-5 shrink-0", active ? "text-current" : "text-[var(--color-ink)]/80")} strokeWidth={1.65} />
              <span className="flex min-w-0 flex-1 items-center py-1">
                <span className="erp-nav-label min-w-0 flex-[1_1_auto] leading-[1.3]" title={entry.title}>
                  {entry.title}
                </span>
              </span>
            </Link>
            <PinButton pinned title={entry.title} onToggle={() => onTogglePin(entry.href)} className="opacity-100" />
          </div>
        );
      })}
    </div>
  );
}

function QuickCreateMenu({
  items,
  rail,
  rtl,
  onNavigate,
  onSelectHref,
}: {
  items: QuickCreateDef[];
  rail: boolean;
  rtl: boolean;
  onNavigate?: () => void;
  onSelectHref?: (href: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!items.length) return null;

  const trigger = (
    <PopoverTrigger
      aria-label={t("sidebar.create")}
      className={cn(
        "flex shrink-0 items-center justify-center bg-[var(--color-ink-solid)] text-[var(--color-on-ink)] outline-none transition-[opacity,transform] duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] focus-visible:ring-offset-2 active:scale-[0.96] dark:bg-[var(--color-lime)] dark:text-[var(--color-ink-solid)]",
        rail ? "h-10 w-12 rounded-[12px]" : "size-[34px] rounded-[11px]"
      )}
    >
      <Plus className={rail ? "size-5" : "size-4"} strokeWidth={2} />
    </PopoverTrigger>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {rail ? (
        <Tooltip>
          <TooltipTrigger render={<div className="flex" />}>{trigger}</TooltipTrigger>
          <TooltipContent side={rtl ? "left" : "right"} sideOffset={10}>
            {t("sidebar.create")}
          </TooltipContent>
        </Tooltip>
      ) : (
        trigger
      )}
      <PopoverContent
        side={rail ? (rtl ? "left" : "right") : "bottom"}
        align={rail ? "start" : "end"}
        sideOffset={rail ? 14 : 8}
        className={cn(flyoutClass, "w-60")}
      >
        <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--color-muted-on-field)]">
          {t("sidebar.create")}
        </p>
        {items.map((def) => (
          <Link
            key={def.id}
            href={def.href}
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            onNavigate={(event) => {
              if (!onSelectHref) return;
              event.preventDefault();
              onSelectHref(def.href);
            }}
            className="erp-nav-item erp-nav-item--child flex w-full items-center gap-3 px-2.5 text-sm font-medium text-[var(--color-ink)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-violet-deep)]"
          >
            <def.icon className="size-[18px] shrink-0 text-[var(--color-muted-on-field)]" strokeWidth={1.65} />
            <span className="min-w-0 flex-1 truncate">{t(def.labelKey)}</span>
          </Link>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function RailLeaf({
  item,
  pathname,
  onNavigate,
  onSelectHref,
  rtl,
}: {
  item: NavItemData;
  pathname: string;
  onNavigate?: () => void;
  onSelectHref?: (href: string) => void;
  rtl: boolean;
}) {
  const active = !!item.href && isNavItemHrefActive(pathname, item.href, item.exactHref);
  return (
    <Tooltip>
      <TooltipTrigger render={<div className="flex" />}>
        <Link
          href={item.href ?? "#"}
          onClick={onNavigate}
          onNavigate={(event) => {
            if (!onSelectHref || !item.href) return;
            event.preventDefault();
            onSelectHref(item.href);
          }}
          aria-label={item.title}
          aria-current={active ? "page" : undefined}
          className={cn(railTileClass, active && "erp-nav-item--active !text-[var(--color-ink)]")}
        >
          <item.icon className="size-5" strokeWidth={1.65} />
          <BadgePill item={item} rail />
        </Link>
      </TooltipTrigger>
      <TooltipContent side={rtl ? "left" : "right"} sideOffset={10}>
        {item.title}
      </TooltipContent>
    </Tooltip>
  );
}

/** Rail icon for a module. Hover or click opens a flyout with the same pages, sub-headings and current page. */
function RailGroup({
  item,
  pathname,
  onNavigate,
  onSelectHref,
  rtl,
}: {
  item: NavItemData;
  pathname: string;
  onNavigate?: () => void;
  onSelectHref?: (href: string) => void;
  rtl: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const children = item.children ?? [];
  const childActive = children.some((c) => c.href && isNavItemHrefActive(pathname, c.href, c.exactHref));
  const labelled = children.length >= SUBHEADING_MIN_CHILDREN && hasContiguousSubgroups(children);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        delay={120}
        closeDelay={140}
        aria-label={item.title}
        className={cn(railTileClass, childActive && "erp-nav-item--active !text-[var(--color-ink)]")}
      >
        <item.icon className="size-5" strokeWidth={1.65} />
        <BadgePill item={item} rail />
      </PopoverTrigger>
      <PopoverContent side={rtl ? "left" : "right"} align="start" sideOffset={14} alignOffset={-6} className={flyoutClass}>
        <div className="flex items-center gap-2.5 px-2.5 pb-1.5 pt-1.5">
          <item.icon className="size-[18px] shrink-0 text-[var(--color-ink)]/80" strokeWidth={1.65} />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--color-ink)]">{item.title}</p>
          <BadgePill item={item} />
        </div>
        <div className="flex max-h-[min(70vh,560px)] flex-col gap-0.5 overflow-y-auto scrollbar-hide">
          {children.map((child, index) => {
            const active = !!child.href && isNavItemHrefActive(pathname, child.href, child.exactHref);
            const showHeading = labelled && child.subgroup && child.subgroup !== children[index - 1]?.subgroup;
            return (
              <div key={child.id} className="flex flex-col">
                {showHeading ? (
                  <SectionLabel className="px-2.5 pb-1 pt-3">{t(`sidebar.sub.${child.subgroup}` as MessageKey)}</SectionLabel>
                ) : null}
                <Link
                  href={child.href ?? "#"}
                  onClick={() => {
                    setOpen(false);
                    onNavigate?.();
                  }}
                  onNavigate={(event) => {
                    if (!onSelectHref || !child.href) return;
                    event.preventDefault();
                    onSelectHref(child.href);
                  }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "erp-nav-item erp-nav-item--child flex w-full items-center gap-3 px-2.5 text-start text-sm font-medium text-[var(--color-ink)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-violet-deep)]",
                    active && "erp-nav-item--active !font-semibold"
                  )}
                >
                  <child.icon className={cn("size-[18px] shrink-0", active ? "text-current" : "text-[var(--color-muted-on-field)]")} strokeWidth={1.65} />
                  <span className="min-w-0 flex-1 leading-[1.3]">{child.title}</span>
                </Link>
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RailPins({
  entries,
  pathname,
  onNavigate,
  onSelectHref,
  rtl,
}: {
  entries: NavEntry[];
  pathname: string;
  onNavigate?: () => void;
  onSelectHref?: (href: string) => void;
  rtl: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger openOnHover delay={120} closeDelay={140} aria-label={t("sidebar.pinned")} className={railTileClass}>
        <Pin className="size-5" strokeWidth={1.65} />
      </PopoverTrigger>
      <PopoverContent side={rtl ? "left" : "right"} align="start" sideOffset={14} alignOffset={-6} className={flyoutClass}>
        <div className="flex items-center gap-2.5 px-2.5 pb-1.5 pt-1.5">
          <Pin className="size-[18px] shrink-0 text-[var(--color-ink)]/80" strokeWidth={1.65} />
          <p className="text-sm font-semibold text-[var(--color-ink)]">{t("sidebar.pinned")}</p>
        </div>
        {entries.length ? (
          entries.map((entry) => {
            const active = isNavItemHrefActive(pathname, entry.href, entry.exactHref);
            return (
              <Link
                key={entry.href}
                href={entry.href}
                onClick={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
                onNavigate={(event) => {
                  if (!onSelectHref) return;
                  event.preventDefault();
                  onSelectHref(entry.href);
                }}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "erp-nav-item erp-nav-item--child flex w-full items-center gap-3 px-2.5 text-start text-sm font-medium text-[var(--color-ink)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-violet-deep)]",
                  active && "erp-nav-item--active !font-semibold"
                )}
              >
                <entry.icon className={cn("size-[18px] shrink-0", active ? "text-current" : "text-[var(--color-muted-on-field)]")} strokeWidth={1.65} />
                <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                {entry.parent ? <span className="shrink-0 text-xs text-[var(--color-muted-on-field)]">{entry.parent}</span> : null}
              </Link>
            );
          })
        ) : (
          <p className="px-2.5 pb-2 pt-1 text-[13px] leading-[18px] text-[var(--color-muted-on-field)]">{t("sidebar.pinnedEmpty")}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function SidebarNav({
  className = "",
  tenantId = null,
  companyName,
  companyLogoUrl = null,
  userId,
  userName,
  userRole,
  userAvatarStyle = "lilac",
  navGroups,
  permissionKeys,
  permissionBypass = false,
  initialPins,
  onNavigate,
  activePathname,
  onSelectHref,
  collapsed = false,
  drawer = false,
  onToggleCollapse,
  workspaceSubtitle,
  profileHref = "/settings/profile",
  assistantEnabled = false,
  searchMode = "erp",
}: {
  className?: string;
  tenantId?: string | null;
  companyName: string;
  companyLogoUrl?: string | null;
  userId: string;
  userName: string;
  userRole: string;
  userAvatarStyle?: AvatarStyleId;
  navGroups: NavGroupData[];
  permissionKeys?: PermissionKey[];
  permissionBypass?: boolean;
  /** Pinned links loaded with the layout, so the sidebar paints them without a request. */
  initialPins?: string[];
  onNavigate?: () => void;
  /** Optimistic active pathname while a sidebar route transition is in flight. */
  activePathname?: string;
  /** Intercepts unmodified in-app sidebar link navigations for instant feedback. */
  onSelectHref?: (href: string) => void;
  collapsed?: boolean;
  drawer?: boolean;
  onToggleCollapse?: () => void;
  workspaceSubtitle?: string;
  profileHref?: string | null;
  /** Show the ERP assistant orb in the footer when the signed-in user can ask. */
  assistantEnabled?: boolean;
  searchMode?: CommandSearchMode;
}) {
  const { t, locale } = useI18n();
  const committedPathname = usePathname();
  const pathname = activePathname ?? committedPathname;
  const router = useLoadingRouter();
  const activeGroupId = useMemo(
    () => findOpenNavParentId(pathname, navGroups) ?? findOpenGroupId(pathname),
    [pathname, navGroups]
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchPrefill, setSearchPrefill] = useState<OpenCommandPaletteDetail | null>(null);
  const [isApple, setIsApple] = useState(true);
  const panelRef = useRef<HTMLDivElement>(null);
  const lastRecordedRef = useRef<string | null>(null);
  const searchOpenRef = useRef(searchOpen);
  const layoutEditor = useSidebarLayoutOptional();
  const reordering = !!layoutEditor?.editing && !collapsed;
  const rail = collapsed && !drawer;
  const canPin = searchMode === "erp";
  const rtl = isRtlLocale(locale);
  const commandScope =
    searchMode === "platform"
      ? `${userId}:platform`
      : tenantId
        ? `${userId}:${tenantId}`
        : `${userId}:erp`;
  const { pins, toggle: togglePin } = useSidebarPins(userId, initialPins);
  const { recordVisit } = useCommandRecents(commandScope);

  const entries = useMemo(() => flattenNavEntries(navGroups), [navGroups]);
  const pinnedEntries = useMemo(
    () => pins.map((href) => entries.find((entry) => entry.href === href)).filter((entry): entry is NavEntry => !!entry),
    [pins, entries]
  );
  const quickCreate = useMemo(
    () => availableQuickCreate(entries, { permissionKeys, permissionBypass }),
    [entries, permissionKeys, permissionBypass],
  );
  const allQuickCreate = useMemo(
    () => availableQuickCreate(entries, { includeSecondary: true, permissionKeys, permissionBypass }),
    [entries, permissionKeys, permissionBypass],
  );
  const shortcutLabel = isApple ? "⌘K" : "Ctrl K";

  useEffect(() => {
    searchOpenRef.current = searchOpen;
  }, [searchOpen]);

  useEffect(() => {
    setIsApple(/(Mac|iPhone|iPad|iPod)/i.test(navigator.platform || navigator.userAgent));
  }, []);

  useEffect(() => {
    if (drawer) return;
    const visitKey = `${commandScope}:${committedPathname}`;
    if (lastRecordedRef.current === visitKey) return;
    const match = entries.find((entry) => entry.href === committedPathname);
    if (!match) return;
    lastRecordedRef.current = visitKey;
    recordVisit({
      href: match.href,
      title: match.title,
      subtitle: match.parent || undefined,
      kind: "page",
    });
  }, [drawer, commandScope, committedPathname, entries, recordVisit]);

  useEffect(() => {
    setOpenId(activeGroupId);
  }, [activeGroupId]);

  useEffect(() => {
    if (collapsed) setOpenId(null);
  }, [collapsed]);

  // Reordering needs the full list, so editing opens a collapsed rail.
  const editingLayout = !!layoutEditor?.editing;
  useEffect(() => {
    if (editingLayout && collapsed && !drawer) onToggleCollapse?.();
    // Only react to edit mode starting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingLayout]);

  // Keep the current page in view when a long list opens or the route changes.
  useEffect(() => {
    if (rail) return;
    const frame = requestAnimationFrame(() => {
      // A pinned link stays where it is at the top. Its group child also matches the page, so don't scroll to that.
      if (panelRef.current?.querySelector("[data-pinned-nav] [aria-current='page']")) return;
      const openMatch = panelRef.current?.querySelector<HTMLElement>(
        ".erp-nav-panel[data-open='true'] [aria-current='page']"
      );
      const topMatches = panelRef.current?.querySelectorAll<HTMLElement>("[aria-current='page']") ?? [];
      const topMatch = [...topMatches].find((el) => !el.closest(".erp-nav-panel"));
      const target = openMatch ?? topMatch;
      target?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, openId, rail]);

  // ⌘K or / opens search, [ toggles the rail. Only the desktop sidebar owns shortcuts.
  useEffect(() => {
    if (drawer) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
        return;
      }
      if (searchOpenRef.current) return;
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      if (event.target instanceof Element && event.target.closest("[role='dialog'], [role='alertdialog']")) return;
      if (event.key === "/") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === "[" && onToggleCollapse) {
        onToggleCollapse();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawer, onToggleCollapse]);

  useEffect(() => {
    if (drawer) return;
    function onBridgeOpen(event: Event) {
      const detail = (event as CustomEvent<OpenCommandPaletteDetail>).detail ?? {};
      setSearchPrefill(detail);
      setSearchOpen(true);
    }
    window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, onBridgeOpen);
    return () => window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, onBridgeOpen);
  }, [drawer]);

  const goTo = useCallback(
    (href: string) => {
      const proceed = () => {
        if (onSelectHref) onSelectHref(href);
        else router.push(href);
        onNavigate?.();
      };
      if (searchMode === "erp") {
        if (allowInvoiceNavigation(proceed)) proceed();
      } else {
        proceed();
      }
    },
    [router, onNavigate, onSelectHref, searchMode]
  );

  const sidebarDir = localeToDir(locale);

  return (
    <div
      dir={sidebarDir}
      className={cn(
        "erp-sidebar-panel relative h-full w-full overflow-clip bg-transparent font-sans",
        drawer && "max-w-full",
        className
      )}
    >
      {/* Both desktop views stay mounted at fixed widths so text never re-wraps while the shell glides between rail and expanded. */}
      {!drawer ? (
        <div
          inert={!rail || undefined}
          aria-hidden={!rail || undefined}
          className="erp-sidebar-rail scrollbar-hide absolute inset-y-0 start-0 z-10 flex h-full w-[var(--sidebar-width-rail)] flex-col overflow-y-auto overscroll-y-none bg-transparent"
        >
          <div className="erp-glass erp-glass--top sticky top-0 z-10 px-4 pb-2.5 pt-3">
            <div className="flex items-center justify-center gap-1.5">
              <WorkspaceSwitcher
                companyName={companyName}
                companyLogoUrl={companyLogoUrl}
                workspaceSubtitle={workspaceSubtitle}
                collapsed
              />
            </div>

            <TooltipProvider delay={350}>
              <div className="mt-2.5 flex flex-col items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger render={<div className="flex" />}>
                    <button
                      type="button"
                      suppressHydrationWarning
                      onClick={() => setSearchOpen(true)}
                      aria-label={t("sidebar.searchLabel")}
                      className="erp-cmdk-trigger flex h-10 w-12 shrink-0 items-center justify-center rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-[#507DF5]/50 motion-safe:active:scale-[0.96]"
                    >
                      <Search className="size-5 text-[var(--color-muted-on-field)]" strokeWidth={1.75} aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side={rtl ? "left" : "right"} sideOffset={10}>
                    {t("sidebar.searchLabel")} {shortcutLabel}
                  </TooltipContent>
                </Tooltip>
                <QuickCreateMenu items={quickCreate} rail rtl={rtl} onNavigate={onNavigate} onSelectHref={onSelectHref} />
                {canPin ? <RailPins entries={pinnedEntries} pathname={pathname} onNavigate={onNavigate} onSelectHref={onSelectHref} rtl={rtl} /> : null}
              </div>
            </TooltipProvider>
          </div>

          <TooltipProvider delay={350}>
            <nav className="flex flex-1 flex-col items-center px-4 pb-3 pt-1">
              {navGroups.map((group, idx) => (
                <div key={idx} className="flex flex-col items-center gap-0.5">
                  {idx > 0 ? <span aria-hidden className="my-1.5 h-px w-6 bg-[var(--color-border-subtle)]" /> : null}
                  {group.items.map((item) =>
                    item.children?.length ? (
                      <RailGroup key={item.id} item={item} pathname={pathname} onNavigate={onNavigate} onSelectHref={onSelectHref} rtl={rtl} />
                    ) : (
                      <RailLeaf key={item.id} item={item} pathname={pathname} onNavigate={onNavigate} onSelectHref={onSelectHref} rtl={rtl} />
                    )
                  )}
                </div>
              ))}
            </nav>
          </TooltipProvider>

          <SidebarFooter
            userId={userId}
            userName={userName}
            userRole={userRole}
            userAvatarStyle={userAvatarStyle}
            collapsed
            drawer={false}
            profileHref={profileHref}
            onNavigate={onNavigate}
            onSelectHref={onSelectHref}
            assistantEnabled={assistantEnabled}
          />
        </div>
      ) : null}

      <div
        ref={panelRef}
        inert={rail || undefined}
        aria-hidden={rail || undefined}
        className={cn(
          "scrollbar-hide relative z-10 flex h-full flex-col overflow-y-auto overscroll-y-none bg-transparent",
          drawer ? "w-full max-w-full" : "w-[var(--sidebar-width-expanded)] shrink-0",
          rail && "pointer-events-none"
        )}
      >
        <div className="erp-sidebar-pane-header erp-glass erp-glass--top sticky top-0 z-10 px-4 pb-2.5 pt-3">
          <div className={cn("flex items-center gap-1.5", drawer && "pe-10")}>
            <WorkspaceSwitcher
              className="min-w-0 flex-1"
              companyName={companyName}
              companyLogoUrl={companyLogoUrl}
              workspaceSubtitle={workspaceSubtitle}
              collapsed={false}
            />
            {onToggleCollapse && !drawer ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                suppressHydrationWarning
                className="erp-sidebar-collapse-btn relative inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-[var(--color-muted-on-field)] outline-none before:absolute before:-inset-1 before:content-[''] hover:bg-[var(--color-field)] hover:text-[var(--color-ink)] focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] active:scale-[0.96]"
                aria-label={t("sidebar.collapse")}
                title={`${t("sidebar.collapse")} [`}
              >
                <PanelLeftClose className="icon-directional size-[17px]" strokeWidth={1.7} />
              </button>
            ) : null}
          </div>

          {!reordering ? (
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label={t("sidebar.searchLabel")}
                className="erp-cmdk-trigger flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-[11px] ps-2.5 pe-1.5 text-start text-[13px] font-medium text-[var(--color-muted-on-field)] outline-none focus-visible:ring-2 focus-visible:ring-[#507DF5]/50 motion-safe:active:scale-[0.985]"
              >
                <Search className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{t("sidebar.searchShort")}</span>
                {!drawer ? (
                  <kbd className="erp-cmdk-kbd hidden shrink-0 rounded-[6px] px-1.5 py-0.5 font-sans text-[10.5px] font-semibold leading-none tracking-[0.02em] md:inline">
                    {shortcutLabel}
                  </kbd>
                ) : null}
              </button>
              <QuickCreateMenu items={quickCreate} rail={false} rtl={rtl} onNavigate={onNavigate} onSelectHref={onSelectHref} />
            </div>
          ) : null}
        </div>

        <div className={cn("erp-sidebar-pane-body flex flex-1 flex-col px-4", reordering ? "min-h-0 px-4" : "gap-0.5 pb-3 pt-2")}>
          {reordering && layoutEditor ? (
            <SidebarReorderList groups={navGroups} onMove={layoutEditor.moveSibling} />
          ) : (
            <>
              {drawer || !canPin ? null : (
                <PinnedRows entries={pinnedEntries} pathname={pathname} onNavigate={onNavigate} onSelectHref={onSelectHref} onTogglePin={togglePin} />
              )}
              {navGroups.map((group, idx) => (
                <div key={idx} className="flex flex-col gap-0.5">
                  {group.headingId ? <SectionLabel>{t(`sidebar.section.${group.headingId}` as MessageKey)}</SectionLabel> : null}
                  {group.items.map((item) => (
                    <NavItem
                      key={item.id}
                      item={item}
                      pathname={pathname}
                      onNavigate={onNavigate}
                      onSelectHref={onSelectHref}
                      openId={openId}
                      onToggleOpen={setOpenId}
                      drawer={drawer}
                      canPin={canPin}
                      pins={pins}
                      onTogglePin={togglePin}
                    />
                  ))}
                </div>
              ))}
            </>
          )}
        </div>

        <SidebarFooter
          userId={userId}
          userName={userName}
          userRole={userRole}
          userAvatarStyle={userAvatarStyle}
          collapsed={false}
          drawer={drawer}
          profileHref={profileHref}
          onNavigate={onNavigate}
          onSelectHref={onSelectHref}
          assistantEnabled={assistantEnabled}
        />
      </div>

      <SidebarSearchDialog
        open={searchOpen}
        onOpenChange={(next) => {
          setSearchOpen(next);
          if (!next) setSearchPrefill(null);
        }}
        userId={userId}
        tenantId={tenantId}
        pathname={pathname}
        entries={entries}
        pinned={pinnedEntries}
        pins={pins}
        onTogglePin={togglePin}
        create={allQuickCreate}
        onGo={goTo}
        onToggleCollapse={onToggleCollapse}
        onDismissDrawer={drawer ? onNavigate : undefined}
        assistantEnabled={assistantEnabled}
        searchMode={searchMode}
        permissionKeys={permissionKeys}
        permissionBypass={permissionBypass}
        initialQuery={searchPrefill?.query}
        initialScope={searchPrefill?.scope}
      />
    </div>
  );
}

function SignOutControl({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <LoadingActionForm action={logout} className="flex shrink-0">
      <button
        type="submit"
        suppressHydrationWarning
        aria-label={t("sidebar.signOut")}
        title={t("sidebar.signOut")}
        className={cn("inline-flex size-10 items-center justify-center rounded-[16px] text-[var(--color-ink-2)] transition-[transform,background-color,color] duration-200 hover:bg-[var(--color-danger-tint)] hover:text-destructive active:scale-[0.96]", className)}
      >
        <LogOut className="size-4" strokeWidth={1.65} />
      </button>
    </LoadingActionForm>
  );
}

function SidebarFooter({
  userId,
  userName,
  userRole,
  userAvatarStyle,
  collapsed,
  drawer,
  profileHref,
  onNavigate,
  onSelectHref,
  assistantEnabled,
}: {
  userId: string;
  userName: string;
  userRole: string;
  userAvatarStyle: AvatarStyleId;
  collapsed: boolean;
  drawer: boolean;
  profileHref: string | null;
  onNavigate?: () => void;
  onSelectHref?: (href: string) => void;
  assistantEnabled: boolean;
}) {
  const { t, locale } = useI18n();
  const [railMenuOpen, setRailMenuOpen] = useState(false);
  const rtl = isRtlLocale(locale);
  const rail = collapsed && !drawer;
  const role = translateRole(locale, userRole);
  const profileTitle = `${userName} · ${role}`;
  const profileClassName = cn(
    "erp-sidebar-footer-profile flex min-w-0 items-center rounded-[16px]",
    profileHref && "transition-[transform,background-color] duration-200 active:scale-[0.96]",
    rail
      ? cn("size-10 justify-center", profileHref && "hover:bg-[var(--color-field)]")
      : cn(
          "min-h-10 w-full gap-2 px-1.5 py-1",
          rtl && "flex-row-reverse",
          profileHref && "hover:bg-[var(--color-field)]"
        )
  );
  const avatar = (
    <DicebearAvatar
      userId={userId}
      avatarStyle={userAvatarStyle}
      size={32}
      alt=""
      fallbackInitial={userName}
      className="outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
    />
  );
  const profileBody = (
    <>
      {avatar}
      {rail ? null : (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-start">
          <p className="min-w-0 max-w-full truncate text-[14.5px] font-semibold leading-5 text-[var(--color-ink)]">{userName}</p>
          <p className="shrink-0 rounded-full bg-[var(--color-violet-soft)] px-2 py-px text-[11px] font-semibold leading-4 text-[var(--color-ink)]">{role}</p>
        </div>
      )}
    </>
  );
  const profile = profileHref ? (
    <Link
      href={profileHref}
      onClick={onNavigate}
      onNavigate={(event) => {
        if (!onSelectHref) return;
        event.preventDefault();
        onSelectHref(profileHref);
      }}
      className={profileClassName}
      title={profileTitle}
      aria-label={rail ? profileTitle : undefined}
    >
      {profileBody}
    </Link>
  ) : (
    <div className={profileClassName} title={profileTitle}>
      {profileBody}
    </div>
  );

  if (rail) {
    // One account menu replaces four stacked icons, so the rail fits short screens.
    return (
      <div className="erp-sidebar-footer erp-glass erp-glass--bottom sticky bottom-0 z-10 mt-auto flex flex-col items-center gap-1.5 px-4 pb-4 pt-3">
        <Popover open={railMenuOpen} onOpenChange={setRailMenuOpen}>
          <PopoverTrigger
            aria-label={profileTitle}
            title={profileTitle}
            className="flex size-10 items-center justify-center rounded-[16px] outline-none transition-[transform,background-color] duration-200 hover:bg-[var(--color-field)] focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] active:scale-[0.96]"
          >
            {avatar}
          </PopoverTrigger>
          <PopoverContent side={rtl ? "left" : "right"} align="end" sideOffset={14} className={cn(flyoutClass, "w-64")}>
            {(() => {
              const who = (
                <>
                  {avatar}
                  <div className="min-w-0 flex-1 text-start">
                    <p className="line-clamp-2 text-sm font-semibold leading-[18px] text-[var(--color-ink)]">{userName}</p>
                    <p className="mt-1 inline-block rounded-lg bg-[var(--color-violet-soft)] px-2 py-0.5 text-[11.5px] font-semibold leading-4 text-[var(--color-ink)]">{role}</p>
                  </div>
                  {profileHref ? <ChevronRight className="icon-directional size-4 shrink-0 text-[var(--color-muted-on-field)]" strokeWidth={1.65} /> : null}
                </>
              );
              return profileHref ? (
                <Link
                  href={profileHref}
                  onClick={() => {
                    setRailMenuOpen(false);
                    onNavigate?.();
                  }}
                  onNavigate={(event) => {
                    if (!onSelectHref) return;
                    event.preventDefault();
                    onSelectHref(profileHref);
                  }}
                  className="flex items-center gap-3 rounded-[16px] px-2 py-2 transition-colors hover:bg-[var(--color-field)]"
                >
                  {who}
                </Link>
              ) : (
                <div className="flex items-center gap-3 px-2 py-2">{who}</div>
              );
            })()}
            <div className="mt-1 flex items-center border-t border-[var(--color-border-subtle)] pt-2">
              <ThemeToggle compact dense />
              <LanguageToggle compact dense />
              <span className="ms-auto" />
              <SignOutControl />
            </div>
          </PopoverContent>
        </Popover>
        <ErpAssistantFooterButton enabled={assistantEnabled} drawer={drawer} onOpen={onNavigate} />
      </div>
    );
  }

  return (
    <div className="erp-sidebar-footer erp-sidebar-pane-footer erp-glass erp-glass--bottom sticky bottom-0 z-10 mt-auto px-4 pb-4 pt-3">
      {/* One row: profile, a menu for theme, language and sign out, then the assistant when enabled. */}
      <div className={cn("erp-sidebar-footer-actions flex w-full items-center gap-1.5", rtl && "flex-row-reverse")}>
        <div className="flex min-w-0 flex-1">{profile}</div>
        <Popover>
          <PopoverTrigger
            aria-label={t("sidebar.accountTools")}
            title={t("sidebar.accountTools")}
            className="flex size-9 shrink-0 items-center justify-center rounded-[14px] text-[var(--color-ink-2)] outline-none transition-[transform,background-color] duration-200 hover:bg-[var(--color-field)] focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] active:scale-[0.96] data-[popup-open]:bg-[var(--color-field)]"
          >
            <EllipsisVertical className="size-5" strokeWidth={1.65} />
          </PopoverTrigger>
          <PopoverContent side="top" align="end" sideOffset={8} className={cn(flyoutClass, "flex w-auto flex-row items-center gap-0.5 rounded-[18px] p-1.5")}>
            <ThemeToggle compact dense />
            <LanguageToggle compact dense />
            <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-[var(--color-border-subtle)]" />
            <SignOutControl />
          </PopoverContent>
        </Popover>
        <ErpAssistantFooterButton enabled={assistantEnabled} drawer={drawer} onOpen={onNavigate} />
      </div>
    </div>
  );
}

