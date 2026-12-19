"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { ErpRouteSkeleton } from "@/components/loading/erp-route-skeleton";
import { usePathname } from "next/navigation";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { useOptimisticNavigation } from "@/lib/loading/use-optimistic-navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WhatsAppInboxRealtimeBridge } from "@/components/whatsapp/inbox/realtime-bridge";
import { toast } from "sonner";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, MenuIcon, PanelLeftOpen, XIcon } from "lucide-react";
import { getErpNavGroups } from "@/lib/erp-nav-groups";
import type { NavGroupData } from "@/lib/nav-types";
import {
  getErpBackHref,
} from "@/lib/erp-breadcrumb";
import { cn } from "@/lib/utils";
import { MobileHeaderActionsContext } from "@/components/mobile-header-actions";
import { SidebarNav } from "@/components/ui/dashboard-sidebar";
import { useSidebarLayoutOptional } from "@/components/sidebar-layout-provider";
import { applySidebarLayout } from "@/lib/sidebar-layout";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ErpAiAssistantWidget } from "@/components/erp-ai-assistant-widget";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { UserActivityTracker } from "@/components/activity/user-activity-tracker";
import { CollectionsImportPopup, CollectionsImportProvider } from "@/components/collections/collections-import-runner";
import { DocumentImportPopup } from "@/components/sales-import/document-import-popup";
import { setDocumentImportPath } from "@/components/sales-import/document-import-job";
import { allowInvoiceNavigation } from "@/components/sale-invoice/use-invoice-navigation-guard";
import { ensureErpHistoryTracking } from "@/lib/erp-history";
import { DashboardPeriodToggle } from "@/components/dashboard-period";
import { AppHeaderReferenceContext, AppHeaderSlotContext, AppHeaderTitleSlotContext } from "@/components/app-header-slot";
import type { AvatarStyleId } from "@/lib/avatar-styles";
import { filterNavGroupsForPermissions } from "@/lib/permissions/nav-filter";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { useI18n } from "@/components/language-provider";
import { translateNavGroups } from "@/lib/i18n/translate-nav";
import {
  getLocalizedBreadcrumbMobileTitle,
  getLocalizedBreadcrumbSegments,
} from "@/lib/i18n/breadcrumb";

const SIDEBAR_STORAGE_KEY = "jadeedx-sidebar-collapsed";

export function AppShell({
  children,
  tenantId = null,
  companyName,
  companyLogoUrl = null,
  userId,
  userName,
  userRole,
  userAvatarStyle = "lilac",
  navGroups: navGroupsProp,
  permissionKeys,
  permissionBypass = false,
  initialSidebarPins,
  askAiAllowed,
  bottomBar,
  whatsappInboxAvailable = false,
  whatsappInboxRealtimeEnabled = whatsappInboxAvailable,
  whatsappInboxLiveUpdates = false,
  whatsappInboxScope = "",
  fiscalizeApprovalsAvailable = false,
  fiscalizeApprovalPendingCount = 0,
  initialUnreadCount,
}: {
  children: React.ReactNode;
  tenantId?: string | null;
  companyName: string;
  /** Invoice print logo (Print Formats upload), shown in the sidebar workspace header. */
  companyLogoUrl?: string | null;
  userId: string;
  userName: string;
  userRole: string;
  userAvatarStyle?: AvatarStyleId;
  /** Prefer permissionKeys; nav with icons must be built on the client. */
  navGroups?: NavGroupData[];
  permissionKeys?: PermissionKey[];
  permissionBypass?: boolean;
  /** The user's pinned sidebar links, loaded by the ERP layout. */
  initialSidebarPins?: string[];
  askAiAllowed?: boolean;
  bottomBar?: React.ReactNode;
  /** Sidebar visibility can include the isolated sample-data preview. */
  whatsappInboxAvailable?: boolean;
  /** Live inbox updates stay disabled in preview mode. */
  whatsappInboxRealtimeEnabled?: boolean;
  /** False while live updates are paused (WHATSAPP_INBOX_LIVE_UPDATES not "on"): no socket, no background polling. */
  whatsappInboxLiveUpdates?: boolean;
  whatsappInboxScope?: string;
  /** Shows the Approvals sidebar link (fiscalize-approval requests). */
  fiscalizeApprovalsAvailable?: boolean;
  /** Pending requests assigned to this user — rendered as the sidebar badge count. */
  fiscalizeApprovalPendingCount?: number;
  /** Unread notification count read with the layout, so the bell makes no call when the page loads. */
  initialUnreadCount?: number;
}) {
  const pathname = usePathname();
  const { displayedPath, pendingPath, navigateTo } = useOptimisticNavigation(pathname);
  const router = useRouter();
  const { t, dir } = useI18n();
  const rtl = dir === "rtl";
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarAnimated, setSidebarAnimated] = useState(false);
  const [inboxUnread, setInboxUnread] = useState(0);
  const inboxChatState = useRef<{ conversationId: string | null; atLatest: boolean }>({ conversationId: null, atLatest: true });
  const inboxToastGroups = useRef(new Map<string, { id: string; count: number; expiresAt: number }>());
  const [inboxConversationOpen, setInboxConversationOpen] = useState(false);
  const [emailThreadOpen,setEmailThreadOpen]=useState(false);
  useEffect(()=>{const onThread=(event:Event)=>setEmailThreadOpen(Boolean((event as CustomEvent<{open:boolean}>).detail.open));window.addEventListener("email-inbox:thread",onThread);return()=>window.removeEventListener("email-inbox:thread",onThread);},[]);
  useEffect(() => {
    inboxToastGroups.current.clear();
    inboxChatState.current = { conversationId: null, atLatest: true };
    setInboxUnread(0);
  }, [whatsappInboxScope]);
  useEffect(() => {
    const onUnread = (event: Event) => setInboxUnread((event as CustomEvent<{ unread: number }>).detail.unread);
    const onChat = (event: Event) => {
      const detail = (event as CustomEvent<{ conversationId: string | null; atLatest: boolean }>).detail;
      inboxChatState.current = detail;
      setInboxConversationOpen(Boolean(detail.conversationId));
    };
    window.addEventListener("whatsapp-inbox:unread", onUnread);
    window.addEventListener("whatsapp-inbox:chat", onChat);
    return () => {
      window.removeEventListener("whatsapp-inbox:unread", onUnread);
      window.removeEventListener("whatsapp-inbox:chat", onChat);
    };
  }, []);
  useEffect(() => {
    if (pathname !== "/whatsapp/inbox") {
      inboxChatState.current = { conversationId: null, atLatest: true };
      setInboxConversationOpen(false);
      return;
    }
    const conversationId = new URL(window.location.href).searchParams.get("conversation");
    inboxChatState.current = { conversationId, atLatest: true };
    setInboxConversationOpen(Boolean(conversationId));
  }, [pathname]);
  useEffect(() => {
    const onMessage = (event: Event) => {
      const detail = (event as CustomEvent<{ event: string; payload: Record<string, unknown> }>).detail;
      if (detail.event !== "message.created") return;
      const message = detail.payload;
      if (message.direction !== "inbound" || !document.hasFocus() || document.visibilityState !== "visible") return;
      const conversation = message.conversation as { id?: string; profileName?: string; recipient?: string } | undefined;
      if (!conversation?.id || inboxChatState.current.conversationId === conversation.id) return;
      const text = (message.payload as { text?: string; caption?: string } | undefined)?.text
        ?? (message.payload as { caption?: string } | undefined)?.caption
        ?? t("inbox.newMessages");
      const now = Date.now();
      const previous = inboxToastGroups.current.get(conversation.id);
      const group = previous && previous.expiresAt > now
        ? { ...previous, count: previous.count + 1, expiresAt: now + 7000 }
        : { id: `whatsapp-${conversation.id}-${now}`, count: 1, expiresAt: now + 7000 };
      inboxToastGroups.current.set(conversation.id, group);
      for (const [id, value] of inboxToastGroups.current) {
        if (value.expiresAt <= now) inboxToastGroups.current.delete(id);
      }
      toast.message(conversation.profileName || `+${conversation.recipient ?? ""}`, {
        id: group.id,
        description: group.count > 1 ? t("inbox.groupedMessages", { count: group.count, latest: text }) : text,
        duration: 6500,
        action: {
          label: t("inbox.openChat"),
          onClick: () => {
            const proceed = () => router.push(`/whatsapp/inbox?conversation=${encodeURIComponent(conversation.id!)}`);
            if (allowInvoiceNavigation(proceed)) proceed();
          },
        },
      });
    };
    window.addEventListener("whatsapp-inbox:event", onMessage);
    return () => window.removeEventListener("whatsapp-inbox:event", onMessage);
  }, [router, t]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileHeaderActions, setMobileHeaderActions] = useState<React.ReactNode>(null);
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const [headerTitleSlot, setHeaderTitleSlot] = useState<HTMLSpanElement | null>(null);
  const [headerReference, setHeaderReference] = useState<{ pathname: string; reference: string } | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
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
  const reduceMotion = useReducedMotion();
  const sidebarLayout = useSidebarLayoutOptional();
  const activeSidebarLayout = sidebarLayout?.activeLayout;
  const navGroups = useMemo(() => {
    let groups =
      navGroupsProp ??
      getErpNavGroups(userRole, whatsappInboxAvailable, fiscalizeApprovalsAvailable, fiscalizeApprovalPendingCount);
    if (permissionKeys) {
      groups = filterNavGroupsForPermissions(groups, {
        keys: new Set(permissionKeys),
        isSuperadminBypass: permissionBypass,
      });
    }
    groups = applySidebarLayout(groups, activeSidebarLayout);
    groups = groups.map(g => ({ ...g, items: g.items.map(i => i.href === "/whatsapp/inbox" ? { ...i, title: t("inbox.title"), badge: inboxUnread || undefined } : i) }));
    return translateNavGroups(groups, t);
  }, [
    navGroupsProp,
    activeSidebarLayout,
    userRole,
    permissionKeys,
    permissionBypass,
    t,
    whatsappInboxAvailable,
    inboxUnread,
    fiscalizeApprovalsAvailable,
    fiscalizeApprovalPendingCount,
  ]);
  const breadcrumbSegments = useMemo(
    () => {
      const segments = getLocalizedBreadcrumbSegments(displayedPath, t);
      if (headerReference?.pathname === displayedPath) segments[segments.length - 1] = headerReference.reference;
      return segments;
    },
    [displayedPath, t, headerReference]
  );
  const activeTitle = useMemo(
    () => headerReference?.pathname === displayedPath ? headerReference.reference : getLocalizedBreadcrumbMobileTitle(displayedPath, t),
    [displayedPath, t, headerReference]
  );
  const isSaleInvoiceDetail = /^\/docs\/sale_invoice\/[^/]+/.test(displayedPath);
  const isDocumentDetail = /^\/docs\/[^/]+\/[^/]+/.test(displayedPath);
  const backHref = useMemo(() => getErpBackHref(displayedPath), [displayedPath]);
  const isHomeDashboard = displayedPath === "/";
  const isDocumentRecordPage = isDocumentDetail && !displayedPath.endsWith("/new");
  const isInsightsPage = displayedPath === "/ai";
  const isItemsWorkspace = displayedPath === "/maintain/items";
  const isMaintainImport = displayedPath === "/maintain/import";
  // Pages whose notification bell sits at the top right, after the header content (Insights, Items, Add Inventory, Maintain Import, Collections Import, WhatsApp Billing, Email Billing, Invoice Templates).
  const hasTopRightBell = isInsightsPage || isItemsWorkspace || displayedPath === "/add-inventory" || isMaintainImport || displayedPath === "/collections/import" || displayedPath === "/collections/board" || displayedPath === "/collections/whatsapp" || displayedPath === "/collections/email" ||displayedPath === "/collections/templates" || displayedPath === "/maintain/print-formats";
  const isCollectionsImport = displayedPath === "/collections/import";
  const isReceivablesWorkspace = displayedPath === "/collections/receivables";
  const isCollectionsBoard = displayedPath === "/collections/board";
  const isWhatsAppBilling = displayedPath === "/collections/whatsapp" || displayedPath === "/collections/email";
  const isWhatsAppInbox = displayedPath === "/whatsapp/inbox";
  const isEmailInbox = displayedPath === "/email/inbox";
  function handleBack() {
    if (backHref == null) return;
    // Sale invoice pages always go back to the sale invoice list, not to the previous history entry.
    const isSaleInvoiceSubpage = /^\/docs\/sale_invoice\/.+/.test(displayedPath);
    const proceed = () => {
      if (isSaleInvoiceSubpage) router.push("/docs/sale_invoice");
      else if (window.history.length > 1) router.back();
      else router.push(backHref);
    };
    if (allowInvoiceNavigation(proceed)) proceed();
  }

  useEffect(() => {
    setDocumentImportPath(pathname);
  }, [pathname]);

  useEffect(() => {
    ensureErpHistoryTracking();
    try {
      const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (stored === "true") setSidebarCollapsed(true);
    } catch {
      /* ignore */
    }
    // Enable sidebar collapse/expand transitions only after the first hydrated paint so page load never animates.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setSidebarAnimated(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);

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

  if (/\/docs\/[^/]+\/[^/]+\/print$/.test(pathname)) {
    return <>{children}</>;
  }

  const breadcrumb = breadcrumbSegments.join(" / ");

  return (
    <CollectionsImportProvider>
    <UserActivityTracker userId={userId} userRole={userRole} />
    <MobileHeaderActionsContext.Provider value={setMobileHeaderActions}>
    <AppHeaderReferenceContext.Provider value={setHeaderReference}>
    <AppHeaderSlotContext.Provider value={headerSlot}>
    <AppHeaderTitleSlotContext.Provider value={headerTitleSlot}>
    <div
      className={cn(
        "erp-app-root erp-app-shell fixed inset-0 flex h-dvh max-h-dvh overflow-clip bg-[var(--color-canvas)]",
        rtl && "erp-app-shell--sidebar-end"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-popover focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-popover-foreground focus:shadow-md"
      >
        {t("shell.skipToContent")}
      </a>
      <div className="erp-sidebar-shell hidden h-full shrink-0 p-3 pe-0 md:block">
        <aside
          dir={rtl ? "rtl" : "ltr"}
          data-collapsed={sidebarCollapsed || undefined}
          data-sidebar-animated={sidebarAnimated || undefined}
          className={cn(
            "erp-sidebar-aside erp-surface-panel relative h-full overflow-clip",
            sidebarCollapsed ? "w-[var(--sidebar-width-rail)]" : "w-[var(--sidebar-width-expanded)]"
          )}
        >
          <SidebarNav
            className="h-full border-none"
            tenantId={tenantId}
            companyName={companyName}
            companyLogoUrl={companyLogoUrl}
            userId={userId}
            userName={userName}
            userRole={userRole}
            userAvatarStyle={userAvatarStyle}
            navGroups={navGroups}
            permissionKeys={permissionKeys}
            permissionBypass={permissionBypass}
            initialPins={initialSidebarPins}
            activePathname={displayedPath}
            onSelectHref={navigateTo}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            assistantEnabled={askAiAllowed === true}
          />
        </aside>
      </div>

      <div
        ref={paneRef}
        dir={rtl ? "rtl" : "ltr"}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-clip [--erp-header-h:var(--topbar-height-desktop)]"
      >
        <header
          ref={headerRef}
          className={cn(
            // Floating frosted glass header over scrolling content on both mobile and desktop.
            // Desktop uses translucent `--color-canvas` so the header blends seamlessly at scrollTop=0 (and under modal scrims) while frosting content that scrolls behind it.
            "absolute inset-x-0 top-0 z-20 flex min-h-[var(--topbar-height-mobile)] shrink-0 px-4 max-md:bg-card/30 max-md:py-2 max-md:backdrop-blur-sm supports-[backdrop-filter]:max-md:bg-card/20 md:min-h-[var(--topbar-height-desktop)] md:bg-[var(--color-canvas)]/75 md:px-5 md:py-1 md:backdrop-blur-md supports-[backdrop-filter]:md:bg-[var(--color-canvas)]/55",
            ((isWhatsAppInbox && inboxConversationOpen) || (isEmailInbox && emailThreadOpen)) && "max-md:hidden",
            isInsightsPage
              ? "items-center justify-between md:h-auto md:gap-x-3"
              : isDocumentDetail
                ? "items-center justify-between md:flex-wrap xl:flex-nowrap md:gap-x-4 md:gap-y-1.5"
                : "items-center justify-between md:h-auto",
            isItemsWorkspace && "md:h-auto md:flex-col md:items-stretch md:justify-start md:gap-2 md:py-1.5 xl:flex-row xl:items-center xl:justify-between",
            isReceivablesWorkspace && "md:h-auto md:flex-wrap md:gap-x-4 md:gap-y-1.5"
          )}
        >
          <div
            className={cn(
              "flex min-w-0 w-full items-center gap-3 max-md:gap-2",
              isItemsWorkspace && "xl:w-auto xl:flex-1",
              isInsightsPage && "md:w-auto md:min-w-0 md:shrink-0",
              isDocumentDetail && "md:w-auto md:min-w-0 md:flex-1",
              isDocumentRecordPage && "md:min-w-0 md:overflow-hidden",
              isReceivablesWorkspace && "md:w-full xl:w-auto xl:flex-1",
            )}
          >
            <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    className={cn(
                      // Exact transition props, no transition-all. Phone: no chip, the button merges into the glass header.
                      "size-11 shrink-0 rounded-full border-transparent bg-transparent shadow-none transition-[transform,background-color,box-shadow] duration-150 hover:bg-transparent active:scale-[0.96] md:hidden",
                      isSaleInvoiceDetail && "max-md:rounded-xl",
                    )}
                    aria-label={t("shell.openMenu")}
                  />
                }
              >
                <MenuIcon className="size-5" strokeWidth={1.65} />
              </SheetTrigger>
              <SheetContent
                side={rtl ? "right" : "left"}
                showCloseButton={false}
                className="w-[min(92vw,320px)] max-w-full border-[var(--color-border-subtle)] p-0 shadow-[var(--drawer-shadow,0_12px_32px_rgb(20_20_20_/_16%))]"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>{companyName}</SheetTitle>
                </SheetHeader>
                <SidebarNav
                  className="erp-sidebar-panel--drawer h-full w-full border-none"
                  tenantId={tenantId}
                  companyName={companyName}
                  companyLogoUrl={companyLogoUrl}
                  userId={userId}
                  userName={userName}
                  userRole={userRole}
                  userAvatarStyle={userAvatarStyle}
                  navGroups={navGroups}
                  permissionKeys={permissionKeys}
                  permissionBypass={permissionBypass}
                  initialPins={initialSidebarPins}
                  activePathname={displayedPath}
                  onSelectHref={navigateTo}
                  drawer
                  onNavigate={() => setMobileNavOpen(false)}
                  assistantEnabled={askAiAllowed === true}
                />
                <SheetClose
                  aria-label={t("shell.closeMenu")}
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

            <div className="flex shrink-0 items-center gap-2 max-md:hidden">
              {reduceMotion || !sidebarAnimated ? (
                sidebarCollapsed ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="erp-sidebar-expand-btn hidden size-9 shrink-0 rounded-full border-[var(--color-border-subtle)] bg-card md:inline-flex"
                    aria-label={t("sidebar.expand")}
                    onClick={toggleSidebar}
                  >
                    <PanelLeftOpen className="icon-directional size-4" strokeWidth={1.75} />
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
                        initial={{ x: rtl ? 8 : -8, scale: 0.94 }}
                        animate={{
                          x: 0,
                          scale: 1,
                          transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1], delay: 0.095 },
                        }}
                        exit={{
                          x: rtl ? 8 : -8,
                          scale: 0.94,
                          transition: { duration: 0.13, ease: [0.4, 0, 1, 1] },
                        }}
                      >
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="erp-sidebar-expand-btn size-9 shrink-0 rounded-full border-[var(--color-border-subtle)] bg-card"
                          aria-label={t("sidebar.expand")}
                          onClick={toggleSidebar}
                        >
                          <PanelLeftOpen className="icon-directional size-4" strokeWidth={1.75} />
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
                  aria-label={t("shell.goBack")}
                  onClick={handleBack}
                >
                  <ArrowLeft className="icon-directional size-4" strokeWidth={1.75} />
                </Button>
              ) : null}
            </div>

            <div className="min-w-0 flex-1 md:hidden">
              {isHomeDashboard ? (
                <p
                  className="break-words font-heading text-lg leading-tight font-semibold tracking-[-0.02em] text-[var(--color-ink)]"
                  title={companyName}
                >
                  {companyName}
                </p>
              ) : (
                <p
                  className={cn(
                    "erp-title truncate font-heading text-lg leading-snug font-medium tracking-[-0.02em] text-[var(--color-ink)]"
                  )}
                  title={activeTitle}
                >
                  {activeTitle}
                </p>
              )}
            </div>

            {mobileHeaderActions ? (
              <div className="flex shrink-0 items-center gap-2 md:hidden">{mobileHeaderActions}</div>
            ) : null}

            <nav
              aria-label={t("shell.breadcrumb")}
              className={cn(
                "hidden min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm md:flex",
                isInsightsPage && "md:flex-nowrap",
                isCollectionsBoard && "md:flex-none md:flex-nowrap md:shrink-0",
                // Billing: the header tabs take the room they need, so the breadcrumb keeps its words on one line.
                isWhatsAppBilling && "md:flex-none md:flex-nowrap md:shrink-0",
                isDocumentRecordPage && "md:flex-none md:flex-nowrap md:shrink-0"
              )}
            >
              {isHomeDashboard ? (
                <p
                  className="min-w-0 break-words font-heading text-xl leading-tight font-semibold tracking-[-0.02em] text-[var(--color-ink)]"
                  title={companyName}
                >
                  {companyName}
                </p>
              ) : breadcrumbSegments.map((segment, index) => {
                const isLast = index === breadcrumbSegments.length - 1;
                return (
                  <span key={`${segment}-${index}`} className="flex min-w-0 items-center gap-2">
                    {index > 0 ? (
                      <span className="shrink-0 text-[var(--color-muted-on-field)]" aria-hidden>
                        /
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "min-w-0 [overflow-wrap:anywhere]",
                        isLast
                          ? "text-[15px] font-semibold text-[var(--color-ink)]"
                          : "text-[var(--color-muted-on-field)]"
                      )}
                      title={segment}
                    >
                      {segment}
                    </span>
                  </span>
                );
              })}
              <span ref={setHeaderTitleSlot} className="flex shrink-0 items-center gap-1.5 empty:hidden" />
            </nav>
            {isItemsWorkspace ? <NotificationBell initialCount={initialUnreadCount} className="ms-2 shrink-0 xl:hidden" /> : null}
          </div>
          {hasTopRightBell || isDocumentRecordPage ? null : <NotificationBell initialCount={initialUnreadCount} className="ms-2 shrink-0" />}
          {isHomeDashboard ? (
            <DashboardPeriodToggle
              className="ms-4 hidden shrink-0 md:inline-grid"
              buttonClassName="md:h-9 md:min-h-9"
            />
          ) : null}
          {/* Page-provided desktop header content (see AppHeaderSlot); hidden while empty. */}
          <div
            ref={setHeaderSlot}
            className={cn(
              "ms-4 hidden shrink-0 empty:hidden md:flex",
              isHomeDashboard && "md:ms-2 md:items-center md:gap-2",
              // WhatsApp / Email billing: section tabs (and the email allowance) sit in the header beside the bell.
              isWhatsAppBilling && "md:items-center md:gap-2",
              isItemsWorkspace && "md:ms-0 md:flex md:min-w-0 md:w-auto",
              // Insights: controls share the single top header row alongside the breadcrumb and bell.
              isInsightsPage && "md:ms-4 md:min-w-0 md:flex-1 md:justify-end",
              isDocumentDetail && "ms-auto md:justify-end",
              isReceivablesWorkspace && "md:ms-0 md:w-full md:min-w-0 xl:ms-4 xl:w-auto",
              isCollectionsBoard && "md:ms-auto md:min-w-0 md:max-w-[calc(100%-18rem)] md:shrink md:flex-none",
              isMaintainImport && "md:ms-0 md:w-full md:min-w-0 xl:ms-4 xl:w-auto",
              displayedPath === "/maintain/print-formats" && "md:ms-auto md:items-center",
            )}
          />
          {/* Items and Add Inventory: bell sits at the far right, after the page's header actions (Refresh). */}
          {hasTopRightBell ? <NotificationBell initialCount={initialUnreadCount} className={cn("ms-2 shrink-0", isItemsWorkspace && "hidden xl:inline-flex")} /> : null}
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            "scrollbar-hide min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-none erp-page-gutter erp-main-safe-bottom md:scroll-pt-[var(--erp-header-h)]",
            Boolean(bottomBar) && "erp-main-with-bottom-bar",
            // Print Formats: the editor card fills the pane and scrolls inside, so the page itself never scrolls on desktop.
            displayedPath === "/maintain/print-formats" && "lg:overflow-hidden",
            // Phone & desktop: clear the floating glass header on every page so content scrolls behind it.
            // Expose `--erp-sticky-top` so sticky table headers land cleanly below the header.
            isEmailInbox
              ? emailThreadOpen
                ? "erp-whatsapp-inbox-main overflow-hidden px-0 pb-0 max-md:pt-0 max-md:pb-0 md:pt-[var(--erp-header-h)]"
                : "erp-whatsapp-inbox-main overflow-hidden px-0 pb-0 max-md:pt-16 max-md:pb-0 md:pt-[var(--erp-header-h)]"
              : isWhatsAppInbox
                ? inboxConversationOpen
                  ? "erp-whatsapp-inbox-main overflow-hidden px-0 pb-0 max-md:pt-0 max-md:pb-0 md:pt-[var(--erp-header-h)]"
                  : "erp-whatsapp-inbox-main overflow-hidden px-0 pb-0 max-md:pt-16 max-md:pb-0 md:pt-[var(--erp-header-h)]"
                : isCollectionsBoard
                  ? "pb-6 max-md:pt-16 md:pt-[var(--erp-header-h)] md:pb-4"
                  : isWhatsAppBilling
                    ? "pb-6 max-md:pt-16 md:pt-[var(--erp-header-h)] md:[--erp-sticky-top:0px]"
                    : isHomeDashboard || isCollectionsImport || isMaintainImport
                      ? "pb-6 max-md:pt-16 md:pt-[calc(var(--erp-header-h)+0.5rem)] md:[--erp-sticky-top:-0.5rem]"
                      : isItemsWorkspace
                        ? "pb-6 max-md:pt-16 md:pt-[calc(var(--erp-header-h)+1rem)] md:[--erp-sticky-top:-1rem]"
                        : "pb-6 max-md:pt-16 md:pt-[calc(var(--erp-header-h)+1.5rem)] md:[--erp-sticky-top:-1.5rem]"
          )}
        >
          <div className={cn("mx-auto w-full max-w-none", (isWhatsAppInbox || isEmailInbox) && "h-full min-h-0 flex flex-col")}>
            {pendingPath ? <ErpRouteSkeleton pathname={pendingPath} /> : children}
          </div>
        </main>

        {bottomBar}
      </div>

      <CollectionsImportPopup offsetBottom={Boolean(bottomBar)} />
      <DocumentImportPopup offsetBottom={Boolean(bottomBar)} />
      {/* Only the inbox page keeps a realtime socket; elsewhere the bridge only polls the unread badge slowly. */}
      <WhatsAppInboxRealtimeBridge enabled={whatsappInboxRealtimeEnabled} liveUpdates={whatsappInboxLiveUpdates} live={pathname === "/whatsapp/inbox"} scope={whatsappInboxScope} />
      <ErpAiAssistantWidget
        offsetBottom={Boolean(bottomBar)}
        allowed={askAiAllowed}
        dock="sidebar"
        suppressFloating={mobileNavOpen || pathname === "/whatsapp/inbox" || isEmailInbox}
      />
      <span className="sr-only" aria-hidden>{breadcrumb}</span>
    </div>
    </AppHeaderTitleSlotContext.Provider>
    </AppHeaderSlotContext.Provider>
    </AppHeaderReferenceContext.Provider>
    </MobileHeaderActionsContext.Provider>
    </CollectionsImportProvider>
  );
}
