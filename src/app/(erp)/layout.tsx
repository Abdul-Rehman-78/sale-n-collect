import { loadCompanyWhatsAppConnectionCached } from "@/lib/whatsapp/company-connection";
import { meterCpu } from "@/lib/cpu-meter";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ErpShellFallback } from "@/components/loading/erp-shell-fallback";
import { headers } from "next/headers";
import { getRequestPathname } from "@/lib/request-pathname";
import { AppShell } from "@/components/app-shell";
import { SidebarLayoutProvider } from "@/components/sidebar-layout-provider";
import { loadErpLayoutBundle } from "@/lib/erp-layout-bundle";
import { parseSidebarLayout, sidebarLayoutSettingKey } from "@/lib/sidebar-layout";
import { parsePins, sidebarPinsSettingKey } from "@/lib/sidebar-pins-settings";
import { getSidebarLayoutForSession } from "@/actions/sidebar-layout";
import { getSidebarPinsForSession } from "@/actions/sidebar-pins";
import { ErpChildrenGate, type ErpPermissionSnapshot } from "@/components/erp-children-gate";
import { resolveCompanyForSession } from "@/lib/company-context";
import { requireSession } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";
import { resolveAvatarStyle } from "@/lib/avatar-styles";
import { currentTenantId } from "@/lib/tenant-scope";
import { ActingCompanyBanner } from "@/components/superadmin/acting-company-banner";
import { isCompanyFbrSandboxEnabled } from "@/lib/superadmin/acting-banner-context";
import { DashboardPeriodProvider } from "@/components/dashboard-period";
import { BankStatementApplyProvider } from "@/components/collections/bank-statements/bank-statement-apply-provider";
import { loadRequestPermissions } from "@/lib/permissions/request-access";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { assertViewPermissionOrRedirect } from "@/lib/permissions/routes";
import { documentActionKey } from "@/lib/permissions/document-actions";
import { APPROVE_FISCALIZE_KEY, countPendingFiscalizeApprovalsForUser } from "@/lib/fiscalize-approval";
import { getAppSettingsCached, INVOICE_LOGO_KEY, LOGO_REQUESTED_KEY, SIDEBAR_LOGO_KEY } from "@/lib/app-settings";
import { CompanyLogoRequestBanner } from "@/components/company-logo-request-banner";
import { CompanyStorageWarningBanner } from "@/components/company-storage-warning-banner";
import { formatStorageBytes } from "@/lib/storage-quota/evaluate";
import { getCompanyStorageSummaryCached } from "@/lib/storage-quota/server";
import { isWhatsAppInboxLiveUpdatesEnabled } from "@/lib/whatsapp/inbox/live-updates";
import {
  PASSWORD_CHANGE_PATH,
  isPasswordChangeExempt,
  isPasswordChangeRequired,
} from "@/lib/password-change-gate";

export const dynamic = "force-dynamic";

// Every ERP navigation renders this layout (session, permissions, company, settings reads), so it is metered as a whole.
export default function ErpLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ErpShellFallback />}>
      <ErpLayoutContent>{children}</ErpLayoutContent>
    </Suspense>
  );
}

async function ErpLayoutContent({ children }: { children: React.ReactNode }) {
  return meterCpu("page:erp-layout", () => renderErpLayout({ children }));
}

async function renderErpLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  // Sub-steps below are nested meters, so the layout row minus these rows is the render and serialisation cost.
  // Steps that run in parallel share process CPU, so read their db and wall columns rather than their CPU.
  const tenantId = await currentTenantId();

  if (!tenantId && isSuperadmin(session.role)) {
    redirect("/superadmin/companies");
  }

  // The print page (Print button and Chromium's embed render) only needs the document, not the sidebar,
  // notifications, assistant or their database reads. Keep the same access gates.
  if ((await headers()).get("x-erp-print-embed") === "1") {
    const [permCtx, pathname] = await Promise.all([loadRequestPermissions(), getRequestPathname()]);
    if (pathname && !isPasswordChangeExempt(pathname) && (await isPasswordChangeRequired(session.id))) {
      redirect(`${PASSWORD_CHANGE_PATH}?required=1`);
    }
    const resolved = permCtx?.resolved ?? { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
    if (pathname) assertViewPermissionOrRedirect(pathname, resolved);
    return children;
  }

  const actingAsCompany = isSuperadmin(session.role) && Boolean(tenantId);
  const checkAdminStorageBanner = !isSuperadmin(session.role) && session.role === "admin" && Boolean(tenantId);

  const layoutSettingKeys = [INVOICE_LOGO_KEY, LOGO_REQUESTED_KEY, SIDEBAR_LOGO_KEY] as const;
  const sidebarLayoutKey = sidebarLayoutSettingKey(session.id);
  const sidebarPinsKey = sidebarPinsSettingKey(session.id);

  // One database call returns the logo settings, the user's sidebar settings, the WhatsApp connection, the
  // approvals badge and (for admins) the storage inputs. When it is unavailable every piece falls back to its own read.
  const [company, permCtx, pathname, sandboxSaleInvoiceTesting, bundle] = await Promise.all([
    meterCpu("layout:company", () => resolveCompanyForSession()),
    loadRequestPermissions(),
    getRequestPathname(),
    actingAsCompany && tenantId
      ? meterCpu("layout:settings", () => isCompanyFbrSandboxEnabled(tenantId))
      : Promise.resolve(false),
    tenantId
      ? loadErpLayoutBundle({
          tenantId,
          userId: session.id,
          settingKeys: layoutSettingKeys,
          accountKeys: [sidebarLayoutKey, sidebarPinsKey],
          includeStorage: checkAdminStorageBanner,
        })
      : Promise.resolve(null),
  ]);
  const [logoSetting, logoRequestSetting, sidebarLogoSetting] = bundle
    ? layoutSettingKeys.map((key) => bundle.settings[key] ?? null)
    : await meterCpu("layout:settings", () =>
        tenantId
          ? getAppSettingsCached([...layoutSettingKeys])
          : Promise.resolve([null, null, null] as Array<string | null>),
      );
  const storageSummary =
    bundle && checkAdminStorageBanner
      ? bundle.storage
      : checkAdminStorageBanner && tenantId
        ? await meterCpu("layout:storage", () => getCompanyStorageSummaryCached(tenantId).catch(() => null))
        : null;
  const sidebarLayout = bundle
    ? parseSidebarLayout(bundle.account[sidebarLayoutKey])
    : await meterCpu("layout:sidebar-layout", () => getSidebarLayoutForSession());
  const sidebarPins = bundle
    ? parsePins(bundle.account[sidebarPinsKey])
    : await meterCpu("layout:sidebar-pins", () => getSidebarPinsForSession());
  const showLogoRequest = !isSuperadmin(session.role) && logoRequestSetting === "true" && !logoSetting?.trim();
  const showStorageBanner =
    checkAdminStorageBanner &&
    Boolean(storageSummary) &&
    storageSummary!.effectiveLimitBytes !== null &&
    storageSummary!.level !== "ok";

  // Team members created with a temporary password must set their own before using the ERP.
  // Without a pathname header we cannot tell where the user is, so the gate is skipped.
  if (pathname && !isPasswordChangeExempt(pathname) && (await meterCpu("layout:password-gate", () => isPasswordChangeRequired(session.id)))) {
    redirect(`${PASSWORD_CHANGE_PATH}?required=1`);
  }

  const resolved = permCtx?.resolved ?? { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
  if (pathname) {
    assertViewPermissionOrRedirect(pathname, resolved);
  }

  const permissionSnapshot: ErpPermissionSnapshot = {
    keys: [...resolved.keys],
    isSuperadminBypass: resolved.isSuperadminBypass,
  };
  const whatsappConnection = bundle
    ? bundle.whatsapp
    : tenantId
      ? await meterCpu("layout:whatsapp-connection", () => loadCompanyWhatsAppConnectionCached(tenantId))
      : null;
  const projectId = process.env.SUPABASE_URL?.match(/^https:\/\/([^.]+)\.supabase\.co\/?$/)?.[1];
  const previewInboxUser = projectId === "irxodftrflkopugaqeof" && session.id === "5273ee87-ad8f-48fb-99cb-9a78d5b9466f" && tenantId === "mia-arabia-df404b6e";
  const canViewWhatsAppInbox = hasPermission("whatsapp.inbox.view" as PermissionKey, resolved);
  const whatsappInboxRealtimeEnabled =
    !previewInboxUser &&
    canViewWhatsAppInbox &&
    whatsappConnection?.accountSource === "own" &&
    Boolean(whatsappConnection.accessTokenEncrypted) &&
    whatsappConnection.phoneNumberId !== process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  // Companies on the shared JadeedX number cannot receive replies, but still see what they sent (read-only).
  const whatsappInboxSendOnly =
    !previewInboxUser &&
    !whatsappInboxRealtimeEnabled &&
    canViewWhatsAppInbox &&
    Boolean(tenantId) &&
    Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
  const whatsappInboxAvailable =
    canViewWhatsAppInbox && (previewInboxUser || whatsappInboxRealtimeEnabled || whatsappInboxSendOnly);
  // Live updates are paused unless WHATSAPP_INBOX_LIVE_UPDATES=on; the inbox itself stays available.
  const whatsappInboxLiveUpdates = whatsappInboxRealtimeEnabled && isWhatsAppInboxLiveUpdatesEnabled();
  const askAiAllowed = hasPermission("main.ai.ask" as PermissionKey, resolved);
  const companyLogoUrl = sidebarLogoSetting?.trim() || null;

  // Staff who can post sale invoices (requesters) and admins who can approve fiscalizing them
  // both use the Approvals link — the first to send a request, the second to act on one.
  const fiscalizeApprovalsAvailable =
    Boolean(tenantId) &&
    (hasPermission(documentActionKey("sale_invoice", "post"), resolved) ||
      hasPermission(APPROVE_FISCALIZE_KEY, resolved));
  const fiscalizeApprovalPendingCount =
    fiscalizeApprovalsAvailable && tenantId
      ? bundle
        ? bundle.approvalCount
        : await meterCpu("layout:approvals-count", () => countPendingFiscalizeApprovalsForUser(tenantId, session.id))
      : 0;

  return (
    <DashboardPeriodProvider>
      <BankStatementApplyProvider>
      <SidebarLayoutProvider initialLayout={sidebarLayout}>
      <AppShell
        tenantId={tenantId}
        companyName={company?.name || "FBR ERP"}
        companyLogoUrl={companyLogoUrl}
        userId={session.id}
        userName={session.name}
        userRole={session.role}
        userAvatarStyle={resolveAvatarStyle(session.avatarStyle)}
        permissionKeys={permissionSnapshot.keys}
        permissionBypass={permissionSnapshot.isSuperadminBypass}
        initialSidebarPins={sidebarPins}
        askAiAllowed={askAiAllowed}
        whatsappInboxAvailable={whatsappInboxAvailable}
        whatsappInboxRealtimeEnabled={whatsappInboxRealtimeEnabled}
        whatsappInboxLiveUpdates={whatsappInboxLiveUpdates}
        whatsappInboxScope={`${tenantId ?? ""}:${whatsappConnection?.phoneNumberId ?? ""}:${session.id}`}
        fiscalizeApprovalsAvailable={fiscalizeApprovalsAvailable}
        fiscalizeApprovalPendingCount={fiscalizeApprovalPendingCount}
        initialUnreadCount={bundle?.unread ?? undefined}
        bottomBar={
          actingAsCompany ? (
            <ActingCompanyBanner
              companyName={company?.name || tenantId!}
              sandboxSaleInvoiceTesting={sandboxSaleInvoiceTesting}
            />
          ) : undefined
        }
      >
        <ErpChildrenGate permissions={permissionSnapshot}>
          {showLogoRequest ? <CompanyLogoRequestBanner /> : null}
          {showStorageBanner && storageSummary && storageSummary.level !== "ok" && storageSummary.effectiveLimitBytes !== null ? (
            <CompanyStorageWarningBanner
              tenantId={storageSummary.tenantId}
              level={storageSummary.level}
              percentUsed={storageSummary.percentUsed ?? 100}
              usedText={formatStorageBytes(storageSummary.totalBytes)}
              limitText={formatStorageBytes(storageSummary.effectiveLimitBytes)}
              enforcement={storageSummary.enforcement}
              usageHref={hasPermission("settings.usage.view" as PermissionKey, resolved) ? "/settings/usage" : "/settings/company?tab=storage"}
            />
          ) : null}
          {children}
        </ErpChildrenGate>
      </AppShell>
      </SidebarLayoutProvider>
      </BankStatementApplyProvider>
    </DashboardPeriodProvider>
  );
}
