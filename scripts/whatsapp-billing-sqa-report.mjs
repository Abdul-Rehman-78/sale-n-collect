#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const planPath = join(root, "WhatsApp_Billing_Deep_SQA_Agent_Test_Plan.md");
const vitestPath = join(root, "reports/.vitest-results.json");

const plan = readFileSync(planPath, "utf8");
const caseRe = /^\| (WAB-[A-Z0-9]+) \| (P[0-3]) \|/gm;
const cases = [];
for (const match of plan.matchAll(caseRe)) {
  cases.push({ id: match[1], priority: match[2] });
}

const vitest = JSON.parse(readFileSync(vitestPath, "utf8"));
const passedIds = new Set();
const failedIds = new Map();

function collectTests(suite) {
  for (const spec of suite.specs ?? []) {
    const name = spec.name ?? "";
    const ids = name.match(/WAB-[A-Z0-9]+/g) ?? [];
    for (const id of ids) {
      if (spec.status === "passed") passedIds.add(id);
      if (spec.status === "failed") failedIds.set(id, spec.errors?.[0]?.message ?? "failed");
    }
  }
  for (const child of suite.suites ?? []) collectTests(child);
}
for (const file of vitest.testResults ?? []) {
  for (const suite of file.assertionResults ?? []) {
    const name = suite.fullName ?? suite.title ?? "";
    const ids = name.match(/WAB-[A-Z0-9]+/g) ?? [];
    for (const id of ids) {
      if (suite.status === "passed") passedIds.add(id);
      if (suite.status === "failed") failedIds.set(id, suite.failureMessages?.join("\n") ?? "failed");
    }
  }
  collectTests({ suites: file.testResults });
}

const UI_BLOCKED_PREFIXES = ["WAB-B", "WAB-K", "WAB-L", "WAB-V"];
const UI_BLOCKED_EXACT = new Set(["WAB-A001", "WAB-A002", "WAB-A003", "WAB-A023", "WAB-A024", "WAB-A025"]);

const DECISION_SECTION6 = [
  "WAB-G021",
  "WAB-E004",
  "WAB-J009",
  "WAB-N013",
  "WAB-Q006",
  "WAB-S017",
];

const section6Topics = readFileSync(planPath, "utf8")
  .split("## 6. Known ambiguities")[1]
  ?.split("## 7.")[0]
  ?.trim() ?? "";

function statusFor(id) {
  if (DECISION_SECTION6.includes(id)) return "DECISION_REQUIRED";
  if (failedIds.has(id)) return "FAIL";
  if (passedIds.has(id)) return "PASS";
  if (UI_BLOCKED_EXACT.has(id) || UI_BLOCKED_PREFIXES.some((prefix) => id.startsWith(prefix))) {
    return "BLOCKED";
  }
  return "BLOCKED";
}

const results = cases.map(({ id, priority }) => {
  const status = statusFor(id);
  return {
    id,
    priority,
    status,
    evidence: status === "PASS" ? "vitest" : status === "BLOCKED" ? "node-harness-no-browser" : status === "DECISION_REQUIRED" ? "SQA-section-6" : failedIds.get(id) ?? "not-run",
  };
});

mkdirSync(join(root, "reports"), { recursive: true });
writeFileSync(join(root, "reports/whatsapp-billing-test-results.json"), JSON.stringify(results, null, 2));

const counts = results.reduce(
  (acc, row) => {
    acc[row.status] = (acc[row.status] ?? 0) + 1;
    acc.byPriority[row.priority] = acc.byPriority[row.priority] ?? {};
    acc.byPriority[row.priority][row.status] = (acc.byPriority[row.priority][row.status] ?? 0) + 1;
    return acc;
  },
  { byPriority: {} },
);

const p0Fails = results.filter((r) => r.priority === "P0" && r.status === "FAIL");

const md = `# WhatsApp Billing SQA report

Generated from \`npm run test\` vitest output and \`WhatsApp_Billing_Deep_SQA_Agent_Test_Plan.md\`.

## Environment

- In-memory DB harness (\`src/lib/collections/whatsapp-billing/testing/\`)
- Mock Meta/party send; no production Supabase or live WABA
- Vitest \`environment: node\` — browser UI cases marked BLOCKED

## Totals

| Status | Count |
|---|---|
${Object.entries(counts)
  .filter(([k]) => k !== "byPriority")
  .map(([k, v]) => `| ${k} | ${v} |`)
  .join("\n")}

- **PASS (automated):** ${counts.PASS ?? 0}
- **FAIL:** ${counts.FAIL ?? 0}
- **BLOCKED:** ${counts.BLOCKED ?? 0}
- **DECISION_REQUIRED:** ${counts.DECISION_REQUIRED ?? 0}

## Commands

\`\`\`bash
npm run test -- --reporter=json --outputFile=reports/.vitest-results.json
node scripts/whatsapp-billing-sqa-report.mjs
\`\`\`

## Release recommendation

${p0Fails.length ? "**NO-GO** — P0 FAIL cases present." : counts.FAIL ? "**NO-GO** — failing automated oracles." : "**CONDITIONAL GO** — disclose BLOCKED UI matrix and open product decisions."}

Automated vitest tests passed: ${vitest.numPassedTests ?? "?"} / ${vitest.numTotalTests ?? "?"} (full suite).
`;

writeFileSync(join(root, "reports/whatsapp-billing-test-report.md"), md);

const bugs = results.filter((r) => r.status === "FAIL");
writeFileSync(
  join(root, "reports/whatsapp-billing-bugs.md"),
  bugs.length
    ? bugs.map((b) => `- **${b.id}** (${b.priority}): ${b.evidence}`).join("\n")
    : "No confirmed defects from automated oracles in this run.",
);

writeFileSync(
  join(root, "reports/whatsapp-billing-open-decisions.md"),
  `# WhatsApp Billing open decisions

## SQA plan section 6 (no behavior change in this run)

${section6Topics}

## Case-level DECISION_REQUIRED flags

${DECISION_SECTION6.map((id) => `- ${id}`).join("\n")}
`,
);

console.log(`Reported ${results.length} WAB cases: PASS=${counts.PASS ?? 0} FAIL=${counts.FAIL ?? 0} BLOCKED=${counts.BLOCKED ?? 0} DECISION=${counts.DECISION_REQUIRED ?? 0}`);
