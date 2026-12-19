import { z } from "zod";

/**
 * Shared input rules for the ERP AI assistant. Kept free of `server-only` so the
 * client composer and the server action enforce the same limits.
 */

export const INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH = 500;
const RAW_QUESTION_CEILING = INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH * 4;
const MAX_PATH_LENGTH = 200;

// Control and invisible separators are replaced with spaces. Zero-width joiners
// (U+200C/U+200D) are kept because they are meaningful in Urdu script.
const CONTROL_OR_SEPARATOR = /[\p{Cc}\u200B\uFEFF\u2028\u2029]/gu;
const HAS_WORD_CHARACTER = /[\p{L}\p{N}]/u;

export function normalizeInsightsQuestion(raw: string): string {
  return raw.normalize("NFKC").replace(CONTROL_OR_SEPARATOR, " ").replace(/\s+/g, " ").trim();
}

export const insightsQuestionSchema = z
  .string({ error: "Enter a question about your company data." })
  .max(RAW_QUESTION_CEILING, `Keep your question under ${INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH} characters.`)
  .transform(normalizeInsightsQuestion)
  .pipe(
    z
      .string()
      .min(1, "Enter a question about your company data.")
      .max(INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH, `Keep your question under ${INSIGHTS_ASSISTANT_MAX_QUESTION_LENGTH} characters.`)
      .refine((value) => HAS_WORD_CHARACTER.test(value), "Enter a question with words or numbers.")
  );

export const insightsAssistantRequestSchema = z.object({
  question: insightsQuestionSchema,
  period: z.enum(["daily", "weekly", "monthly"], { error: "Choose a valid period." }),
  tab: z
    .enum(["sales", "purchases"], { error: "Choose a valid tab." })
    .nullish()
    .transform((value) => value ?? null),
  pagePath: z
    .string()
    .max(MAX_PATH_LENGTH, "The page path is too long.")
    .startsWith("/", "The page path is invalid.")
    .optional(),
});

export type InsightsAssistantRequest = z.infer<typeof insightsAssistantRequestSchema>;

/** First human-readable validation message for a failed request. */
export function firstInsightsRequestError(issues: readonly { message: string }[]): string {
  return issues[0]?.message ?? "Check your question and try again.";
}
