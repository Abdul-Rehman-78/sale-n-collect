"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DirectionProvider } from "@base-ui/react/direction-provider";
import dynamic from "next/dynamic";

import { AppHeaderSlot } from "@/components/app-header-slot";
import { useI18n } from "@/components/language-provider";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { Button } from "@/components/ui/button";
import { SlidingTabsList, SlidingTabsTrigger, Tabs, TabsContent } from "@/components/ui/tabs";

import { EmailActivitySkeleton, EmailOverviewSkeleton, EmailRulesSkeleton } from "./email-settings-skeletons";
import { EmailSectionNavigationContext, InlineNotice, scrollToAnchor, useTr } from "./org-primitives";
import { ReadinessStrip } from "./readiness-strip";
import { SendTestDialog, prefetchSendTestRoutes } from "./send-test-dialog";
import { activityRouteHosts, managedFlags, readinessInputFromView, readinessStrip, type OrgEmailView } from "./view-model";
import { EMAIL_TABS, EMAIL_TABS_LIST_CLASS, EMAIL_TAB_TRIGGER_CLASS, EMAIL_WORKSPACE_CLASS, type EmailTab } from "./workspace-layout";

const OverviewSection = dynamic(() => import("./overview-section").then((module) => module.EmailOverviewSection), { loading: EmailOverviewSkeleton });
const RulesSection = dynamic(() => import("./rules-section").then((module) => module.EmailRulesSection), { loading: EmailRulesSkeleton });
const ActivitySection = dynamic(() => import("./activity-section").then((module) => module.ActivitySection), { loading: EmailActivitySkeleton });

/** Company email settings, with drafts preserved across tabs and setup links opening their section. */
export function EmailCenterWorkspace({ view, templates }: { view: OrgEmailView; templates: ReactNode }) {
  const t = useTr();
  const { dir } = useI18n();
  const flags = managedFlags({ managementMode: view.managementMode, canWrite: view.canWrite, canSend: view.canSend });
  const managed = view.managementMode === "superadmin_managed";
  const strip = readinessStrip(readinessInputFromView(view));
  const sendingReady = strip.find((item) => item.id === "sending")?.label === "ready";
  const canTest = view.canSend && sendingReady;
  const [testOpen, setTestOpen] = useState(false);
  const [tab, setTab] = useState<EmailTab>("overview");
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<EmailTab>>(() => new Set(["overview"]));
  const pendingAnchor = useRef<string | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const setMobileHeaderActions = useSetMobileHeaderActions();

  // Mount each bundle on its first visit, then keep drafts and activity pagination intact.
  const selectTab = useCallback((value: EmailTab) => {
    setVisitedTabs((current) => current.has(value) ? current : new Set([...current, value]));
    setTab(value);
  }, []);

  const navigateToSection = useCallback((anchor: string) => {
    const targetTab = anchor === "email-automation" || anchor === "email-inbound-rules" || anchor === "email-outreach"
      ? "rules"
      : "overview";
    if (targetTab === tab) {
      scrollToAnchor(anchor);
      return;
    }
    pendingAnchor.current = anchor;
    selectTab(targetTab);
  }, [tab, selectTab]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!pendingAnchor.current || !workspace) return;
    const revealAnchor = () => {
      const anchor = pendingAnchor.current;
      if (!anchor || !document.getElementById(anchor)) return false;
      scrollToAnchor(anchor);
      pendingAnchor.current = null;
      return true;
    };
    if (revealAnchor()) return;
    // A first visit can still be loading its tab bundle when the tab changes.
    const observer = new MutationObserver(() => { if (revealAnchor()) observer.disconnect(); });
    observer.observe(workspace, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [tab]);

  useEffect(() => {
    if (!setMobileHeaderActions) return;
    if (!canTest) {
      setMobileHeaderActions(null);
      return;
    }
    setMobileHeaderActions(
      <Button
        type="button"
        variant="outline"
        className="h-10 shrink-0 rounded-xl px-3 text-xs"
        onPointerEnter={() => prefetchSendTestRoutes()}
        onFocus={() => prefetchSendTestRoutes()}
        onClick={() => setTestOpen(true)}
      >
        {t("emailOrg.testEmails")}
      </Button>,
    );
    return () => setMobileHeaderActions(null);
  }, [setMobileHeaderActions, canTest, t]);

  return (
    <EmailSectionNavigationContext.Provider value={navigateToSection}>
      <div ref={workspaceRef} className={EMAIL_WORKSPACE_CLASS}>
        <AppHeaderSlot>
          <div className="flex min-w-0 items-center justify-end gap-x-6 gap-y-2">
            <ReadinessStrip items={strip} />
            {canTest ? (
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                onPointerEnter={() => prefetchSendTestRoutes()}
                onFocus={() => prefetchSendTestRoutes()}
                onClick={() => setTestOpen(true)}
              >
                {t("emailOrg.testEmails")}
              </Button>
            ) : null}
          </div>
        </AppHeaderSlot>

        {flags.managedBadge ? <InlineNotice tone="info">{t("emailOrg.managed.copy")}</InlineNotice> : null}

        <ReadinessStrip items={strip} className="md:hidden" />
        <DirectionProvider direction={dir}>
          <Tabs value={tab} onValueChange={(value) => selectTab(value as EmailTab)} className="min-w-0 gap-5">
            <SlidingTabsList
              value={tab}
              aria-label={t("emailOrg.tabs.label")}
              className={EMAIL_TABS_LIST_CLASS}
              indicatorClassName="bg-[var(--color-violet-soft)] shadow-none"
            >
              {EMAIL_TABS.map((value) => (
                <SlidingTabsTrigger
                  key={value}
                  value={value}
                  className={EMAIL_TAB_TRIGGER_CLASS}
                >
                  {t(`emailOrg.tabs.${value}`)}
                </SlidingTabsTrigger>
              ))}
            </SlidingTabsList>

            <TabsContent value="overview" keepMounted className="min-w-0 space-y-5">
              <OverviewSection view={view} readOnly={flags.setupReadOnly} managed={managed} />
            </TabsContent>

            <TabsContent value="rules" keepMounted className="min-w-0 space-y-5">
              {visitedTabs.has("rules") ? <RulesSection view={view} readOnly={flags.setupReadOnly} /> : null}
            </TabsContent>

            <TabsContent value="activity" keepMounted className="min-w-0">
              {visitedTabs.has("activity") ? <ActivitySection initial={view.activity} hosts={activityRouteHosts(view)} /> : null}
            </TabsContent>

            <TabsContent value="templates" keepMounted className="min-w-0">
              {templates}
            </TabsContent>
          </Tabs>
        </DirectionProvider>

        <SendTestDialog open={testOpen} onOpenChange={setTestOpen} defaultTo={view.settings.senderEmail} />
      </div>
    </EmailSectionNavigationContext.Provider>
  );
}
