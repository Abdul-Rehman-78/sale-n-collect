import { z } from "zod";

export const INSIGHTS_ASSISTANT_TOOL_NAMES = [
  "get_period_bounds",
  "get_sales_summary",
  "get_fbr_queue",
  "get_fbr_top_errors",
  "get_top_customers",
  "get_purchase_summary",
  "list_open_purchase_orders",
  "count_grn_without_pi",
  "get_top_vendors",
  "get_pdf_import_funnel",
  "get_document_list_summary",
  "search_documents",
  "get_document_detail",
] as const;

export type InsightsAssistantToolName = (typeof INSIGHTS_ASSISTANT_TOOL_NAMES)[number];

export const insightsAssistantToolNameSchema = z.enum(INSIGHTS_ASSISTANT_TOOL_NAMES);

export const insightsQueryPlanStepSchema = z.object({
  tool: insightsAssistantToolNameSchema,
  label: z.string().min(1),
  args: z.record(z.string(), z.unknown()).optional(),
});

export type InsightsQueryPlanStep = z.infer<typeof insightsQueryPlanStepSchema>;

export const insightsAssistantTableColumnSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
});

export const insightsAssistantTableSchema = z.object({
  title: z.string().optional(),
  columns: z.array(insightsAssistantTableColumnSchema).min(1),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
});

export type InsightsAssistantTable = z.infer<typeof insightsAssistantTableSchema>;

export const insightsAssistantSourceSchema = z.enum(["keyword", "llm", "agent"]);

/**
 * answer: tool results were computed (counts against the daily quota).
 * out_of_scope: the question is not about this company's ERP data (no tools, no quota).
 * clarify: the assistant could not route the question (no tools, no quota).
 */
export const insightsAssistantOutcomeSchema = z.enum(["answer", "out_of_scope", "clarify"]);

export const insightsAssistantResponseSchema = z.object({
  answer: z.string().min(1),
  source: insightsAssistantSourceSchema,
  outcome: insightsAssistantOutcomeSchema.optional(),
  queryPlan: z.array(insightsQueryPlanStepSchema),
  table: insightsAssistantTableSchema.optional(),
  suggestions: z.array(z.string()).max(6).optional(),
  remainingQuestions: z.number().int().min(0).optional(),
});

export type InsightsAssistantResponse = z.infer<typeof insightsAssistantResponseSchema>;

/** Model output: either one analytics tool to run, or an out-of-scope verdict. */
export const insightsAssistantRouteSchema = z.object({
  intent: z.enum(["erp_data", "out_of_scope"]).optional(),
  tool: insightsAssistantToolNameSchema.optional(),
  label: z.string().optional(),
  reasoning: z.string().optional(),
  args: z.record(z.string(), z.unknown()).optional(),
});

export type InsightsAssistantRoute = z.infer<typeof insightsAssistantRouteSchema>;

export const insightsToolResultSchema = z.object({
  summary: z.string().min(1),
  facts: z.array(z.string()),
  table: insightsAssistantTableSchema.optional(),
});

export type InsightsToolResult = z.infer<typeof insightsToolResultSchema>;
