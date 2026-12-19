#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const csvPath = join(root, "docs/sqa/upload-invoice/upload_invoice_test_cases.csv");
const vitestPath = join(root, "docs/sqa/upload-invoice/.vitest-results.json");
const outCsv = join(root, "docs/sqa/upload-invoice/upload_invoice_sqa_results.csv");

const DECISION = new Set([
  "UI-EXT-016",
  "UI-DATA-012",
  "UI-DATA-013",
  "UI-DUP-011",
  "UI-DUP-017",
  "UI-PERF-011",
  "UI-SEC-007",
  "UI-SEC-009",
  "UI-SEC-012",
  "UI-SEC-016",
  "UI-VAL-005",
  "UI-VAL-017",
]);

const text = readFileSync(csvPath, "utf8").replace(/^\uFEFF/, "");
const [header, ...lines] = text.trimEnd().split("\n");
const columns = header.split(",");
const idIndex = 0;

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells;
}

const cases = lines.filter(Boolean).map((line) => {
  const cells = parseCsvLine(line);
  return { id: cells[idIndex], priority: cells[3], cells };
});

const vitest = JSON.parse(readFileSync(vitestPath, "utf8"));
const passed = new Set();
const failed = new Map();

function walk(suite) {
  for (const spec of suite.assertionResults ?? []) {
    const name = `${spec.ancestorTitles?.join(" ") ?? ""} ${spec.title ?? spec.fullName ?? ""}`;
    const ids = name.match(/UI-[A-Z]+-\d+/g) ?? [];
    for (const id of ids) {
      if (spec.status === "passed") passed.add(id);
      if (spec.status === "failed") failed.set(id, (spec.failureMessages ?? []).join("\n").slice(0, 240));
    }
  }
  for (const child of suite.testResults ?? []) walk({ assertionResults: [child] });
}
for (const file of vitest.testResults ?? []) walk(file);

function statusFor(id) {
  if (failed.has(id)) return "FAIL";
  if (passed.has(id)) return "PASS";
  if (DECISION.has(id)) return "DECISION_REQUIRED";
  return "BLOCKED";
}

function evidenceFor(id, status) {
  if (status === "PASS") return "vitest";
  if (status === "FAIL") return failed.get(id) || "failed";
  if (status === "DECISION_REQUIRED") return "approved-spec-differs";
  return "not-executed-in-harness";
}

const results = cases.map((row) => {
  const status = statusFor(row.id);
  return { ...row, status, evidence: evidenceFor(row.id, status) };
});

const counts = { PASS: 0, FAIL: 0, BLOCKED: 0, DECISION_REQUIRED: 0 };
for (const row of results) counts[row.status] += 1;

writeFileSync(
  outCsv,
  ["id,priority,status,evidence", ...results.map((row) => `${row.id},${row.priority},${row.status},"${row.evidence.replaceAll('"', "'")}"`)].join("\n") + "\n",
);

const byPriority = {};
for (const row of results) {
  byPriority[row.priority] ??= { PASS: 0, FAIL: 0, BLOCKED: 0, DECISION_REQUIRED: 0 };
  byPriority[row.priority][row.status] += 1;
}

console.log(JSON.stringify({ total: results.length, counts, byPriority }, null, 2));
