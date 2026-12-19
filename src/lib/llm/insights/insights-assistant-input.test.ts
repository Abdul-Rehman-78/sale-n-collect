import { describe, expect, it } from "vitest";
import {
  INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH,
  insightsAssistantRequestSchema,
  normalizeInsightsQuestion,
} from "@/lib/llm/insights/insights-assistant-input";

const base = { period: "monthly", tab: null, pagePath: "/docs/sale_invoice" };

function questionError(question: string) {
  const result = insightsAssistantRequestSchema.safeParse({ ...base, question });
  return result.success ? null : result.error.issues[0]?.message ?? null;
}

describe("normalizeInsightsQuestion", () => {
  it("trims, collapses whitespace and strips control characters", () => {
    expect(normalizeInsightsQuestion("  Sales\u0000 this\n\n month  ")).toBe("Sales this month");
    expect(normalizeInsightsQuestion("a\u200Bb")).toBe("a b");
  });

  it("keeps Urdu script intact, including zero-width joiners", () => {
    expect(normalizeInsightsQuestion("پچھلے\u200Cمہینے کی فروخت")).toBe("پچھلے\u200Cمہینے کی فروخت");
  });
});

describe("insightsAssistantRequestSchema question rules", () => {
  it("rejects empty and whitespace-only questions", () => {
    expect(questionError("")).toBe("Enter a question about your company data.");
    expect(questionError("   \n\t ")).toBe("Enter a question about your company data.");
  });

  it("rejects questions with no letters or numbers", () => {
    expect(questionError("?!?")).toBe("Enter a question with words or numbers.");
    expect(questionError("\u200B\u200B")).toBe("Enter a question about your company data.");
  });

  it("accepts a question exactly at the limit and rejects one character more", () => {
    const atLimit = "a".repeat(INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH);
    expect(questionError(atLimit)).toBeNull();
    expect(questionError(`${atLimit}a`)).toMatch(/under 500 characters/);
  });

  it("rejects oversized raw input before normalising it", () => {
    expect(questionError("a".repeat(5000))).toMatch(/under 500 characters/);
  });

  it("accepts a normal question and returns it normalised", () => {
    const result = insightsAssistantRequestSchema.safeParse({ ...base, question: "  Total   sales?  " });
    expect(result.success && result.data.question).toBe("Total sales?");
  });
});

describe("insightsAssistantRequestSchema option rules", () => {
  it("rejects an unknown period", () => {
    const result = insightsAssistantRequestSchema.safeParse({ ...base, period: "yearly", question: "sales" });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown tab and accepts missing or null tabs", () => {
    expect(insightsAssistantRequestSchema.safeParse({ ...base, tab: "inventory", question: "sales" }).success).toBe(false);
    const missing = insightsAssistantRequestSchema.safeParse({ period: "daily", question: "sales" });
    expect(missing.success && missing.data.tab).toBeNull();
  });

  it("rejects a page path that does not start with a slash or is too long", () => {
    expect(insightsAssistantRequestSchema.safeParse({ ...base, pagePath: "docs/sale_invoice", question: "sales" }).success).toBe(false);
    expect(insightsAssistantRequestSchema.safeParse({ ...base, pagePath: `/${"x".repeat(250)}`, question: "sales" }).success).toBe(false);
  });
});
