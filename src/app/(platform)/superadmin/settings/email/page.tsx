import {
  loadCompanyEmailView,
  loadOrganizationEmailList,
  loadPlatformEmailView,
  requestListAction,
} from "@/actions/email-center/superadmin";
import { EmailAppHeaderActions, EmailPageHeader } from "@/components/superadmin/email-center/email-page-header";
import { buildEmailHeaderView } from "@/components/superadmin/email-center/email-page-header-view";
import { PlatformOverviewTiles } from "@/components/superadmin/email-center/platform-overview";
import { PlatformQuotaDefaultsForm } from "@/components/superadmin/email-center/platform-quota-defaults-form";
import {
  PlatformOutreachCard,
  PlatformReceivingCard,
  PlatformSendingCard,
} from "@/components/superadmin/email-center/platform-route-cards";
import { PlatformTemplatesTab } from "@/components/superadmin/email-center/platform-templates-tab";
import { RequestsQueue } from "@/components/superadmin/email-center/requests-queue";
import {
  EmailTabTransitionGate,
  EmailTabTransitionProvider,
} from "@/components/superadmin/email-center/email-tab-transition";
import {
  defaultTemplatePreviewId,
  parseOrgEmailSection,
  parseOrgParam,
  parsePlatformEmailTab,
  parseTemplatePreviewId,
} from "@/components/superadmin/email-center/email-tabs";
import type { CompanyEmailView, OrganizationListRow } from "@/components/superadmin/email-center/view-types";
import { EmailSectionCard } from "@/components/email-center/ui";
import {
  OrganizationEmailDetail,
  OrganizationEmailHeaderControls,
  OrganizationEmailSectionTabs,
} from "@/components/superadmin/organizations/organization-detail";
import { OrganizationList } from "@/components/superadmin/organizations/organization-list";
import { requireSuperadmin } from "@/lib/auth/session";
import { getServerT } from "@/lib/i18n/server";
import { loadSuperadminCompanyMessageTemplateTab } from "@/lib/superadmin/company-message-template-tab";
import { appBaseUrlFromRequest } from "@/lib/app-base-url";

export const dynamic = "force-dynamic";

type SearchParams = { tab?: string; org?: string; section?: string; preview?: string };

/**
 * Superadmin Email. Four tabs: Platform, Organizations, Templates and Requests. The tab,
 * organization, section and preview live in the URL (see email-tabs.ts).
 *
 * App header (breadcrumb row): the primary tabs. On the organization detail also the organization
 * select and Test Emails. Body header: the title and description, and on the organization detail
 * the organization identity with the section tabs on one row (see email-page-header-view.ts).
 */
export default async function SuperadminEmailSettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireSuperadmin();
  const params = await searchParams;
  const tab = parsePlatformEmailTab(params.tab);

  // The header reads the organization list on the Organizations tab. The Templates tab reads it too.
  const organizations: OrganizationListRow[] =
    tab === "organizations" || tab === "templates" ? await loadOrganizationEmailList() : [];
  const selectedTenantId = tab === "organizations" ? parseOrgParam(params.org) : null;
  const selectedOrg = selectedTenantId
    ? (organizations.find((org) => org.tenantId === selectedTenantId) ?? null)
    : null;
  const header = buildEmailHeaderView({
    tab,
    orgRequested: selectedTenantId !== null,
    org: selectedOrg ? { tenantId: selectedOrg.tenantId, companyName: selectedOrg.companyName } : null,
  });
  // Loaded only when the URL names an organization that is in the list. The app header's controls
  // and the body header's section tabs both read this one view.
  const orgView = selectedOrg ? await loadCompanyEmailView(selectedOrg.tenantId) : null;
  const section = parseOrgEmailSection(params.section);

  return (
    <EmailTabTransitionProvider>
      <div className="flex min-w-0 flex-col gap-5 overflow-x-hidden sm:gap-6">
        <EmailAppHeaderActions
          active={tab}
          leading={
            orgView && header.showOrgSwitcher ? (
              <OrganizationEmailHeaderControls
                key={`${orgView.tenantId}-switcher`}
                part="switcher"
                view={orgView}
                organizations={organizations}
                showTestEmails={header.showTestEmails}
              />
            ) : null
          }
          trailing={
            orgView && header.showOrgSwitcher ? (
              <OrganizationEmailHeaderControls
                key={`${orgView.tenantId}-test`}
                part="test"
                view={orgView}
                organizations={organizations}
                showTestEmails={header.showTestEmails}
              />
            ) : null
          }
        />

        <EmailTabTransitionGate>
          <EmailPageHeader view={header}>
            {orgView && header.showSectionTabs ? (
              <OrganizationEmailSectionTabs key={orgView.tenantId} tenantId={orgView.tenantId} section={section} />
            ) : null}
          </EmailPageHeader>

          {tab === "platform" ? <PlatformTab /> : null}
          {tab === "organizations" ? (
            <OrganizationsTab params={params} organizations={organizations} view={orgView} />
          ) : null}
          {tab === "templates" ? <TemplatesTab params={params} organizations={organizations} /> : null}
          {tab === "requests" ? <RequestsTab /> : null}
        </EmailTabTransitionGate>
      </div>
    </EmailTabTransitionProvider>
  );
}

async function PlatformTab() {
  const view = await loadPlatformEmailView();
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PlatformOverviewTiles view={view} />
      <PlatformSendingCard view={view} />
      <PlatformReceivingCard view={view} />
      <PlatformOutreachCard view={view} />
      <PlatformQuotaDefaultsForm defaults={view.quotaDefaults} />
    </div>
  );
}

async function OrganizationsTab({
  params,
  organizations,
  view,
}: {
  params: SearchParams;
  organizations: OrganizationListRow[];
  /** The organization in the URL, loaded by the page. Null when the URL names none or it is not found. */
  view: CompanyEmailView | null;
}) {
  const t = await getServerT();
  const selected = parseOrgParam(params.org);

  if (!selected) {
    return <OrganizationList rows={organizations} />;
  }

  if (!view) {
    return (
      <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-6 text-center text-sm text-muted-foreground">
        {t("emailSuper.org.not_found")}
      </p>
    );
  }

  return (
    <OrganizationEmailDetail
      key={view.tenantId}
      view={view}
      section={parseOrgEmailSection(params.section)}
      scope="organization"
      origin={appBaseUrlFromRequest()}
    />
  );
}

async function TemplatesTab({ params, organizations }: { params: SearchParams; organizations: OrganizationListRow[] }) {
  const selectedTenantId = parseOrgParam(params.org) ?? organizations[0]?.tenantId ?? null;

  const templateTab = selectedTenantId
    ? await loadSuperadminCompanyMessageTemplateTab(selectedTenantId, { previewAllTemplates: true })
    : null;
  const grants = templateTab?.previews.grants ?? [];
  const previewId = params.preview ? parseTemplatePreviewId(params.preview) : defaultTemplatePreviewId(grants);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PlatformTemplatesTab
        key={selectedTenantId ?? "none"}
        organizations={organizations.map((org) => ({ tenantId: org.tenantId, companyName: org.companyName }))}
        selectedTenantId={selectedTenantId}
        previewId={previewId}
        grants={grants}
        previews={templateTab?.previews ?? null}
      />
    </div>
  );
}

async function RequestsTab() {
  const t = await getServerT();
  const requests = await requestListAction("pending");
  return (
    <EmailSectionCard
      id="route-requests"
      title={t("emailSuper.request.card_title")}
      description={t("emailSuper.request.card_description")}
    >
      <RequestsQueue initialRows={requests.ok ? requests.rows : []} initialFilter="pending" />
    </EmailSectionCard>
  );
}
