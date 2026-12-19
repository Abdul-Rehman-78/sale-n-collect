import type { EmailQuotaPolicyPatch } from "@/lib/email-center/quota/policy";

/**
 * Daily caps a plan sets for a company. null = unlimited, matching team seats.
 *
 * - dailyManualEmailLimit: emails sent by people (the email quota's manual lane).
 * - dailyAutomationEmailLimit: emails sent by the system on a schedule or trigger (automation lane).
 * - dailyAiQuestionLimit: Insights assistant questions per company per day.
 */
export type PlanDailyLimits = {
  dailyManualEmailLimit: number | null;
  dailyAutomationEmailLimit: number | null;
  dailyAiQuestionLimit: number | null;
};

/** Assistant questions per day for companies with no plan. Same value as before plans existed. */
export const DEFAULT_AI_QUESTIONS_PER_DAY = 30;

/**
 * Email quota patch that makes a company's lane limits match its plan.
 * A plan value is used as the exact daily limit (no provider reserve), and null is unlimited.
 * The email center's mode (off, observe, enforce) still decides whether limits block sends.
 */
export function emailPolicyPatchForPlan(limits: PlanDailyLimits): EmailQuotaPolicyPatch {
  return {
    manualLimitMode: limits.dailyManualEmailLimit === null ? "unlimited" : "custom",
    manualLimitValue: limits.dailyManualEmailLimit,
    automationLimitMode: limits.dailyAutomationEmailLimit === null ? "unlimited" : "custom",
    automationLimitValue: limits.dailyAutomationEmailLimit,
  };
}

/**
 * Assistant questions allowed per day. `plan` is null when the company has no active plan.
 * Returns null for unlimited.
 */
export function aiQuestionLimitForPlan(plan: Pick<PlanDailyLimits, "dailyAiQuestionLimit"> | null): number | null {
  if (!plan) return DEFAULT_AI_QUESTIONS_PER_DAY;
  return plan.dailyAiQuestionLimit;
}

/** Parses a limit typed into a form field. Blank means unlimited (null). */
export function parseDailyLimitInput(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return Number(trimmed);
}
