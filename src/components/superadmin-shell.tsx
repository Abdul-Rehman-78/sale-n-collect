"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  FileCheck2,
  Layers3,
  Mail,
  MailCheck,
  MenuIcon,
  PanelLeftOpen,
  Settings,
  SlidersHorizontal,
  Sparkles,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidebarNav } from "@/components/ui/dashboard-sidebar";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import type { NavGroupData } from "@/lib/nav-types";
import {
  getSuperadminBackHref,
  getSuperadminBreadcrumbSegments,
  getSuperadminCompanyTenantId,
  getSuperadminMobileTitle,
  type SuperadminBreadcrumbSegment,
} from "@/lib/superadmin-breadcrumb";
import { lookupSuperadminCompanyName } from "@/lib/superadmin-company-name";
import { SuperadminHeaderSlotProvider } from "@/components/superadmin/superadmin-header-actions";
import { SuperadminRouteSkeleton } from "@/components/superadmin/superadmin-route-skeleton";
import { useOptimisticNavigation } from "@/lib/loading/use-optimistic-navigation";
import { cn } from "@/lib/utils";

const SIDEBAR_STORAGE_KEY = "jadeedx-platform-sidebar-collapsed";

const PLATFORM_NAV: NavGroupData[] = [
  {
    items: [
      { id: "companies", title: "Companies", icon: Building2, href: "/superadmin/companies" },
      { id: "analytics", title: "Analytics", icon: BarChart3, href: "/superadmin/analytics" },
      { id: "approvals", title: "Approvals", icon: FileCheck2, href: "/superadmin/approvals" },
      { id: "plans", title: "Plans", icon: Layers3, href: "/superadmin/plans" },
      { id: "templates", title: "Templates", icon: MailCheck, href: "/superadmin/templates" },
      {
        id: "settings",
        title: "Settings",
        icon: Settings,
        children: [
          {
            id: "settings-general",
            title: "General",
            icon: SlidersHorizontal,
            href: "/superadmin/settings",
            exactHref: true,
          },
          {
            id: "settings-ai",
            title: "AI Providers",
            icon: Sparkles,
            href: "/superadmin/settings/ai",
          },
          {
            id: "settings-email",
            title: "Email",
            icon: Mail,
            href: "/superadmin/settings/email",
          },
        ],
      },
    ],
  },
];

function PlatformSidebar({
  userId,
  userName,
  userRole,
  userAvatarStyle,
  activePathname,
  onSelectHref,
  collapsed = false,
  drawer = false,
  onToggleCollapse,
  onNavigate,
}: {
  userId: string;
  userName: string;
  userRole: string;
  userAvatarStyle: AvatarStyleId;
  activePathname: string;
  onSelectHref: (href: string) => void;
  collapsed?: boolean;
  drawer?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}) {
  return (
    <SidebarNav
      className={drawer ? "erp-sidebar-panel--drawer h-full w-full border-none" : "h-full border-none"}
      companyName="Sales n Collect"
      companyLogoUrl="/branding/jadeedx-erp-logo.svg"
      userId={userId}
      userName={userName}
      userRole={userRole}
      userAvatarStyle={userAvatarStyle}
      navGroups={PLATFORM_NAV}
      activePathname={activePathname}
      onSelectHref={onSelectHref}
      collapsed={collapsed}
      drawer={drawer}
      onToggleCollapse={onToggleCollapse}
      onNavigate={onNavigate}
      workspaceSubtitle="Platform"
      profileHref="/superadmin/profile"
      searchMode="platform"
    />
  );
}

function CrumbLabel({
  segment,
  isLast,
  onSelectHref,
}: {
  segment: SuperadminBreadcrumbSegment;
  isLast: boolean;
  onSelectHref?: (href: string) => void;
}) {
  const className = cn(
    "min-w-0",
    isLast ? "truncate font-semibold text-[var(--color-ink)]" : "shrink-0 text-[var(--color-muted-on-field)]"
  );
  if (!isLast && segment.href) {
    return (
      <Link
        href={segment.href}
        onNavigate={(event) => {
          if (!onSelectHref) return;
          event.preventDefault();
          onSelectHref(segment.href!);
        }}
        className={cn(className, "hover:text-[var(--color-ink)]")}
        title={segment.label}
      >
        {segment.label}
      </Link>
    );
  }
  return (
    <span className={className} title={segment.label}>
      {segment.label}
    </span>
  );
}

export function SuperadminShell({
  children,
  userId,
  userName,
  userRole,
  userAvatarStyle = "lilac",
  companyName,
  breadcrumbTenantId,
  headerActions,
  bottomBar,
}: {
  children: React.ReactNode;
  userId: string;
  userName: string;
  userRole: string;
  userAvatarStyle?: AvatarStyleId;
  /** Company display name for the detail breadcrumb. Null when the layout could not read the path. */
  companyName?: string | null;
  /** Tenant the layout resolved `companyName` for. Ignored when it does not match the current path. */
  breadcrumbTenantId?: string | null;
  /** List controls rendered on the sticky header row, beside the breadcrumb. */
  headerActions?: React.ReactNode;
  bottomBar?: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const { displayedPath, pendingPath, navigateTo } = useOptimisticNavigation(pathname);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarAnimated, setSidebarAnimated] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const [headerSubrowSlot, setHeaderSubrowSlot] = useState<HTMLDivElement | null>(null);
  const [fetchedName, setFetchedName] = useState<{ id: string; name: string } | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const pane = paneRef.current;
    const header = headerRef.current;
    if (!pane || !header) return;
    const sync = () => {
      const height = Math.round(header.getBoundingClientRect().height);
      if (height > 0) pane.style.setProperty("--erp-header-h", `${height}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    return () => {
      observer.disconnect();
      pane.style.removeProperty("--erp-header-h");
    };
  }, []);

  const detailTenantId = getSuperadminCompanyTenantId(displayedPath);
  const layoutHasThisTenant = Boolean(detailTenantId) && breadcrumbTenantId === detailTenantId;
  const layoutName = layoutHasThisTenant ? companyName?.trim() || null : null;
  const resolvedCompanyName = layoutName ?? (fetchedName?.id === detailTenantId ? fetchedName.name : null);

  // The company name lives in the detail page header card, so the trail keeps its static segments.
  const segments = useMemo(() => getSuperadminBreadcrumbSegments(displayedPath), [displayedPath]);

  const mobileTitle =
    detailTenantId && resolvedCompanyName ? resolvedCompanyName : getSuperadminMobileTitle(displayedPath);
  const backHref = useMemo(() => getSuperadminBackHref(displayedPath), [displayedPath]);
  const breadcrumb = ["Platform", ...segments.map((segment) => segment.label)].join(" / ");

  function handleBack() {
    if (backHref == null) return;
    navigateTo(backHref);
  }

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (stored === "true") setSidebarCollapsed(true);
    } catch {
      /* ignore */
    }
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setSidebarAnimated(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);

  useEffect(() => {
    if (!detailTenantId || layoutHasThisTenant) return;
    let cancelled = false;
    lookupSuperadminCompanyName(detailTenantId)
      .then((name) => {
        if (!cancelled && name) setFetchedName({ id: detailTenantId, name });
      })
      .catch(() => {
        /* keep the tenant id placeholder */
      });
    return () => {
      cancelled = true;
    };
  }, [detailTenantId, layoutHasThisTenant]);

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const sidebarProps = {
    userId,
    userName,
    userRole,
    userAvatarStyle,
    activePathname: displayedPath,
    onSelectHref: navigateTo,
  };

  return (
    <div className="erp-app-root flex h-dvh max-h-dvh overflow-hidden bg-[var(--color-canvas)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-popover focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-popover-foreground focus:shadow-md"
      >
        Skip to main content
      </a>
      <div className="erp-sidebar-shell hidden h-full shrink-0 p-3 pr-0 md:block">
        <aside
          data-collapsed={sidebarCollapsed || undefined}
          data-sidebar-animated={sidebarAnimated || undefined}
          className={cn(
            "erp-sidebar-aside erp-surface-panel relative h-full overflow-clip",
            sidebarCollapsed ? "w-[var(--sidebar-width-rail)]" : "w-[var(--sidebar-width-expanded)]"
          )}
        >
          <PlatformSidebar {...sidebarProps} collapsed={sidebarCollapsed} onToggleCollapse={toggleSidebar} />
        </aside>
      </div>

      <div
        ref={paneRef}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden [--erp-header-h:var(--topbar-height-desktop)]"
      >
        <header
          ref={headerRef}
          className="sticky top-0 z-20 flex shrink-0 flex-col bg-[var(--color-canvas)] px-4 @container/platform-topbar md:absolute md:inset-x-0 md:top-0 md:bg-[var(--color-canvas)]/75 md:pl-5 md:pr-8 md:backdrop-blur-md supports-[backdrop-filter]:md:bg-[var(--color-canvas)]/55"
        >
          <div className="flex min-h-[var(--topbar-height-mobile)] w-full flex-wrap items-center gap-x-3 gap-y-1 md:min-h-[var(--topbar-height-desktop)] md:flex-nowrap md:gap-y-0 md:py-1">
          <div className="flex h-[var(--topbar-height-mobile)] w-full min-w-0 items-center gap-2 @min-[44rem]/platform-topbar:h-auto @min-[44rem]/platform-topbar:w-auto @min-[44rem]/platform-topbar:flex-1 sm:gap-3 md:h-auto md:w-auto md:flex-1">
            <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 rounded-lg border-0 bg-transparent shadow-none hover:bg-[var(--color-field)] md:hidden"
                    aria-label="Open menu"
                  />
                }
              >
                <MenuIcon className="size-5" strokeWidth={1.75} />
              </SheetTrigger>
              <SheetContent
                side="left"
                showCloseButton={false}
                className="w-[min(92vw,320px)] max-w-full border-[var(--color-border-subtle)] p-0 shadow-[var(--drawer-shadow,0_12px_32px_rgb(20_20_20_/_16%))]"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>Sales n Collect</SheetTitle>
                </SheetHeader>
                <PlatformSidebar {...sidebarProps} drawer onNavigate={() => setMobileNavOpen(false)} />
                <SheetClose
                  aria-label="Close menu"
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      className="absolute top-3 end-3 z-10 size-10 rounded-full border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)] shadow-none hover:bg-[var(--color-field)]"
                    />
                  }
                >
                  <XIcon className="size-4" strokeWidth={1.65} aria-hidden />
                </SheetClose>
              </SheetContent>
            </Sheet>

            <div className="flex shrink-0 items-center gap-2">
              {reduceMotion || !sidebarAnimated ? (
                sidebarCollapsed ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="erp-sidebar-expand-btn hidden size-9 shrink-0 rounded-full border-[var(--color-border-subtle)] bg-card md:inline-flex"
                    aria-label="Expand sidebar"
                    onClick={toggleSidebar}
                  >
                    <PanelLeftOpen className="size-4" strokeWidth={1.75} />
                  </Button>
                ) : null
              ) : (
                <AnimatePresence initial={false}>
                  {sidebarCollapsed ? (
                    <motion.div
                      key="sidebar-expand"
                      className="hidden overflow-hidden md:block"
                      initial={{ width: 0, opacity: 0 }}
                      animate={{
                        width: 36,
                        opacity: 1,
                        transition: {
                          width: { duration: 0.36, ease: [0.22, 1, 0.36, 1] },
                          opacity: { duration: 0.21, ease: [0.22, 1, 0.36, 1], delay: 0.105 },
                        },
                      }}
                      exit={{
                        width: 0,
                        opacity: 0,
                        transition: {
                          width: { duration: 0.36, ease: [0.22, 1, 0.36, 1] },
                          opacity: { duration: 0.095, ease: [0.4, 0, 1, 1] },
                        },
                      }}
                    >
                      <motion.div
                        initial={{ x: -8, scale: 0.94 }}
                        animate={{
                          x: 0,
                          scale: 1,
                          transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1], delay: 0.095 },
                        }}
                        exit={{
                          x: -8,
                          scale: 0.94,
                          transition: { duration: 0.13, ease: [0.4, 0, 1, 1] },
                        }}
                      >
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="erp-sidebar-expand-btn size-9 shrink-0 rounded-full border-[var(--color-border-subtle)] bg-card"
                          aria-label="Expand sidebar"
                          onClick={toggleSidebar}
                        >
                          <PanelLeftOpen className="size-4" strokeWidth={1.75} />
                        </Button>
                      </motion.div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              )}

              {backHref ? (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="hidden size-9 shrink-0 rounded-full border-[var(--color-border-subtle)] bg-card md:inline-flex"
                  aria-label="Go back"
                  onClick={handleBack}
                >
                  <ArrowLeft className="size-4" strokeWidth={1.75} />
                </Button>
              ) : null}
            </div>

            <div className="min-w-0 flex-1 md:hidden">
              <p className="truncate text-base font-semibold leading-snug text-[var(--color-ink)]" title={mobileTitle}>
                {mobileTitle}
              </p>
            </div>

            <nav
              aria-label="Breadcrumb"
              className="hidden min-w-0 flex-1 flex-nowrap items-center gap-x-2 overflow-hidden text-sm md:flex md:min-w-[20rem]"
            >
              <span className="shrink-0 text-[var(--color-muted-on-field)]" title="Platform">
                Platform
              </span>
              {segments.map((segment, index) => {
                const isLast = index === segments.length - 1;
                return (
                  <span
                    key={`${segment.href ?? segment.label}-${index}`}
                    className={cn("flex min-w-0 items-center gap-2", !isLast && "shrink-0")}
                  >
                    <span className="shrink-0 text-[var(--color-muted-on-field)]" aria-hidden>
                      /
                    </span>
                    <CrumbLabel segment={segment} isLast={isLast} onSelectHref={navigateTo} />
                  </span>
                );
              })}
            </nav>
          </div>

          {headerActions ? (
            <div className="flex w-full min-w-0 items-center @min-[44rem]/platform-topbar:w-auto md:w-auto md:min-w-0">
              {headerActions}
            </div>
          ) : (
            <div ref={setHeaderSlot} className="contents empty:hidden" />
          )}
          </div>
          <div
            ref={setHeaderSubrowSlot}
            className="empty:hidden w-full min-w-0 border-t border-[var(--color-border-subtle)]/60 pb-2 pt-2.5 md:pb-2.5"
          />
        </header>

        <SuperadminHeaderSlotProvider
          slot={headerActions ? null : headerSlot}
          subrowSlot={headerSubrowSlot}
        >
          <main
            id="main-content"
            tabIndex={-1}
            className={cn(
              "scrollbar-hide min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain [overflow-anchor:none] erp-page-gutter pb-6 md:scroll-pt-[var(--erp-header-h)]",
              displayedPath === "/superadmin/companies"
                ? "pt-6 md:[zoom:0.9] md:pt-[calc(var(--erp-header-h)/0.9+1.5rem)]"
                : displayedPath === "/superadmin/templates"
                  ? "pt-6 md:pt-[calc(var(--erp-header-h)+1.5rem)] lg:overflow-hidden lg:pt-[calc(var(--erp-header-h)+0.375rem)] lg:pb-3"
                  : displayedPath.startsWith("/superadmin/companies/")
                    ? "pt-2 md:pt-[calc(var(--erp-header-h)+0.25rem)]"
                    : "pt-6 md:pt-[calc(var(--erp-header-h)+1.5rem)]",
              bottomBar && "erp-main-safe-bottom erp-main-with-bottom-bar"
            )}
          >
            <div className={cn("mx-auto w-full", displayedPath === "/superadmin/templates" ? "lg:h-full lg:min-h-0" : "max-w-[1200px]")}>
              {pendingPath ? <SuperadminRouteSkeleton pathname={pendingPath} /> : children}
            </div>
          </main>
        </SuperadminHeaderSlotProvider>

        {bottomBar}
      </div>

      <span className="sr-only" aria-hidden>
        {breadcrumb}
      </span>
    </div>
  );
}
