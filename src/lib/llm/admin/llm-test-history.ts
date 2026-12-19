import "server-only";

import { randomUUID } from "node:crypto";

import type { LlmProvider } from "@/lib/llm/config/llm-provider-fields";
import { fingerprintFor } from "@/lib/llm/config/llm-provider-test-suite";
import type { LlmProviderCredentials } from "@/lib/llm/config/llm-provider-fields";
import type {
  LlmTestHistory,
  LlmTestHistoryEntry,
  LlmTestSuiteResult,
} from "@/lib/llm/config/llm-test-types";
import { getSupabase } from "@/lib/supabase/server";

const TABLE = "LlmTestRun";
const KEEP_PER_KEY = 20;
const SCAN_LIMIT = 300;

/** Scope is "platform" for the app settings, or the tenant id for a company override. */
export type LlmTestScope = string;

type Row = {
  scope: string;
  provider: string;
  slotIndex: number;
  summary: string;
  durationMs: number;
  result: LlmTestSuiteResult;
  createdAt: string;
};

function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /does not exist|schema cache|could not find the table/i.test(error.message ?? "")
  );
}

/** Best effort: a missing history table must never break a test run. */
export async function recordLlmTestRun(
  scope: LlmTestScope,
  result: LlmTestSuiteResult,
  credentials: LlmProviderCredentials,
): Promise<boolean> {
  if (result.draft || result.credentialIndex === null) {
    return false;
  }
  try {
    const supabase = getSupabase();
    const { error } = await supabase.from(TABLE).insert({
      id: randomUUID(),
      scope,
      provider: result.provider,
      slotIndex: result.credentialIndex,
      fingerprint: fingerprintFor(credentials),
      summary: result.summary,
      durationMs: result.durationMs,
      result,
      createdAt: result.ranAt,
    });
    if (error) {
      if (!isMissingTable(error)) {
        console.warn("[llm-test-history] insert failed", error.message);
      }
      return false;
    }
    const { data: old } = await supabase
      .from(TABLE)
      .select("id")
      .eq("scope", scope)
      .eq("provider", result.provider)
      .eq("slotIndex", result.credentialIndex)
      .order("createdAt", { ascending: false })
      .range(KEEP_PER_KEY, KEEP_PER_KEY + 50);
    if (old?.length) {
      await supabase
        .from(TABLE)
        .delete()
        .in(
          "id",
          old.map((row) => (row as { id: string }).id),
        );
    }
    return true;
  } catch (error) {
    console.warn("[llm-test-history] record failed", error instanceof Error ? error.message : error);
    return false;
  }
}

export async function listLlmTestHistory(scope: LlmTestScope): Promise<LlmTestHistory> {
  try {
    const { data, error } = await getSupabase()
      .from(TABLE)
      .select("scope, provider, slotIndex, summary, durationMs, result, createdAt")
      .eq("scope", scope)
      .order("createdAt", { ascending: false })
      .limit(SCAN_LIMIT);
    if (error) {
      return { available: !isMissingTable(error), latest: {}, recent: [] };
    }
    const latest: Record<string, LlmTestSuiteResult> = {};
    const recent: LlmTestHistoryEntry[] = [];
    for (const row of (data ?? []) as Row[]) {
      const key = `${row.provider}:${row.slotIndex}`;
      if (!latest[key] && row.result) {
        latest[key] = { ...row.result, ranAt: row.result.ranAt ?? row.createdAt };
      }
      if (recent.length < 12) {
        recent.push({
          provider: row.provider as LlmProvider,
          credentialIndex: row.slotIndex,
          summary: row.summary as LlmTestHistoryEntry["summary"],
          durationMs: row.durationMs,
          ranAt: row.createdAt,
        });
      }
    }
    return { available: true, latest, recent };
  } catch {
    return { available: false, latest: {}, recent: [] };
  }
}

/** A replaced or removed key makes its old results meaningless. */
export async function clearLlmTestHistory(scope: LlmTestScope, providers: LlmProvider[]): Promise<void> {
  if (!providers.length) return;
  try {
    await getSupabase().from(TABLE).delete().eq("scope", scope).in("provider", providers);
  } catch {
    /* best effort */
  }
}
