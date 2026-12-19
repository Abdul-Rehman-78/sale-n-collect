/**
 * FBR Sandbox scenario test runner.
 * Usage: npm run fbr:sandbox-test
 *
 * Requires FBR_SANDBOX_TOKEN in .env.local (or token in FbrConfig).
 * Creates test invoices per assigned scenario, validates and posts to sandbox.
 */
import { db } from "../src/lib/db";
import {
  DEFAULT_ASSIGNED_SCENARIOS,
  getScenarioFixture,
  type FbrScenarioId,
} from "../src/lib/fbr-scenarios";
import { buildFbrPayload, fiscalizeInvoice } from "../src/lib/fbr";
import { callFbrValidate } from "../src/lib/fbr-api";
import { getFbrConfig, parseAssignedScenarios } from "../src/lib/fbr-config";
import { syncAllFbrReferenceData } from "../src/lib/fbr-refdata";
import { nowIso, todayIso } from "../src/lib/format";

async function ensureTestCustomer(registrationType: "Registered" | "Unregistered") {
  const name =
    registrationType === "Registered" ? "FBR Registered Buyer" : "FBR Unregistered Buyer";
  const existing = await db.party.findFirst({
    where: { tenantId: "demo", kind: "customer", name },
  });
  if (existing) return existing;

  return db.party.create({
    data: {
      kind: "customer",
      name,
      ntn: registrationType === "Registered" ? "1234567-8" : "",
      strn: registrationType === "Registered" ? "3277876123456" : "",
      phone: registrationType === "Registered" ? "021-11111111" : "0300-1234567",
      address: "Karachi, Sindh",
      registrationType,
      cnic: "",
      province: "Sindh",
    },
  });
}

async function runScenario(scenarioId: FbrScenarioId) {
  const config = await getFbrConfig();
  const fixture = getScenarioFixture(scenarioId);
  if (!fixture) throw new Error(`Unknown scenario ${scenarioId}`);

  const customer = await ensureTestCustomer(fixture.buyerRegistration);
  const item =
    (await db.item.findFirst({ where: { tenantId: "demo", sku: fixture.itemSku } })) ||
    (await db.item.findFirst({ where: { tenantId: "demo" } }));
  if (!item) throw new Error("No catalog items — run npm run db:seed first");

  const doc = await db.document.create({
    data: {
      type: "sale_invoice",
      number: `SB-${scenarioId}-${Date.now().toString(36).toUpperCase()}`,
      date: todayIso(),
      partyId: customer.id,
      status: "posted",
      fbrStatus: "draft",
      scenarioId,
      taxInclusive: true,
      subtotal: 10000,
      taxAmount: fixture.taxRate ? 10000 * (fixture.taxRate / 100) : 0,
      discount: 0,
      grandTotal: 10000 + (fixture.taxRate ? 10000 * (fixture.taxRate / 100) : 0),
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lines: {
        create: [
          {
            itemId: item.id,
            itemCode: fixture.itemSku,
            description: fixture.itemName,
            uomCode: "pcs",
            qty: 1,
            rate: 10000,
            taxRate: fixture.taxRate,
            hsCode: fixture.hsCode,
            amount: 10000,
            saleType: fixture.saleType,
            rateDesc: fixture.taxRate ? `${fixture.taxRate}%` : "Exempt",
            sroScheduleNo: fixture.sroScheduleNo ?? "",
            sroItemSerialNo: fixture.sroItemSerialNo ?? "",
            fedPayable: fixture.fedPayable ?? 0,
          },
        ],
      },
    },
  });

  const full = (await db.document.findUnique({
    where: { id: doc.id },
    include: { lines: true },
  })) as import("../src/types/database").DocumentWithRelations;
  const party = await db.party.findUnique({ where: { id: customer.id } });
  const payload = await buildFbrPayload(full, party);

  if (config.useSimulator) {
    const post = await fiscalizeInvoice(doc.id, "online");
    return {
      scenarioId,
      documentId: doc.id,
      documentNumber: doc.number,
      validate: { ok: true, message: "Skipped (simulator mode)", httpStatus: 200 },
      post,
    };
  }

  const validate = await callFbrValidate(payload);
  const post = validate.valid ? await fiscalizeInvoice(doc.id, "online") : { status: "skipped", message: validate.message };

  return {
    scenarioId,
    documentId: doc.id,
    documentNumber: doc.number,
    validate: { ok: validate.valid, message: validate.message, httpStatus: validate.httpStatus },
    post,
  };
}

async function main() {
  console.log("FBR Sandbox Scenario Test Suite");
  console.log("================================");

  const config = await getFbrConfig();
  console.log(`Environment: ${config.environment}, Simulator: ${config.useSimulator}`);

  await syncAllFbrReferenceData();
  console.log("Reference data synced.\n");

  const configured = parseAssignedScenarios(config) as FbrScenarioId[];
  const scenarios = configured.length ? configured : DEFAULT_ASSIGNED_SCENARIOS;
  const results = [];

  for (const scenarioId of scenarios) {
    process.stdout.write(`${scenarioId} ... `);
    try {
      const result = await runScenario(scenarioId);
      results.push(result);
      const ok = result.validate.ok && result.post.status === "fiscalized";
      console.log(ok ? "PASS" : `FAIL (${result.validate.message || result.post.message || "unknown"})`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : JSON.stringify(e);
      console.log(`ERROR (${msg})`);
      results.push({ scenarioId, error: msg });
    }
  }

  console.log("\nSummary");
  console.log("-------");
  const passed = results.filter(
    (r) => "validate" in r && r.validate.ok && r.post.status === "fiscalized"
  ).length;
  console.log(`${passed}/${scenarios.length} scenarios passed`);
  console.log(JSON.stringify(results, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
