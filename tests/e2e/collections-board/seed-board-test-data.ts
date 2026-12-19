import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_ID = "5273ee87-ad8f-48fb-99cb-9a78d5b9466f";
const BACKUP_FILE = path.join(__dirname, ".auth/layout-backup.json");

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export function detUuid(label: string): string {
  const hash = crypto.createHash("sha256").update(`pw-board-test:${TENANT_ID}:${label}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function businessTodayIso(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "11";
  const day = parts.find((p) => p.type === "day")?.value ?? "15";
  return `${year}-${month}-${day}`;
}

function addDaysIso(baseIso: string, deltaDays: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

const IDS = {
  pend1: detUuid("pend-1"),
  pend2: detUuid("pend-2"),
  pend3: detUuid("pend-3"),
  attnAll: detUuid("attn-all"),
  attnPartial: detUuid("attn-partial"),
  invMulti1: detUuid("inv-multi-1"),
  invMulti2: detUuid("inv-multi-2"),
  sent1: detUuid("sent-1"),
  proc1: detUuid("proc-1"),
  paid1: detUuid("paid-1"),
  disp1: detUuid("disp-1"),
  longCard: detUuid("long-card"),
  zeroCard: detUuid("zero-card"),
  invoiceMulti1: detUuid("col-inv-multi-1"),
  invoiceMulti2: detUuid("col-inv-multi-2"),
  invoiceSent1: detUuid("col-inv-sent-1"),
  invoiceProc1: detUuid("col-inv-proc-1"),
  paymentProc1: detUuid("pay-proc-1"),
  paymentPaid1: detUuid("pay-paid-1"),
};

const ALL_RCV_IDS = [
  IDS.pend1,
  IDS.pend2,
  IDS.pend3,
  IDS.attnAll,
  IDS.attnPartial,
  IDS.invMulti1,
  IDS.invMulti2,
  IDS.sent1,
  IDS.proc1,
  IDS.paid1,
  IDS.disp1,
  IDS.longCard,
  IDS.zeroCard,
];

async function cleanup() {
  // Remove any merged invoices or generated invoices created during tests for these receivables
  const { data: testLines } = await sb
    .from("CollectionInvoiceLine")
    .select("invoiceId")
    .in("receivableId", ALL_RCV_IDS);
  const { data: directInvs } = await sb
    .from("CollectionInvoice")
    .select("id,mergedIntoId")
    .in("receivableId", ALL_RCV_IDS);

  const invIds = new Set<string>([
    IDS.invoiceMulti1,
    IDS.invoiceMulti2,
    IDS.invoiceSent1,
    IDS.invoiceProc1,
  ]);
  for (const l of testLines ?? []) invIds.add(l.invoiceId);
  for (const d of directInvs ?? []) {
    invIds.add(d.id);
    if (d.mergedIntoId) invIds.add(d.mergedIntoId);
  }
  const invIdArr = [...invIds];

  if (invIdArr.length) {
    await sb.from("CollectionDispatchLog").delete().in("invoiceId", invIdArr);
    await sb.from("CollectionInvoiceLine").delete().in("invoiceId", invIdArr);
  }
  await sb.from("CollectionDispatchLog").delete().in("receivableId", ALL_RCV_IDS);
  await sb.from("ReceivableStatusHistory").delete().in("receivableId", ALL_RCV_IDS);
  await sb.from("ReceivablePayment").delete().in("receivableId", ALL_RCV_IDS);
  if (invIdArr.length) {
    // Clear mergedIntoId self-references first
    await sb.from("CollectionInvoice").update({ mergedIntoId: null }).in("id", invIdArr);
    await sb.from("CollectionInvoice").delete().in("id", invIdArr);
  }
  await sb.from("Receivable").delete().in("id", ALL_RCV_IDS);

  if (fs.existsSync(BACKUP_FILE)) {
    const backup = JSON.parse(fs.readFileSync(BACKUP_FILE, "utf8")) as { layoutValue: string | null };
    if (backup.layoutValue !== null) {
      const { error } = await sb
        .from("AppSetting")
        .update({ value: backup.layoutValue })
        .eq("tenantId", TENANT_ID)
        .eq("key", "collections_board_layout");
      if (error) throw new Error(`Failed to restore layout: ${error.message}`);
    }
    fs.unlinkSync(BACKUP_FILE);
  }
  console.log("Cleaned up PW-BOARD test data and restored layout backup (if present).");
}

async function seed() {
  // Backup current board layout if not already backed up
  fs.mkdirSync(path.dirname(BACKUP_FILE), { recursive: true });
  if (!fs.existsSync(BACKUP_FILE)) {
    const { data: layoutSetting } = await sb
      .from("AppSetting")
      .select("value")
      .eq("tenantId", TENANT_ID)
      .eq("key", "collections_board_layout")
      .maybeSingle();
    fs.writeFileSync(BACKUP_FILE, JSON.stringify({ layoutValue: layoutSetting?.value ?? null }, null, 2));
  } else {
    const backup = JSON.parse(fs.readFileSync(BACKUP_FILE, "utf8")) as { layoutValue: string | null };
    if (backup.layoutValue !== null) {
      const { error } = await sb
        .from("AppSetting")
        .update({ value: backup.layoutValue })
        .eq("tenantId", TENANT_ID)
        .eq("key", "collections_board_layout");
      if (error) throw new Error(`Failed to restore layout on seed: ${error.message}`);
    }
  }

  // Clean any leftover test rows first
  const { data: existingLines } = await sb.from("CollectionInvoiceLine").select("invoiceId").in("receivableId", ALL_RCV_IDS);
  const { data: existingInvs } = await sb.from("CollectionInvoice").select("id,mergedIntoId").in("receivableId", ALL_RCV_IDS);
  const oldInvIds = new Set<string>([IDS.invoiceMulti1, IDS.invoiceMulti2, IDS.invoiceSent1, IDS.invoiceProc1]);
  for (const l of existingLines ?? []) oldInvIds.add(l.invoiceId);
  for (const d of existingInvs ?? []) {
    oldInvIds.add(d.id);
    if (d.mergedIntoId) oldInvIds.add(d.mergedIntoId);
  }
  const oldInvArr = [...oldInvIds];
  if (oldInvArr.length) {
    await sb.from("CollectionDispatchLog").delete().in("invoiceId", oldInvArr);
    await sb.from("CollectionInvoiceLine").delete().in("invoiceId", oldInvArr);
  }
  await sb.from("CollectionDispatchLog").delete().in("receivableId", ALL_RCV_IDS);
  await sb.from("ReceivableStatusHistory").delete().in("receivableId", ALL_RCV_IDS);
  await sb.from("ReceivablePayment").delete().in("receivableId", ALL_RCV_IDS);
  if (oldInvArr.length) {
    await sb.from("CollectionInvoice").update({ mergedIntoId: null }).in("id", oldInvArr);
    await sb.from("CollectionInvoice").delete().in("id", oldInvArr);
  }
  await sb.from("Receivable").delete().in("id", ALL_RCV_IDS);

  const today = businessTodayIso();
  const past5d = addDaysIso(today, -5);
  const past10d = addDaysIso(today, -10);
  const plus3d = addDaysIso(today, 3);
  const now = new Date().toISOString();

  const validSourceDocId1 = detUuid("src-doc-1");
  const validSourceDocId2 = detUuid("src-doc-2");

  const baseRow = {
    sourceDocumentId: null as string | null,
    sourceDocumentNo: "",
    taxRate: 0,
    taxAmount: 0,
    taxId: "",
    doNotMessage: false,
    parentId: null,
    quotationConfig: "",
    workDate: null,
    importBatchId: null,
    assignedTo: null,
    deletedAt: null,
  };

  const receivables = ([
    {
      id: IDS.pend1,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-PEND-1",
      partyType: "company",
      partyName: "PW Board Alpha Traders",
      contactName: "Tariq",
      contactEmail: "alpha@pw-board.example",
      contactPhone: "+923001112233",
      description: "Monthly steel supply",
      projectRef: "PRJ-PW-01",
      invoiceDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      amountTotal: 12500,
      amountPaid: 0,
      status: "pending",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "PW board seed pending overdue",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.pend2,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-PEND-2",
      partyType: "company",
      partyName: "PW Board Due Today Co",
      contactName: "Sana",
      contactEmail: "today@pw-board.example",
      contactPhone: "+923002223344",
      description: "Consultation fee",
      projectRef: "PRJ-PW-02",
      invoiceDate: past5d,
      dueDate: today,
      currency: "PKR",
      amountTotal: 8000,
      amountPaid: 0,
      status: "pending",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.pend3,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-PEND-3",
      partyType: "company",
      partyName: "PW Board Next Week Ltd",
      contactName: "Bilal",
      contactEmail: "nextweek@pw-board.example",
      contactPhone: "+923003334455",
      description: "Equipment maintenance",
      projectRef: "",
      invoiceDate: today,
      dueDate: plus3d,
      currency: "PKR",
      amountTotal: 4500,
      amountPaid: 0,
      status: "pending",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.attnAll,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-ATTN-ALL",
      partyType: "company",
      partyName: "PW Board Missing All",
      contactName: "",
      contactEmail: "",
      contactPhone: "",
      description: "Linked invoice missing details",
      projectRef: "",
      invoiceDate: today,
      dueDate: null,
      currency: "PKR",
      amountTotal: 19500,
      amountPaid: 0,
      status: "pending",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "sales",
      sourceDocumentId: validSourceDocId1,
      sourceDocumentNo: "SI-PW-1",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.attnPartial,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-ATTN-DUE",
      partyType: "company",
      partyName: "PW Board Missing DueDate",
      contactName: "Hina",
      contactEmail: "hina@pw-board.example",
      contactPhone: "+923004445566",
      description: "Linked invoice missing only due date",
      projectRef: "",
      invoiceDate: today,
      dueDate: null,
      currency: "PKR",
      amountTotal: 7200,
      amountPaid: 0,
      status: "pending",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "sales",
      sourceDocumentId: validSourceDocId2,
      sourceDocumentNo: "SI-PW-2",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.invMulti1,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-INV-M1",
      partyType: "company",
      partyName: "PW Board Multi Party",
      contactName: "Kamran",
      contactEmail: "multi@pw-board.example",
      contactPhone: "+923005556677",
      description: "Batch 1 delivery",
      projectRef: "",
      invoiceDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      amountTotal: 11000,
      amountPaid: 0,
      status: "invoiced",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.invMulti2,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-INV-M2",
      partyType: "company",
      partyName: "PW Board Multi Party",
      contactName: "Kamran",
      contactEmail: "multi@pw-board.example",
      contactPhone: "+923005556677",
      description: "Batch 2 delivery",
      projectRef: "",
      invoiceDate: past5d,
      dueDate: today,
      currency: "PKR",
      amountTotal: 14000,
      amountPaid: 0,
      status: "invoiced",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.sent1,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-SENT-1",
      partyType: "company",
      partyName: "PW Board Sent Co",
      contactName: "Zain",
      contactEmail: "sent@pw-board.example",
      contactPhone: "+923006667788",
      description: "Sent invoice receivable",
      projectRef: "PRJ-SENT",
      invoiceDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      amountTotal: 20000,
      amountPaid: 0,
      status: "sent",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "Testing partial + full payments",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.proc1,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-PROC-1",
      partyType: "company",
      partyName: "PW Board Process Co",
      contactName: "Nadia",
      contactEmail: "proc@pw-board.example",
      contactPhone: "+923007778899",
      description: "Under process partial paid",
      projectRef: "",
      invoiceDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      amountTotal: 10000,
      amountPaid: 4000,
      status: "in_process",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.paid1,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-PAID-1",
      partyType: "company",
      partyName: "PW Board Paid Co",
      contactName: "Omar",
      contactEmail: "paid@pw-board.example",
      contactPhone: "+923008889900",
      description: "Already settled receivable",
      projectRef: "",
      invoiceDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      amountTotal: 10000,
      amountPaid: 10000,
      status: "paid",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.disp1,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-DISP-1",
      partyType: "company",
      partyName: "PW Board Disputed Co",
      contactName: "Farhan",
      contactEmail: "disp@pw-board.example",
      contactPhone: "+923009990011",
      description: "Disputed amount review",
      projectRef: "",
      invoiceDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      amountTotal: 15000,
      amountPaid: 0,
      status: "disputed",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "Customer contested rate",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.longCard,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-LONG-1",
      partyType: "company",
      partyName: "PW Board Supercalifragilisticexpialidocious Engineering & Precision Manufacturing Corporation Pvt Ltd",
      contactName: "Very Long Contact Name Example",
      contactEmail: "very.long.department.accounts.payable@pw-board-enterprise.example.com",
      contactPhone: "+923111234567",
      description: "Long description edge case with paisa amount",
      projectRef: "LONG-REF-2026-999999",
      invoiceDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      amountTotal: 12345.67,
      amountPaid: 0,
      status: "pending",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "Line 1\nLine 2",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: IDS.zeroCard,
      tenantId: TENANT_ID,
      referenceNo: "PW-BOARD-ZERO-1",
      partyType: "company",
      partyName: "PW Board Zero Balance",
      contactName: "",
      contactEmail: "zero@pw-board.example",
      contactPhone: "+923121234567",
      description: "Zero balance edge case",
      projectRef: "",
      invoiceDate: today,
      dueDate: null,
      currency: "PKR",
      amountTotal: 0,
      amountPaid: 0,
      status: "pending",
      boardPosition: 0,
      createdBy: USER_ID,
      source: "manual",
      notes: "",
      tags: "pw-board",
      cadence: "once",
      boardStage: null,
      createdAt: now,
      updatedAt: now,
    },
  ]).map((r) => ({ ...baseRow, ...r }));

  const { error: rErr } = await sb.from("Receivable").upsert(receivables, { onConflict: "id" });
  if (rErr) throw new Error(`Receivable upsert failed: ${rErr.message}`);

  const invoices = [
    {
      id: IDS.invoiceMulti1,
      tenantId: TENANT_ID,
      invoiceNo: "COL-PW-M1",
      receivableId: IDS.invMulti1,
      templateId: "standard",
      type: "standard",
      partyName: "PW Board Multi Party",
      issueDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      subtotal: 11000,
      tax: 0,
      total: 11000,
      status: "final",
      version: 1,
      createdBy: USER_ID,
      createdAt: now,
      updatedAt: now,
      mergedIntoId: null,
    },
    {
      id: IDS.invoiceMulti2,
      tenantId: TENANT_ID,
      invoiceNo: "COL-PW-M2",
      receivableId: IDS.invMulti2,
      templateId: "standard",
      type: "standard",
      partyName: "PW Board Multi Party",
      issueDate: past5d,
      dueDate: today,
      currency: "PKR",
      subtotal: 14000,
      tax: 0,
      total: 14000,
      status: "final",
      version: 1,
      createdBy: USER_ID,
      createdAt: now,
      updatedAt: now,
      mergedIntoId: null,
    },
    {
      id: IDS.invoiceSent1,
      tenantId: TENANT_ID,
      invoiceNo: "COL-PW-S1",
      receivableId: IDS.sent1,
      templateId: "standard",
      type: "standard",
      partyName: "PW Board Sent Co",
      issueDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      subtotal: 20000,
      tax: 0,
      total: 20000,
      status: "final",
      version: 1,
      createdBy: USER_ID,
      createdAt: now,
      updatedAt: now,
      mergedIntoId: null,
    },
    {
      id: IDS.invoiceProc1,
      tenantId: TENANT_ID,
      invoiceNo: "COL-PW-P1",
      receivableId: IDS.proc1,
      templateId: "standard",
      type: "standard",
      partyName: "PW Board Process Co",
      issueDate: past10d,
      dueDate: past5d,
      currency: "PKR",
      subtotal: 10000,
      tax: 0,
      total: 10000,
      status: "final",
      version: 1,
      createdBy: USER_ID,
      createdAt: now,
      updatedAt: now,
      mergedIntoId: null,
    },
  ];
  const { error: iErr } = await sb.from("CollectionInvoice").upsert(invoices, { onConflict: "id" });
  if (iErr) throw new Error(`CollectionInvoice upsert failed: ${iErr.message}`);

  const lines = [
    { id: detUuid("line-m1"), invoiceId: IDS.invoiceMulti1, receivableId: IDS.invMulti1, description: "Batch 1 delivery", qty: 1, rate: 11000, amount: 11000 },
    { id: detUuid("line-m2"), invoiceId: IDS.invoiceMulti2, receivableId: IDS.invMulti2, description: "Batch 2 delivery", qty: 1, rate: 14000, amount: 14000 },
    { id: detUuid("line-s1"), invoiceId: IDS.invoiceSent1, receivableId: IDS.sent1, description: "Sent invoice receivable", qty: 1, rate: 20000, amount: 20000 },
    { id: detUuid("line-p1"), invoiceId: IDS.invoiceProc1, receivableId: IDS.proc1, description: "Under process partial paid", qty: 1, rate: 10000, amount: 10000 },
  ];
  const { error: lErr } = await sb.from("CollectionInvoiceLine").upsert(lines, { onConflict: "id" });
  if (lErr) throw new Error(`CollectionInvoiceLine upsert failed: ${lErr.message}`);

  const payments = [
    {
      id: IDS.paymentProc1,
      tenantId: TENANT_ID,
      receivableId: IDS.proc1,
      amount: 4000,
      paidOn: past5d,
      method: "cash",
      reference: "PW-PAY-PARTIAL",
      notes: "Initial installment",
      confirmedBy: USER_ID,
      confirmedAt: now,
      approvalStatus: "approved",
    },
    {
      id: IDS.paymentPaid1,
      tenantId: TENANT_ID,
      receivableId: IDS.paid1,
      amount: 10000,
      paidOn: past5d,
      method: "bank_transfer_meezan_muhammad_aslam_bhatti",
      reference: "PW-PAY-FULL",
      notes: "Settled in full",
      confirmedBy: USER_ID,
      confirmedAt: now,
      approvalStatus: "approved",
    },
  ];
  const { error: pErr } = await sb.from("ReceivablePayment").upsert(payments, { onConflict: "id" });
  if (pErr) throw new Error(`ReceivablePayment upsert failed: ${pErr.message}`);

  console.log(`Seeded ${receivables.length} PW-BOARD receivables, ${invoices.length} invoices, ${payments.length} payments.`);
}

const cmd = process.argv[2];
if (cmd === "--cleanup") {
  cleanup().catch((e) => { console.error(e); process.exit(1); });
} else {
  seed().catch((e) => { console.error(e); process.exit(1); });
}
