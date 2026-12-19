"use client";

import { useMemo, useState, useTransition } from "react";
import { sendCompanyTestEmailAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import {
  EmailReadinessGrid,
  EmailReadinessTile,
  EmailSegmentedControl,
  EmailStatusBadge,
  healthToneFor,
} from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { healthLabelKey } from "@/components/superadmin/email-center/health-view";
import { PromptDialog, SectionCard, toastResult, EMAIL_BUTTON } from "@/components/superadmin/email-center/ui";
import { EmailSubTabs } from "@/components/superadmin/email-center/email-sub-tabs";
import { useEmailTabNavigation } from "@/components/superadmin/email-center/email-tab-transition";
import { OutreachEventsCard } from "@/components/superadmin/email-center/outreach-events-card";
import { AutoReplyEditor, InboundRulesEditor } from "@/components/superadmin/email-center/inbound-automation";
import { companySendEventsUrl } from "@/components/superadmin/email-center/webhook-urls";
import {
  companyEmailHref,
  ORG_EMAIL_SECTIONS,
  type OrgEmailSection,
} from "@/components/superadmin/email-center/email-tabs";
import type { CompanyEmailView, OrganizationListRow } from "@/components/superadmin/email-center/view-types";
import { OrganizationSwitcher } from "./organization-switcher";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";
import { managedSendInUse } from "@/lib/email-center/managed-route";
import {
  OrgReceivingCard,
  OrgRouteDialogs,
  ManagedSenderChip,
  OrgSendingCard,
  connectionLabelKey,
  isSendConnection,
  useOrgRouteActions,
} from "./organization-routes";
import { OrganizationsAccessPanel } from "./organizations-access-panel";
import { SuperadminEmailAllowanceCard } from "@/components/superadmin/SuperadminEmailAllowanceCard";
import { OrganizationsLimitsPanel } from "./organizations-limits-panel";

const SECTION_LABEL: Record<OrgEmailSection, MessageKey> = {
  overview: "emailSuper.company.section.overview",
  limits: "emailSuper.company.section.limits",
  access: "emailSuper.org.section.access",
};

/**
 * Section sub-tabs of the organization detail (Overview, Limits, Access). They sit in the body
 * header row, beside the organization name and slug (see EmailPageHeader).
 */
export function OrganizationEmailSectionTabs({
  tenantId,
  section,
}: {
  tenantId: string;
  section: OrgEmailSection;
}) {
  const { t } = useI18n();
  const { navigate } = useEmailTabNavigation();
  const sectionOptions = useMemo(
    () => ORG_EMAIL_SECTIONS.map((item) => ({ value: item, label: t(SECTION_LABEL[item]) })),
    [t],
  );
  return (
    <EmailSubTabs
      ariaLabel={t("emailSuper.org.section_nav")}
      value={section}
      options={sectionOptions}
      onChange={(value) => navigate({ tab: "organizations", org: tenantId, section: value as OrgEmailSection })}
      className="w-full md:w-auto"
    />
  );
}

/**
 * Organization select and Test Emails, rendered in the Email page's app header beside the primary
 * tabs. The select opens that organization's detail. Test Emails stays disabled until the company
 * has an active send route.
 */
export function OrganizationEmailHeaderControls({
  part,
  view,
  organizations,
  showTestEmails,
}: {
  /** "switcher" renders the organization select; "test" renders Test Emails and its dialog. */
  part: "switcher" | "test";
  view: CompanyEmailView;
  organizations: OrganizationListRow[];
  /** Test Emails button and dialog. The page decides this from its header view. */
  showTestEmails: boolean;
}) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [testOpen, setTestOpen] = useState(false);
  const sendRoute = view.connections.find((row) => isSendConnection(row) && row.active) ?? null;

  function sendTest(to: string) {
    if (!sendRoute) return;
    startTransition(async () => {
      const result = await sendCompanyTestEmailAction(view.tenantId, sendRoute.connectionKey, to);
      toastResult(t, result, "emailSuper.company.test_sent");
      if (result.ok) setTestOpen(false);
    });
  }

  if (part === "switcher") {
    return (
      <div className="min-w-0 w-full md:w-56 md:flex-none">
        <OrganizationSwitcher organizations={organizations} tenantId={view.tenantId} />
      </div>
    );
  }

  return (
    <>
      {showTestEmails ? (
        <Button
          type="button"
          variant="outline"
          className={cn(EMAIL_BUTTON, "h-11 w-full whitespace-nowrap md:w-auto")}
          disabled={!sendRoute || pending}
          onClick={() => setTestOpen(true)}
        >
          {t("emailSuper.platform.test_emails")}
        </Button>
      ) : null}

      {showTestEmails ? (
        <PromptDialog
          open={testOpen}
          onOpenChange={setTestOpen}
          title={t("emailSuper.test.title")}
          description={t("emailSuper.test.body")}
          label={t("emailSuper.test.recipient")}
          inputType="email"
          confirmLabel={t("emailSuper.common.send_test")}
          pending={pending}
          onSubmit={sendTest}
        />
      ) : null}
    </>
  );
}

/**
 * One organization's email settings: Overview, Limits and Access. The same body serves the
 * Organizations tab and the company Email tab. On the Organizations tab the Email page renders
 * the header (identity and section tabs in the body, organization select and Test Emails in the
 * app header); the company tab keeps its own segmented control here.
 */
export function OrganizationEmailDetail({
  view,
  section,
  scope,
  origin,
}: {
  view: CompanyEmailView;
  section: OrgEmailSection;
  /** organization: the Organizations tab links. company: the company page's Email tab. */
  scope: "organization" | "company";
  /** Public app origin (NEXT_PUBLIC_APP_URL, read on the server). Builds the webhook URLs shown here. */
  origin: string;
}) {
  const { t } = useI18n();
  // Every section renders from `view`, which is already loaded, so the company tab switches sections on the
  // client: no server round trip and no static gap. The URL follows with replaceState so a reload or a
  // shared link opens the same section. A new `section` prop (back/forward, a link) still wins.
  const [activeSection, setActiveSection] = useState(section);
  const [sectionProp, setSectionProp] = useState(section);
  if (sectionProp !== section) {
    setSectionProp(section);
    setActiveSection(section);
  }
  const selectSection = (next: OrgEmailSection) => {
    setActiveSection(next);
    window.history.replaceState(window.history.state, "", companyEmailHref(view.tenantId, next));
  };
  const [editingLimits, setEditingLimits] = useState(false);
  const actions = useOrgRouteActions(view.tenantId);

  const managed = view.access.managementMode === "superadmin_managed";
  const managedByLabel = managed ? t("emailSuper.access.owner_superadmin") : t("emailSuper.access.owner_admin");
  const sendRoute = view.connections.find((row) => isSendConnection(row) && row.active) ?? null;
  const receiveRoute = view.connections.find((row) => !isSendConnection(row) && row.active) ?? null;
  const approvedInbound = view.requests.filter((row) => row.requestStatus === "approved").length;
  // No active route of its own: the company sends through JadeedX-managed sending when it is available.
  const managedInUse = managedSendInUse(view.connections, view.managedSend.available);
  const sendDetail = sendRoute ? (
    routeDetail(t, sendRoute)
  ) : managedInUse ? (
    <ManagedSenderChip email={view.managedSend.fromEmail} />
  ) : undefined;
  const receiveDetail = receiveRoute ? routeDetail(t, receiveRoute) : undefined;
  const keywordCount = view.settings.syncKeywords.length;

  const sectionOptions = useMemo(
    () => ORG_EMAIL_SECTIONS.map((item) => ({ value: item, label: t(SECTION_LABEL[item]) })),
    [t],
  );

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {scope === "company" ? (
        <EmailSegmentedControl
          ariaLabel={t("emailSuper.org.section_nav")}
          value={activeSection}
          options={sectionOptions}
          onChange={(value) => selectSection(value as OrgEmailSection)}
          className="self-start"
        />
      ) : null}

      {activeSection === "overview" ? (
        <>
          <EmailReadinessGrid>
            <EmailReadinessTile
              label={t("emailSuper.tile.sending")}
              tone={sendRoute ? healthToneFor(sendRoute.health) : managedInUse ? "ready" : "not_enabled"}
              statusLabel={
                sendRoute
                  ? t(healthLabelKey(sendRoute.health))
                  : managedInUse
                    ? t("emailSuper.health.ready")
                    : t("emailSuper.health.not_configured")
              }
              detail={sendDetail}
            />
            <EmailReadinessTile
              label={t("emailSuper.tile.receiving")}
              tone={receiveRoute ? healthToneFor(receiveRoute.health) : "not_enabled"}
              statusLabel={receiveRoute ? t(healthLabelKey(receiveRoute.health)) : t("emailSuper.health.not_configured")}
              detail={receiveDetail}
            />
            <EmailReadinessTile
              label={t("emailSuper.org.tile.inbound")}
              tone={approvedInbound > 0 ? "ready" : "not_enabled"}
              statusLabel={
                approvedInbound > 0
                  ? t("emailSuper.org.tile.inbound_count", { count: approvedInbound })
                  : t("emailSuper.health.not_configured")
              }
              detail={keywordCount === 0 ? t("emailSuper.org.tile.inbound_all") : t("emailSuper.org.tile.inbound_keywords", { count: keywordCount })}
            />
            <EmailReadinessTile
              label={t("emailSuper.org.tile.automation")}
              tone={view.settings.autoReplyEnabled ? "ready" : "not_enabled"}
              statusLabel={view.settings.autoReplyEnabled ? t("emailSuper.org.on") : t("emailSuper.org.off")}
              detail={managedByLabel}
            />
          </EmailReadinessGrid>

          <div className="grid min-w-0 gap-5 xl:grid-cols-2">
            <OrgSendingCard
              tenantId={view.tenantId}
              managedByLabel={managedByLabel}
              connections={view.connections}
              providers={view.providers}
              managedSend={managedInUse ? view.managedSend : null}
              actions={actions}
            />
            <OrgReceivingCard
              tenantId={view.tenantId}
              origin={origin}
              managedByLabel={managedByLabel}
              connections={view.connections}
              providers={view.providers}
              actions={actions}
            />
          </div>

          <OutreachCard view={view} origin={origin} />
          <InboundRulesCard view={view} />
          <AutomationCard view={view} managedByLabel={managedByLabel} />
          <OrgRouteDialogs actions={actions} />
        </>
      ) : null}

      {activeSection === "limits" ? (
        <div className="flex min-w-0 flex-col gap-4">
          {editingLimits ? (
            <OrganizationsLimitsPanel
              tenantId={view.tenantId}
              policy={view.quotaPolicy}
              usage={view.quotaUsage}
              platformDefaults={view.platformQuotaDefaults}
              onClose={() => setEditingLimits(false)}
            />
          ) : (
            <SuperadminEmailAllowanceCard
              usage={view.quotaUsage}
              policy={view.quotaPolicy}
              onEdit={() => setEditingLimits(true)}
            />
          )}
        </div>
      ) : null}

      {activeSection === "access" ? (
        <OrganizationsAccessPanel
          tenantId={view.tenantId}
          access={view.access}
          storedAt={view.storedAt}
          storedBy={view.settings.storedBy}
        />
      ) : null}
    </div>
  );
}

/** Route detail under a readiness tile: the route name, then its sending or receiving address. */
function routeDetail(t: ReturnType<typeof useI18n>["t"], route: CompanyEmailView["connections"][number]): string {
  const labelKey = connectionLabelKey(route.connectionKey);
  return [labelKey ? t(labelKey) : route.connectionKey, route.outboundIdentityEmail].filter(Boolean).join(" · ");
}

/** Outreach delivery events: the Resend Sending webhook URL with Copy, and the setup steps. */
function OutreachCard({ view, origin }: { view: CompanyEmailView; origin: string }) {
  const resend = view.providers.find((provider) => provider.provider === "resend") ?? null;
  const hasResendRoute = view.connections.some((row) => row.connectionKey === "resend_send");
  if (!hasResendRoute && !resend) return null;
  return (
    <OutreachEventsCard
      id="outreach-events"
      url={companySendEventsUrl(origin, view.tenantId)}
      secretSaved={resend?.hasSendWebhookSecret ?? false}
    />
  );
}

/** Inbound rules: the manual sync lookback and the shared keyword rules, editable by the superadmin. */
function InboundRulesCard({ view }: { view: CompanyEmailView }) {
  const { t } = useI18n();
  return (
    <SectionCard id="inbound-rules" title={t("emailSuper.org.inbound_title")}>
      <InboundRulesEditor
        key={view.tenantId}
        tenantId={view.tenantId}
        lookbackMinutes={view.settings.syncLookbackMinutes}
        keywords={view.settings.syncKeywords}
      />
    </SectionCard>
  );
}

/** Automation: auto-reply on first inbound mail. The switch saves on change. */
function AutomationCard({ view, managedByLabel }: { view: CompanyEmailView; managedByLabel: string }) {
  const { t } = useI18n();
  return (
    <SectionCard
      id="automation"
      title={t("emailSuper.org.automation_title")}
      badge={<EmailStatusBadge tone="neutral" label={managedByLabel} />}
    >
      <AutoReplyEditor key={view.tenantId} tenantId={view.tenantId} enabled={view.settings.autoReplyEnabled} />
    </SectionCard>
  );
}
