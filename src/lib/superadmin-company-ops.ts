export const SUPERADMIN_COMPANY_OPS_KEY = "superadmin_company_ops";

export type BillingCycle = "monthly" | "yearly";

export type CompanyOpsRecord = {
  onboardedAt: string | null;
  amountPaid: number | null;
  lastPaidAt: string | null;
  billingCycle: BillingCycle;
  /** Superadmin marked PRAL sandbox testing complete (platform AppSetting). */
  sandboxTestingDoneAt: string | null;
  /** Superadmin confirmed production DI is live (platform AppSetting). */
  productionLiveAt: string | null;
};

export type CompanyFbrPhase = "live" | "sandbox_done" | "sandbox_in_progress" | "not_started";

/** Superadmin FBR tab: default Active environment dropdown to production when live or token on file. */
export function resolveCompanyFbrDisplayEnvironment(input: {
  fbrEnvironment?: string | null;
  productionTokenSaved: boolean;
  productionLiveAt?: string | null;
}): "production" | "sandbox" {
  if (input.productionLiveAt?.trim()) return "production";
  if (input.productionTokenSaved) return "production";
  if ((input.fbrEnvironment ?? "sandbox").toLowerCase() === "production") return "production";
  return "sandbox";
}

/** Row background on superadmin companies list: production green, sandbox yellow, idle red. */
export type CompanyRowFbrTone = "production" | "sandbox" | "onboarded_only";

export function deriveCompanyRowFbrTone(input: {
  sandboxTokenSaved: boolean;
  productionTokenSaved: boolean;
  fbrEnvironment: string | null;
  productionLiveAt?: string | null;
}): CompanyRowFbrTone {
  const hasAnyToken = input.sandboxTokenSaved || input.productionTokenSaved;
  if (!hasAnyToken) return "onboarded_only";
  const env = (input.fbrEnvironment ?? "sandbox").toLowerCase();
  if (input.productionLiveAt?.trim()) return "production";
  if (input.productionTokenSaved && env === "production") return "production";
  return "sandbox";
}

export function companyRowFbrToneClass(tone: CompanyRowFbrTone): string {
  switch (tone) {
    case "production":
      return "bg-emerald-500/12 dark:bg-emerald-500/15";
    case "sandbox":
      return "bg-amber-400/20 dark:bg-amber-500/15";
    default:
      return "bg-red-500/10 dark:bg-red-500/12";
  }
}

export function deriveCompanyFbrPhase(input: {
  sandboxTokenSaved: boolean;
  productionTokenSaved: boolean;
  sandboxProgressDone: boolean;
  fbrEnvironment?: string | null;
  sandboxTestingDoneManual?: boolean;
  productionLiveAt?: string | null;
}): CompanyFbrPhase {
  const env = (input.fbrEnvironment ?? "sandbox").toLowerCase();
  if (input.productionLiveAt?.trim()) return "live";
  if (input.productionTokenSaved && env === "production") return "live";
  const sandboxSignedOff =
    input.sandboxProgressDone || Boolean(input.sandboxTestingDoneManual);
  if (input.sandboxTokenSaved && sandboxSignedOff) return "sandbox_done";
  if (input.sandboxTokenSaved || input.productionTokenSaved) return "sandbox_in_progress";
  return "not_started";
}

export function fbrPhaseLabel(phase: CompanyFbrPhase): string {
  switch (phase) {
    case "live":
      return "Live (production)";
    case "sandbox_done":
      return "Sandbox done";
    case "sandbox_in_progress":
      return "Under process";
    default:
      return "Not started";
  }
}

export function daysUntilNextPayment(
  lastPaidAt: string | null,
  billingCycle: BillingCycle,
  today = new Date()
): number | null {
  if (!lastPaidAt?.trim()) return null;
  const paid = new Date(`${lastPaidAt.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(paid.getTime())) return null;
  const next = new Date(paid);
  if (billingCycle === "yearly") {
    next.setFullYear(next.getFullYear() + 1);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.ceil((next.getTime() - today.getTime()) / msPerDay);
}

/** Earliest ISO date (YYYY-MM-DD) from tenant activity, for onboarding backfill. */
export function inferOnboardedDateFromActivityDates(dates: string[]): string | null {
  let best: string | null = null;
  for (const raw of dates) {
    const day = raw?.trim().slice(0, 10);
    if (!day || day.length < 10) continue;
    if (!best || day < best) best = day;
  }
  return best;
}

export function sandboxProgressDone(
  assignedScenarioIds: string[],
  saleInvoices: { scenarioId: string | null; fbrStatus: string | null }[]
): boolean {
  if (!assignedScenarioIds.length) return false;
  return assignedScenarioIds.every((id) =>
    saleInvoices.some((d) => d.scenarioId === id && d.fbrStatus === "fiscalized")
  );
}
