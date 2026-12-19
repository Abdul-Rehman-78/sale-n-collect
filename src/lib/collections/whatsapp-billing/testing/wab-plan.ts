import { readFileSync } from "node:fs";
import { join } from "node:path";

const UI_EXACT = new Set(["WAB-A001", "WAB-A002", "WAB-A003", "WAB-A023", "WAB-A024", "WAB-A025"]);
const UI_PREFIXES = ["WAB-B", "WAB-K", "WAB-L", "WAB-V"];
const DECISION = new Set([
  "WAB-G021",
  "WAB-E004",
  "WAB-J009",
  "WAB-N013",
  "WAB-Q006",
  "WAB-S017",
]);

export function isUiCase(id: string): boolean {
  return UI_EXACT.has(id) || UI_PREFIXES.some((prefix) => id.startsWith(prefix));
}

export function isDecisionCase(id: string): boolean {
  return DECISION.has(id);
}

export function loadWabCasesFromPlan(planPath?: string): { id: string; priority: string }[] {
  const path = planPath ?? join(process.cwd(), "WhatsApp_Billing_Deep_SQA_Agent_Test_Plan.md");
  const plan = readFileSync(path, "utf8");
  const re = /^\| (WAB-[A-Z0-9]+) \| (P[0-3]) \|/gm;
  const cases: { id: string; priority: string }[] = [];
  for (const match of plan.matchAll(re)) {
    cases.push({ id: match[1], priority: match[2] });
  }
  return cases;
}

export function automatableWabIds(planPath?: string): string[] {
  return loadWabCasesFromPlan(planPath)
    .map((row) => row.id)
    .filter((id) => !isDecisionCase(id));
}
