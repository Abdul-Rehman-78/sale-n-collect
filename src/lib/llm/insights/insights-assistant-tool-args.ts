import { z } from "zod";
import type { InsightsAssistantToolName } from "@/lib/llm/insights/insights-assistant-types";

/**
 * Per-tool argument schemas. Arguments can come from the LLM router, so every
 * value is validated before it reaches a tool. Invalid fields are dropped and
 * the tool falls back to its defaults.
 */

const DOCUMENT_NUMBER = /^(SI|PI|PO|GRN|SR|PR)-\d{1,10}$/;

const documentNumber = z
  .string()
  .transform((value) => value.trim().toUpperCase())
  .pipe(z.string().regex(DOCUMENT_NUMBER));

const lowerEnum = <T extends [string, ...string[]]>(values: T) =>
  z.string().transform((value) => value.trim().toLowerCase()).pipe(z.enum(values));

const documentStatus = lowerEnum(["draft", "posted", "cancelled"]);
const fbrStatus = lowerEnum(["draft", "pending", "provisional", "failed", "fiscalized", "cancelled", "n/a"]);
const listLimit = z.coerce.number().int().min(1).max(50);

const TOOL_ARG_FIELDS: Partial<Record<InsightsAssistantToolName, Record<string, z.ZodType>>> = {
  get_document_detail: { number: documentNumber },
  search_documents: {
    number: documentNumber,
    status: documentStatus,
    fbrStatus,
    limit: listLimit,
  },
};

/**
 * Keeps only the arguments that the tool declares and that validate.
 * Returns undefined when nothing usable remains.
 */
export function sanitizeToolArgs(
  tool: InsightsAssistantToolName,
  args: unknown
): Record<string, unknown> | undefined {
  const fields = TOOL_ARG_FIELDS[tool];
  if (!fields || !args || typeof args !== "object" || Array.isArray(args)) return undefined;

  const source = args as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(fields)) {
    if (source[key] === undefined) continue;
    const parsed = schema.safeParse(source[key]);
    if (parsed.success) clean[key] = parsed.data;
  }
  return Object.keys(clean).length ? clean : undefined;
}
