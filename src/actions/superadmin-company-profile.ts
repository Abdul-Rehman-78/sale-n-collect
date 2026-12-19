"use server";

import { db } from "@/lib/db";
import { requireSuperadmin } from "@/lib/auth/session";
import { normalizeNtn } from "@/lib/format";
import { validateCompanyProfileFields } from "@/lib/company-profile-fields";
import { findSignupAvailabilityIssues } from "@/lib/signup-availability";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import {
  daysUntilNextPayment,
  type CompanyFbrPhase,
  type CompanyOpsRecord,
  type CompanyRowFbrTone,
  inferOnboardedDateFromActivityDates,
} from "@/lib/superadmin-company-ops";
import { loadCompanyOps } from "@/lib/superadmin/platform-company-ops-persist";
import { loadSuperadminDocumentStats } from "@/lib/superadmin/company-document-stats";
import {
  loadSuperadminFbrFlags,
  pickActiveFbrFlagRow,
  resolveCompanyFbrSignals,
} from "@/lib/superadmin/company-fbr-flags";

function ntnKey(ntn: string) {
  return normalizeNtn(ntn).replace(/-/g, "");
}

export async function getSuperadminCompanyShell(tenantId: string): Promise<
  | { ok: true; companyName: string; active: boolean }
  | { ok: false; message: string }
> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target) return { ok: false, message: "Company is required." };
  if (target === PLATFORM_TENANT) {
    return { ok: false, message: "Company not found." };
  }

  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId: target } }));
  if (!company) return { ok: false, message: "Company not found." };

  return {
    ok: true,
    companyName: company.name ?? "",
    active: company.active !== false,
  };
}

export async function getSuperadminCompanyProfile(tenantId: string): Promise<
  | {
      ok: true;
      company: {
        name: string;
        ntn: string;
        strn: string;
        address: string;
        province: string;
        email: string;
        phone: string;
        active: boolean;
      };
      fbrTokenSaved: boolean;
      fbrPhase: CompanyFbrPhase;
      fbrRowTone: CompanyRowFbrTone;
      ops: CompanyOpsRecord;
      daysToNextPayment: number | null;
    }
  | { ok: false; message: string }
> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target) return { ok: false, message: "Company is required." };
  if (target === PLATFORM_TENANT) {
    return { ok: false, message: "The platform tenant cannot be edited here." };
  }

  const [company, storedOps, flagRows, statRows] = await Promise.all([
    runUnscoped(() => db.company.findFirst({ where: { tenantId: target } })),
    loadCompanyOps(target),
    loadSuperadminFbrFlags(target),
    loadSuperadminDocumentStats(target),
  ]);
  if (!company) return { ok: false, message: "Company not found." };

  const stats = statRows[0];
  const signals = resolveCompanyFbrSignals({
    flags: pickActiveFbrFlagRow(flagRows),
    fiscalizedScenarioIds: stats?.fiscalizedScenarioIds ?? [],
    sandboxTestingDoneAt: storedOps.sandboxTestingDoneAt,
    productionLiveAt: storedOps.productionLiveAt,
  });
  const inferredOnboardedAt = storedOps.onboardedAt
    ? storedOps.onboardedAt
    : inferOnboardedDateFromActivityDates(stats?.firstActivity ? [stats.firstActivity] : []);
  const ops = inferredOnboardedAt ? { ...storedOps, onboardedAt: inferredOnboardedAt } : storedOps;
  const daysToNextPayment = daysUntilNextPayment(ops.lastPaidAt, ops.billingCycle);

  return {
    ok: true,
    fbrTokenSaved: signals.fbrTokenSaved,
    fbrPhase: signals.fbrPhase,
    fbrRowTone: signals.fbrRowTone,
    ops,
    daysToNextPayment,
    company: {
      name: company.name ?? "",
      ntn: company.ntn ?? "",
      strn: company.strn ?? "",
      address: company.address ?? "",
      province: company.province ?? "",
      email: company.email ?? "",
      phone: company.phone ?? "",
      active: company.active !== false,
    },
  };
}

export async function updateCompanyProfile(input: {
  tenantId: string;
  name: string;
  ntn: string;
  strn?: string;
  address: string;
  province: string;
  email?: string;
  phone?: string;
  acknowledgeNtnChange?: boolean;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  await requireSuperadmin();
  const tenantId = input.tenantId?.trim();
  if (!tenantId) return { ok: false, message: "Company is required." };
  if (tenantId === PLATFORM_TENANT) {
    return { ok: false, message: "The platform tenant cannot be edited here." };
  }

  const validated = validateCompanyProfileFields(input);
  if (!validated.ok) return validated;

  const name = input.name.trim();
  const ntn = input.ntn.trim();
  const strn = (input.strn || "").trim();
  const address = input.address.trim();
  const province = input.province.trim();
  const email = (input.email || "").trim();
  const phone = (input.phone || "").trim();

  return runUnscoped(async () => {
    const company = await db.company.findFirst({ where: { tenantId } });
    if (!company) return { ok: false, message: "Company not found." };

    const ntnIssues = await findSignupAvailabilityIssues({
      email: "",
      ntn,
      strn,
      excludeTenantId: tenantId,
    });
    const regIssue = ntnIssues.find((i) => i.field === "ntn" || i.field === "strn");
    if (regIssue) return { ok: false, message: regIssue.message };

    const previousNtn = company.ntn?.trim() ? ntnKey(company.ntn) : "";
    const nextNtn = ntnKey(ntn);
    if (previousNtn && nextNtn !== previousNtn) {
      const fbrFlags = pickActiveFbrFlagRow(await loadSuperadminFbrFlags(tenantId));
      const fbrTokenSaved = Boolean(fbrFlags?.sandboxTokenSaved || fbrFlags?.productionTokenSaved);
      if (fbrTokenSaved && !input.acknowledgeNtnChange) {
        return {
          ok: false,
          message:
            "This company's FBR token was issued for the current NTN. Confirm the change before saving.",
        };
      }
    }

    await db.company.update({
      where: { id: company.id },
      data: { name, ntn, strn, address, province, email, phone },
    });

    revalidateSuperadminCompany(tenantId);
    return { ok: true };
  });
}
