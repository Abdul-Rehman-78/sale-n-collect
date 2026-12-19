import { db } from "@/lib/db";
import { normalizeNtn } from "@/lib/format";

export type SignupAvailabilityInput = {
  /** Omit to check only NTN/STRN (e.g. creating a company before its first admin exists). */
  email?: string;
  ntn: string;
  strn?: string;
  /** When editing a company, skip NTN/STRN collision with this tenant. */
  excludeTenantId?: string;
};

export type SignupAvailabilityIssue = {
  field: "email" | "ntn" | "strn";
  message: string;
};

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function normalizeStrn(strn: string) {
  return strn.replace(/\s/g, "");
}

function ntnKey(ntn: string) {
  return normalizeNtn(ntn).replace(/-/g, "");
}

export async function findSignupAvailabilityIssues(
  input: SignupAvailabilityInput
): Promise<SignupAvailabilityIssue[]> {
  const issues: SignupAvailabilityIssue[] = [];
  const email = normalizeEmail(input.email ?? "");
  const ntn = ntnKey(input.ntn);
  const strn = input.strn?.trim() ? normalizeStrn(input.strn) : "";
  const excludeTenantId = input.excludeTenantId?.trim() || "";

  const [users, companies] = await Promise.all([db.appUser.findMany({}), db.company.findMany({})]);

  if (email && users.some((user) => normalizeEmail(user.email) === email)) {
    issues.push({
      field: "email",
      message: "An account with this email already exists. Sign in or use a different email.",
    });
  }

  if (
    companies.some(
      (company) =>
        company.tenantId !== excludeTenantId &&
        company.ntn?.trim() &&
        ntnKey(company.ntn) === ntn,
    )
  ) {
    issues.push({
      field: "ntn",
      message: "A company with this NTN is already registered. Sign in to your existing account.",
    });
  }

  if (
    strn &&
    companies.some(
      (company) =>
        company.tenantId !== excludeTenantId &&
        company.strn?.trim() &&
        normalizeStrn(company.strn) === strn,
    )
  ) {
    issues.push({
      field: "strn",
      message: "A company with this STRN is already registered.",
    });
  }

  return issues;
}

export async function assertSignupAvailable(input: SignupAvailabilityInput) {
  const issues = await findSignupAvailabilityIssues(input);
  if (!issues.length) return;

  const error = new Error(issues[0].message) as Error & { field?: SignupAvailabilityIssue["field"] };
  error.field = issues[0].field;
  throw error;
}
