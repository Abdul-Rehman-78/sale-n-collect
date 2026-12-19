import { describe, expect, it } from "vitest";
import { resolveEffectiveLimits } from "@/lib/email-center/quota/policy";
import {
  DEFAULT_AI_QUESTIONS_PER_DAY,
  aiQuestionLimitForPlan,
  emailPolicyPatchForPlan,
  parseDailyLimitInput,
  type PlanDailyLimits,
} from "@/lib/plan-limits";

const unlimited: PlanDailyLimits = {
  dailyManualEmailLimit: null,
  dailyAutomationEmailLimit: null,
  dailyAiQuestionLimit: null,
};

function effectiveFor(limits: PlanDailyLimits) {
  const patch = emailPolicyPatchForPlan(limits);
  return resolveEffectiveLimits({
    poolMode: "split",
    providerReservePercent: 20,
    ...patch,
  } as Parameters<typeof resolveEffectiveLimits>[0]);
}

describe("emailPolicyPatchForPlan", () => {
  it("uses a plan value as the exact daily lane limit, without the provider reserve", () => {
    const effective = effectiveFor({ ...unlimited, dailyManualEmailLimit: 25, dailyAutomationEmailLimit: 10 });
    expect(effective.manual).toBe(25);
    expect(effective.automation).toBe(10);
  });

  it("maps a blank plan value to an unlimited lane", () => {
    const effective = effectiveFor(unlimited);
    expect(effective.manual).toBeNull();
    expect(effective.automation).toBeNull();
  });
});

describe("aiQuestionLimitForPlan", () => {
  it("keeps the default for companies with no plan", () => {
    expect(aiQuestionLimitForPlan(null)).toBe(DEFAULT_AI_QUESTIONS_PER_DAY);
    expect(DEFAULT_AI_QUESTIONS_PER_DAY).toBe(30);
  });

  it("returns the plan's cap, or null when the plan is unlimited", () => {
    expect(aiQuestionLimitForPlan({ dailyAiQuestionLimit: 12 })).toBe(12);
    expect(aiQuestionLimitForPlan({ dailyAiQuestionLimit: null })).toBeNull();
  });
});

describe("parseDailyLimitInput", () => {
  it("treats blank as unlimited and parses whole numbers", () => {
    expect(parseDailyLimitInput("   ")).toBeNull();
    expect(parseDailyLimitInput(" 50 ")).toBe(50);
  });
});
