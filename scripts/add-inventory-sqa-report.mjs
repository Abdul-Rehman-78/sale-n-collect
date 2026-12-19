#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const csvPath = join(root, "docs/sqa/add-inventory/add_inventory_test_cases.csv");
const vitestPath = join(root, "docs/sqa/add-inventory/.vitest-results.json");
const outCsv = join(root, "docs/sqa/add-inventory/add_inventory_sqa_results.csv");

/** Cases whose approved module rule and the SQA expected result do not say the same thing. */
const DECISION = new Set(["AI-CSV-011"]);

const text = readFileSync(csvPath, "utf8").replace(/^\uFEFF/, "");
const [header, ...lines] = text.trimEnd().split("\n");
const columns = header.split(",");
const idIndex = columns.indexOf("id");
const priorityIndex = columns.indexOf("priority");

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
  return { id: cells[idIndex], priority: cells[priorityIndex] };
});

const vitest = JSON.parse(readFileSync(vitestPath, "utf8"));
const passed = new Set();
const failed = new Map();

function walk(suite) {
  for (const spec of suite.assertionResults ?? []) {
    const name = `${spec.ancestorTitles?.join(" ") ?? ""} ${spec.title ?? spec.fullName ?? ""}`;
    const ids = name.match(/AI-[A-Z]+-\d+/g) ?? [];
    for (const id of ids) {
      if (spec.status === "passed") passed.add(id);
      if (spec.status === "failed") failed.set(id, (spec.failureMessages ?? []).join("\n").slice(0, 240));
    }
  }
  for (const child of suite.testResults ?? []) walk(child);
}
for (const file of vitest.testResults ?? []) walk(file);

function statusFor(id) {
  if (failed.has(id)) return "FAIL";
  if (DECISION.has(id)) return "DECISION_REQUIRED";
  if (passed.has(id)) return "PASS";
  return "BLOCKED";
}

function evidenceFor(id, status) {
  if (status === "PASS") return "vitest";
  if (status === "FAIL") return failed.get(id) || "failed";
  if (status === "DECISION_REQUIRED") return "approved module rule differs from the SQA expected result";
  return "not executed in the in-process harness";
}

const results = cases.map((row) => {
  const status = statusFor(row.id);
  return { ...row, status, evidence: evidenceFor(row.id, status) };
});

const counts = { PASS: 0, FAIL: 0, BLOCKED: 0, DECISION_REQUIRED: 0 };
const byPriority = {};
for (const row of results) {
  counts[row.status] += 1;
  byPriority[row.priority] ??= { PASS: 0, FAIL: 0, BLOCKED: 0, DECISION_REQUIRED: 0 };
  byPriority[row.priority][row.status] += 1;
}

writeFileSync(
  outCsv,
  ["id,priority,status,evidence", ...results.map((row) => `${row.id},${row.priority},${row.status},"${row.evidence.replaceAll('"', "'")}"`)].join("\n") + "\n",
);

console.log(JSON.stringify({ total: results.length, counts, byPriority, passed: [...passed].sort(), failed: [...failed.keys()] }, null, 2));
