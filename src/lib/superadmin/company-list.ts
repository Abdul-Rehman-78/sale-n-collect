import "server-only";

import { db } from "@/lib/db";
import { ROLES } from "@/lib/auth/roles";
import { requireSuperadmin } from "@/lib/auth/session";
import { toCompanyUserRow, type CompanyUserRow } from "@/lib/company-user-mutations";
import { SIDEBAR_LOGO_KEY } from "@/lib/app-settings";
import { inferOnboardedDateFromActivityDates } from "@/lib/superadmin-company-ops";
import { loadAllCompanyOps } from "@/lib/superadmin/platform-company-ops-persist";
import { loadSuperadminDocumentStats } from "@/lib/superadmin/company-document-stats";
import { loadSuperadminFbrFlags, pickActiveFbrFlagRow, resolveCompanyFbrSignals } from "@/lib/superadmin/company-fbr-flags";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import { getSuperadminDailyActivity } from "@/actions/superadmin-analytics";
import { resolveActivityRange } from "@/lib/activity/format";
import type { SuperadminCompanyRow } from "@/components/superadmin/superadmin-companies-list";

type CompanyListUser = {
  tenantId: string;
  email: string;
  role: string;
  active: boolean;
};

/** Companies table for the superadmin list. Document totals come from one grouped read. */
export async function listSuperadminCompanies(): Promise<SuperadminCompanyRow[]> {
  await requireSuperadmin();

  const [companies, users, flagRows, statRows, opsMap, logoRows, usage] = await Promise.all([
    runUnscoped(() =>
      db.company.findMany({
        select: "id,tenantId,name,ntn,strn,email,phone,active",
      }),
    ),
    runUnscoped(() =>
      db.appUser.findMany({
        select: "tenantId,email,role,active",
      }),
    ),
    loadSuperadminFbrFlags(null),
    loadSuperadminDocumentStats(null),
    loadAllCompanyOps(),
    // Only the tenant ids: a logo row exists exactly when a logo is uploaded (clearing deletes the row).
    runUnscoped(() =>
      db.appSetting.findMany({
        where: { key: SIDEBAR_LOGO_KEY },
        select: "tenantId",
      }),
    ),
    // Existing active-usage data: latest pulse per company (clamped to the max range).
    getSuperadminDailyActivity({
      fromDay: resolveActivityRange("90d").fromDay,
      toDay: resolveActivityRange("90d").toDay,
    }).catch(() => null),
  ]);
  const lastSeenByTenant = new Map(
    (usage?.byCompany ?? []).map((row) => [row.tenantId, row.lastSeenAt] as const),
  );

  const tenantsWithLogo = new Set((logoRows as { tenantId: string }[]).map((row) => row.tenantId));

  const usersByTenant = new Map<string, CompanyListUser[]>();
  for (const user of users as CompanyListUser[]) {
    const bucket = usersByTenant.get(user.tenantId) ?? [];
    bucket.push(user);
    usersByTenant.set(user.tenantId, bucket);
  }

  const flagsByTenant = new Map<string, ReturnType<typeof pickActiveFbrFlagRow>>();
  const flagsGrouped = new Map<string, typeof flagRows>();
  for (const row of flagRows) {
    const bucket = flagsGrouped.get(row.tenantId) ?? [];
    bucket.push(row);
    flagsGrouped.set(row.tenantId, bucket);
  }
  for (const [tenantId, rows] of flagsGrouped) {
    flagsByTenant.set(tenantId, pickActiveFbrFlagRow(rows));
  }

  const statsByTenant = new Map(statRows.map((row) => [row.tenantId, row]));

  return companies
    .filter((company) => company.tenantId !== PLATFORM_TENANT)
    .map((company) => {
      const tenantUsers = usersByTenant.get(company.tenantId) ?? [];
      const stats = statsByTenant.get(company.tenantId);
      const ops = opsMap[company.tenantId];
      const signals = resolveCompanyFbrSignals({
        flags: flagsByTenant.get(company.tenantId) ?? null,
        fiscalizedScenarioIds: stats?.fiscalizedScenarioIds ?? [],
        sandboxTestingDoneAt: ops?.sandboxTestingDoneAt,
        productionLiveAt: ops?.productionLiveAt,
      });
      const addedDate =
        ops?.onboardedAt?.trim() ||
        inferOnboardedDateFromActivityDates(stats?.firstActivity ? [stats.firstActivity] : []);

      return {
        id: company.id,
        name: company.name ?? "",
        tenantId: company.tenantId,
        ntn: company.ntn ?? "",
        strn: company.strn ?? "",
        email: company.email ?? "",
        phone: company.phone ?? "",
        active: company.active !== false,
        hasLogo: tenantsWithLogo.has(company.tenantId),
        userEmails: tenantUsers.map((user) => user.email),
        addedDate,
        billingCycle: ops?.billingCycle ?? "yearly",
        lastPaidAt: ops?.lastPaidAt ?? null,
        amountPaid: ops?.amountPaid ?? null,
        salesTotal: stats?.salesTotal ?? 0,
        purchaseTotal: stats?.purchaseTotal ?? 0,
        userCount: tenantUsers.length,
        adminCount: tenantUsers.filter((user) => user.role === ROLES.ADMIN && user.active).length,
        documentCount: stats?.documentCount ?? 0,
        fiscalizedCount: stats?.fiscalizedCount ?? 0,
        fbrEnvironment: signals.fbrEnvironment,
        fbrRowTone: signals.fbrRowTone,
        fbrTokenSaved: signals.fbrTokenSaved,
        fbrPhase: signals.fbrPhase,
        lastActivity: [stats?.lastActivity, lastSeenByTenant.get(company.tenantId)]
          .filter((v): v is string => !!v)
          .sort()
          .pop(),
      };
    });
}

/** Platform operator accounts shown on Settings. Company users are not included. */
export async function listPlatformAccounts(): Promise<CompanyUserRow[]> {
  await requireSuperadmin();
  const users = await runUnscoped(() =>
    db.appUser.findMany({
      select: "id,tenantId,name,email,role,active",
    }),
  );
  return users
    .filter((user) => user.role === ROLES.SUPERADMIN || user.tenantId === PLATFORM_TENANT)
    .map(toCompanyUserRow);
}
