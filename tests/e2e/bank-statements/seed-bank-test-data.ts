import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const TENANT_ID = "mia-arabia-df404b6e";
const USER_ID = "5273ee87-ad8f-48fb-99cb-9a78d5b9466f";
const BACKUP_FILE = path.join(__dirname, ".auth/board-layout-backup.json");

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export function detUuid(label: string): string {
  const hash = crypto.createHash("sha256").update(`pw-bank-stmt:${TENANT_ID}:${label}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export const BANK_TEST_IDS = {
  partyAlpha: detUuid("party-alpha"),
  partyBeta: detUuid("party-beta"),
  rcvExact: detUuid("rcv-exact"),
  rcvPartial: detUuid("rcv-partial"),
  rcvSmall: detUuid("rcv-small"),
  rcvSuggest: detUuid("rcv-suggest"),
  rcvKeep: detUuid("rcv-keep"),
  stmtMixed: detUuid("stmt-mixed"),
  stmtPartialFail: detUuid("stmt-partial-fail"),
  stmtGroupFailed: detUuid("stmt-group-failed"),
  stmtGroupOk: detUuid("stmt-group-ok"),
  stmtZeroCredit: detUuid("stmt-zero-credit"),
  stmtApplied: detUuid("stmt-applied"),
  appliedPayKeep: detUuid("pay-applied-keep"),
  appliedLaneRcv: detUuid("rcv-applied-lane"),
  appliedLanePay: detUuid("pay-applied-lane"),
};

const ALL_SEED_STMTS = [
  BANK_TEST_IDS.stmtMixed,
  BANK_TEST_IDS.stmtPartialFail,
  BANK_TEST_IDS.stmtGroupFailed,
  BANK_TEST_IDS.stmtGroupOk,
  BANK_TEST_IDS.stmtZeroCredit,
  BANK_TEST_IDS.stmtApplied,
];

const ALL_SEED_RCVS = [
  BANK_TEST_IDS.rcvExact,
  BANK_TEST_IDS.rcvPartial,
  BANK_TEST_IDS.rcvSmall,
  BANK_TEST_IDS.rcvSuggest,
  BANK_TEST_IDS.rcvKeep,
  BANK_TEST_IDS.appliedLaneRcv,
];

const ALL_SEED_PARTIES = [BANK_TEST_IDS.partyAlpha, BANK_TEST_IDS.partyBeta];

async function cleanup() {
  // Find all PW-uploaded or seeded statements for this tenant
  const { data: pwStmts } = await sb
    .from("CollectionBankStatement")
    .select("id,fileName")
    .eq("tenantId", TENANT_ID)
    .or("fileName.like.pw-%,fileName.like.PW-%");

  const stmtIds = [...new Set([...ALL_SEED_STMTS, ...(pwStmts ?? []).map((s) => s.id)])];

  if (stmtIds.length) {
    const { data: txns } = await sb
      .from("CollectionBankStatementTransaction")
      .select("id,receivableId,paymentId")
      .in("statementId", stmtIds);

    const createdRcvIds = [
      ...new Set([
        ...ALL_SEED_RCVS,
        ...(txns ?? []).map((t) => t.receivableId).filter((id): id is string => Boolean(id)),
      ]),
    ];
    const payIds = (txns ?? []).map((t) => t.paymentId).filter((id): id is string => Boolean(id));

    if (payIds.length) {
      await sb.from("ReceivablePayment").delete().in("id", payIds);
    }
    if (createdRcvIds.length) {
      await sb.from("ReceivableStatusHistory").delete().in("receivableId", createdRcvIds);
      await sb.from("ReceivablePayment").delete().in("receivableId", createdRcvIds);
      await sb.from("Receivable").delete().in("id", createdRcvIds);
    }
    await sb.from("CollectionBankStatementTransaction").delete().in("statementId", stmtIds);
    await sb.from("CollectionBankStatement").delete().in("id", stmtIds);
  } else {
    await sb.from("ReceivableStatusHistory").delete().in("receivableId", ALL_SEED_RCVS);
    await sb.from("ReceivablePayment").delete().in("receivableId", ALL_SEED_RCVS);
    await sb.from("Receivable").delete().in("id", ALL_SEED_RCVS);
  }

  // Also delete any inline-created PW customers
  const { data: pwParties } = await sb
    .from("Party")
    .select("id")
    .eq("tenantId", TENANT_ID)
    .or("name.like.PW Bank%,name.like.PW-BANK%");
  const partyIds = [...new Set([...ALL_SEED_PARTIES, ...(pwParties ?? []).map((p) => p.id)])];
  if (partyIds.length) {
    await sb.from("Party").delete().in("id", partyIds);
  }

  // Restore board layout backup if present
  if (fs.existsSync(BACKUP_FILE)) {
    const backup = JSON.parse(fs.readFileSync(BACKUP_FILE, "utf8")) as { layoutValue: string | null };
    if (backup.layoutValue !== null) {
      await sb
        .from("AppSetting")
        .update({ value: backup.layoutValue })
        .eq("tenantId", TENANT_ID)
        .eq("key", "collections_board_layout");
    }
    fs.unlinkSync(BACKUP_FILE);
  }

  console.log("Cleaned up PW bank statement test data.");
}

async function seed() {
  fs.mkdirSync(path.dirname(BACKUP_FILE), { recursive: true });
  if (!fs.existsSync(BACKUP_FILE)) {
    const { data: layoutSetting } = await sb
      .from("AppSetting")
      .select("value")
      .eq("tenantId", TENANT_ID)
      .eq("key", "collections_board_layout")
      .maybeSingle();
    fs.writeFileSync(BACKUP_FILE, JSON.stringify({ layoutValue: layoutSetting?.value ?? null }, null, 2));
  }

  // Clean first without deleting backup
  const savedBackup = fs.readFileSync(BACKUP_FILE, "utf8");
  await cleanup();
  fs.writeFileSync(BACKUP_FILE, savedBackup);

  const now = new Date().toISOString();

  // 1. Seed customers
  const { error: partyErr } = await sb.from("Party").insert([
    {
      id: BANK_TEST_IDS.partyAlpha,
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW Bank Alpha Traders",
      nameUr: "",
      ntn: "1234567-8",
      strn: "",
      cnic: "",
      registrationType: "Registered",
      province: "Punjab",
      phone: "+923001112233",
      address: "Plot 12, Industrial Area, Lahore",
    },
    {
      id: BANK_TEST_IDS.partyBeta,
      tenantId: TENANT_ID,
      kind: "customer",
      name: "PW Bank Beta Logistics",
      nameUr: "",
      ntn: "7654321-0",
      strn: "",
      cnic: "",
      registrationType: "Registered",
      province: "Sindh",
      phone: "+923009998877",
      address: "Suite 4, Clifton, Karachi",
    },
  ]);
  if (partyErr) throw new Error(`Party insert failed: ${partyErr.message}`);

  // 2. Seed receivables
  const baseRcv = {
    tenantId: TENANT_ID,
    partyType: "company",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    projectRef: "",
    workDate: null,
    invoiceDate: "2026-11-01",
    dueDate: "2026-11-25",
    taxId: "",
    currency: "PKR",
    taxRate: 0,
    taxAmount: 0,
    boardPosition: 0,
    assignedTo: null,
    createdBy: USER_ID,
    notes: "PW bank statement test seed",
    tags: "pw-bank-stmt",
    doNotMessage: true,
    cadence: "once",
    parentId: null,
    quotationConfig: "",
    boardStage: null,
    sourceDocumentId: null,
    sourceDocumentNo: "",
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const { error: rcvErr } = await sb.from("Receivable").insert([
    {
      ...baseRcv,
      id: BANK_TEST_IDS.rcvExact,
      referenceNo: "PW-BS-RCV-EXACT",
      partyId: BANK_TEST_IDS.partyAlpha,
      partyName: "PW Bank Alpha Traders",
      description: "Exact match invoice",
      amountTotal: 50000,
      amountPaid: 0,
      status: "pending",
      source: "manual",
    },
    {
      ...baseRcv,
      id: BANK_TEST_IDS.rcvPartial,
      referenceNo: "PW-BS-RCV-PARTIAL",
      partyId: BANK_TEST_IDS.partyBeta,
      partyName: "PW Bank Beta Logistics",
      description: "Partial payment invoice",
      amountTotal: 120000,
      amountPaid: 0,
      status: "pending",
      source: "manual",
    },
    {
      ...baseRcv,
      id: BANK_TEST_IDS.rcvSmall,
      referenceNo: "PW-BS-RCV-SMALL",
      partyId: BANK_TEST_IDS.partyAlpha,
      partyName: "PW Bank Alpha Traders",
      description: "Small receivable for overpayment failure test",
      amountTotal: 10000,
      amountPaid: 0,
      status: "pending",
      source: "manual",
    },
    {
      ...baseRcv,
      id: BANK_TEST_IDS.rcvSuggest,
      referenceNo: "PW-BS-RCV-SUGGEST",
      partyId: BANK_TEST_IDS.partyBeta,
      partyName: "PW Bank Beta Logistics",
      description: "Suggested match invoice",
      amountTotal: 75000,
      amountPaid: 0,
      status: "pending",
      source: "manual",
    },
    {
      ...baseRcv,
      id: BANK_TEST_IDS.rcvKeep,
      referenceNo: "PW-BS-RCV-KEEP",
      partyId: BANK_TEST_IDS.partyAlpha,
      partyName: "PW Bank Alpha Traders",
      description: "Existing receivable paid via applied statement",
      amountTotal: 25000,
      amountPaid: 25000,
      status: "paid",
      source: "manual",
    },
    {
      ...baseRcv,
      id: BANK_TEST_IDS.appliedLaneRcv,
      referenceNo: "PW-BS-LANE-1",
      partyId: null,
      partyName: "IBFT Unassigned Customer",
      description: "IBFT transfer for lane assignment",
      amountTotal: 18000,
      amountPaid: 18000,
      status: "paid",
      source: "bank_statement",
    },
  ]);
  if (rcvErr) throw new Error(`Receivable insert failed: ${rcvErr.message}`);

  const { error: payErr } = await sb.from("ReceivablePayment").insert([
    {
      id: BANK_TEST_IDS.appliedPayKeep,
      tenantId: TENANT_ID,
      receivableId: BANK_TEST_IDS.rcvKeep,
      amount: 25000,
      paidOn: "2026-10-20",
      method: "bank_transfer",
      reference: "REF-KEEP-1",
      notes: "Bank statement: pw-all-applied.csv",
      confirmedBy: USER_ID,
      confirmedAt: now,
      approvalStatus: "approved",
    },
    {
      id: BANK_TEST_IDS.appliedLanePay,
      tenantId: TENANT_ID,
      receivableId: BANK_TEST_IDS.appliedLaneRcv,
      amount: 18000,
      paidOn: "2026-10-21",
      method: "bank_transfer",
      reference: "REF-LANE-1",
      notes: "Bank statement: pw-all-applied.csv",
      confirmedBy: USER_ID,
      confirmedAt: now,
      approvalStatus: "approved",
    },
  ]);
  if (payErr) throw new Error(`ReceivablePayment insert failed: ${payErr.message}`);

  // 3. Seed Statements
  const mixedReconciliation = {
    openingBalance: 100000,
    closingBalance: 350000,
    openingSource: "stated",
    closingSource: "stated",
    totalCredits: 329500,
    totalDebits: 46000,
    rowCount: 28,
    sourceTransactionLines: 29,
    pass: false,
    checks: [
      { code: "arithmetic", label: "Opening − debits + credits = closing", pass: false, detail: "Off by 33,500." },
      { code: "running_balance", label: "Running balance follows each row", pass: false, detail: "Rows 5 do not follow the balance above them." },
      { code: "dates", label: "Every row has a readable date", pass: false, detail: "1 row(s) without a readable date." },
      { code: "amounts", label: "Every row has one valid amount", pass: false, detail: "2 row(s) with an empty, invalid or doubled amount." },
      { code: "row_count", label: "Rows read match the statement lines", pass: false, detail: "29 transaction line(s) in the source, 28 row(s) read." },
    ],
  };

  const passReconciliation = (totalCredits: number, totalDebits: number, rowCount: number, opening = 10000, closing = 10000 + totalCredits - totalDebits) => ({
    openingBalance: opening,
    closingBalance: closing,
    openingSource: "stated",
    closingSource: "stated",
    totalCredits,
    totalDebits,
    rowCount,
    sourceTransactionLines: rowCount,
    pass: true,
    checks: [
      { code: "arithmetic", label: "Opening − debits + credits = closing", pass: true, detail: "Totals agree." },
      { code: "running_balance", label: "Running balance follows each row", pass: true, detail: `${rowCount} row(s) checked.` },
      { code: "dates", label: "Every row has a readable date", pass: true, detail: `${rowCount} row(s) dated.` },
      { code: "amounts", label: "Every row has one valid amount", pass: true, detail: "No amount problems." },
      { code: "row_count", label: "Rows read match the statement lines", pass: true, detail: `${rowCount} row(s) read.` },
    ],
  });

  const { error: stmtErr } = await sb.from("CollectionBankStatement").insert([
    {
      id: BANK_TEST_IDS.stmtMixed,
      tenantId: TENANT_ID,
      fileName: "pw-edge-mixed.csv",
      mimeType: "text/csv",
      sourceKind: "excel",
      templateId: "",
      fileData: "",
      markdown: "",
      status: "needs_review",
      openingBalance: 100000,
      closingBalance: 350000,
      totalCredits: 329500,
      totalDebits: 46000,
      rowCount: 28,
      reconciliation: JSON.stringify(mixedReconciliation),
      error: "",
      uploadedBy: USER_ID,
      periodFrom: "2026-11-01",
      periodTo: "2026-11-03",
      createdAt: "2026-11-15T10:00:00.000Z",
      updatedAt: "2026-11-15T10:00:00.000Z",
    },
    {
      id: BANK_TEST_IDS.stmtPartialFail,
      tenantId: TENANT_ID,
      fileName: "pw-partial-fail.csv",
      mimeType: "text/csv",
      sourceKind: "excel",
      templateId: "",
      fileData: "",
      markdown: "",
      status: "needs_review",
      openingBalance: 10000,
      closingBalance: 65000,
      totalCredits: 55000,
      totalDebits: 0,
      rowCount: 2,
      reconciliation: JSON.stringify(passReconciliation(55000, 0, 2)),
      error: "",
      uploadedBy: USER_ID,
      periodFrom: "2026-11-04",
      periodTo: "2026-11-04",
      createdAt: "2026-11-15T10:05:00.000Z",
      updatedAt: "2026-11-15T10:05:00.000Z",
    },
    {
      id: BANK_TEST_IDS.stmtGroupFailed,
      tenantId: TENANT_ID,
      fileName: "pw-reupload-group.csv",
      mimeType: "text/csv",
      sourceKind: "excel",
      templateId: "",
      fileData: "",
      markdown: "",
      status: "failed",
      openingBalance: null,
      closingBalance: null,
      totalCredits: 0,
      totalDebits: 0,
      rowCount: 0,
      reconciliation: "{}",
      error: "No transactions were found in this file.",
      uploadedBy: USER_ID,
      periodFrom: null,
      periodTo: null,
      createdAt: "2026-11-15T09:50:00.000Z",
      updatedAt: "2026-11-15T09:50:00.000Z",
    },
    {
      id: BANK_TEST_IDS.stmtGroupOk,
      tenantId: TENANT_ID,
      fileName: "pw-reupload-group.csv",
      mimeType: "text/csv",
      sourceKind: "excel",
      templateId: "",
      fileData: "",
      markdown: "",
      status: "needs_review",
      openingBalance: 10000,
      closingBalance: 35000,
      totalCredits: 30000,
      totalDebits: 5000,
      rowCount: 3,
      reconciliation: JSON.stringify(passReconciliation(30000, 5000, 3)),
      error: "",
      uploadedBy: USER_ID,
      periodFrom: "2026-11-05",
      periodTo: "2026-11-05",
      createdAt: "2026-11-15T10:10:00.000Z",
      updatedAt: "2026-11-15T10:10:00.000Z",
    },
    {
      id: BANK_TEST_IDS.stmtZeroCredit,
      tenantId: TENANT_ID,
      fileName: "pw-zero-credit.csv",
      mimeType: "text/csv",
      sourceKind: "excel",
      templateId: "",
      fileData: "",
      markdown: "",
      status: "needs_review",
      openingBalance: 50000,
      closingBalance: 35000,
      totalCredits: 0,
      totalDebits: 15000,
      rowCount: 3,
      reconciliation: JSON.stringify(passReconciliation(0, 15000, 3, 50000, 35000)),
      error: "",
      uploadedBy: USER_ID,
      periodFrom: "2026-11-06",
      periodTo: "2026-11-06",
      createdAt: "2026-11-15T10:15:00.000Z",
      updatedAt: "2026-11-15T10:15:00.000Z",
    },
    {
      id: BANK_TEST_IDS.stmtApplied,
      tenantId: TENANT_ID,
      fileName: "pw-all-applied.csv",
      mimeType: "text/csv",
      sourceKind: "excel",
      templateId: "",
      fileData: "",
      markdown: "",
      status: "applied",
      openingBalance: 10000,
      closingBalance: 49000,
      totalCredits: 43000,
      totalDebits: 4000,
      rowCount: 3,
      reconciliation: JSON.stringify(passReconciliation(43000, 4000, 3)),
      error: "",
      uploadedBy: USER_ID,
      periodFrom: "2026-10-20",
      periodTo: "2026-10-21",
      createdAt: "2026-11-15T09:00:00.000Z",
      appliedAt: "2026-11-15T09:05:00.000Z",
      updatedAt: "2026-11-15T09:05:00.000Z",
    },
  ]);
  if (stmtErr) throw new Error(`Statement insert failed: ${stmtErr.message}`);

  // 4. Seed Transactions
  const mixedRows: Record<string, unknown>[] = [
    {
      id: detUuid("mixed-1"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: 1,
      txnDate: "2026-11-01",
      description: "RAAST P2P FT PW Bank Beta Logistics Invoice Payment",
      reference: "REF-SUGG-1",
      debit: 0,
      credit: 75000,
      balance: 175000,
      dedupeKey: "pw-mixed-1",
      flags: "",
      ignored: false,
      matchedReceivableId: BANK_TEST_IDS.rcvSuggest,
      matchSource: "suggested",
      clientName: "PW Bank Beta Logistics",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("mixed-2"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: 2,
      txnDate: "2026-11-01",
      description: "IBFT CR HBL AT&amp;T &lt;Enterprise&gt; Very Long Bank Narration For Testing Truncation And Popover Behavior Across Multiple Words And Account Tokens 0076-0095-006051-01-6 Value Date 01 Nov 2026",
      reference: "REF-LONG-2",
      debit: 0,
      credit: 40000,
      balance: 215000,
      dedupeKey: "pw-mixed-2",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("mixed-3"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: 3,
      txnDate: "2026-11-01",
      description: "IBFT CR Duplicate Earlier Import",
      reference: "REF-DUP-3",
      debit: 0,
      credit: 15000,
      balance: 230000,
      dedupeKey: "pw-mixed-3",
      flags: "duplicate",
      ignored: true,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("mixed-4"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: 4,
      txnDate: null,
      description: "ONL CLG Unreadable Date Row",
      reference: "REF-DATE-4",
      debit: 0,
      credit: 12000,
      balance: 242000,
      dedupeKey: "pw-mixed-4",
      flags: "bad_date",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("mixed-5"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: 5,
      txnDate: "2026-11-01",
      description: "TRF Bank Overdraft Fee",
      reference: "REF-NEG-5",
      debit: 8500,
      credit: 0,
      balance: -2500,
      dedupeKey: "pw-mixed-5",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("mixed-6"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: 6,
      txnDate: "2026-11-02",
      description: "TRF Memo Line Zero Amount",
      reference: "REF-ZERO-6",
      debit: 0,
      credit: 0,
      balance: -2500,
      dedupeKey: "pw-mixed-6",
      flags: "no_amount",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("mixed-7"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: 7,
      txnDate: "2026-11-02",
      description: "INTBRN Both Debit And Credit",
      reference: "REF-BOTH-7",
      debit: 500,
      credit: 500,
      balance: -2500,
      dedupeKey: "pw-mixed-7",
      flags: "both_amounts",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
  ];

  // Add rows 8..28 across Nov 2 and Nov 3
  let bal = -2500;
  for (let i = 8; i <= 28; i += 1) {
    const isDebit = i % 4 === 0;
    const credit = isDebit ? 0 : 10000;
    const debit = isDebit ? 7400 : 0;
    bal += credit - debit;
    mixedRows.push({
      id: detUuid(`mixed-${i}`),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtMixed,
      rowIndex: i,
      txnDate: i <= 18 ? "2026-11-02" : "2026-11-03",
      description: isDebit ? `TRF Vendor Payout #${i}` : `IBFT CR Short Credit #${i}`,
      reference: `REF-PW-${100 + i}`,
      debit,
      credit,
      balance: bal,
      dedupeKey: `pw-mixed-${i}`,
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    });
  }

  const otherRows: Record<string, unknown>[] = [
    // pw-partial-fail.csv
    {
      id: detUuid("pfail-1"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtPartialFail,
      rowIndex: 1,
      txnDate: "2026-11-04",
      description: "IBFT CR Clean Lane Credit",
      reference: "REF-PF-1",
      debit: 0,
      credit: 30000,
      balance: 40000,
      dedupeKey: "pw-pfail-1",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("pfail-2"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtPartialFail,
      rowIndex: 2,
      txnDate: "2026-11-04",
      description: "RAAST CR Overpayment Test Credit",
      reference: "REF-PF-2",
      debit: 0,
      credit: 25000,
      balance: 65000,
      dedupeKey: "pw-pfail-2",
      flags: "",
      ignored: false,
      matchedReceivableId: BANK_TEST_IDS.rcvSmall,
      matchSource: "manual",
      clientName: "PW Bank Alpha Traders",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    // pw-reupload-group.csv
    {
      id: detUuid("grp-1"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtGroupOk,
      rowIndex: 1,
      txnDate: "2026-11-05",
      description: "IBFT CR Grouped Credit 1",
      reference: "REF-GRP-1",
      debit: 0,
      credit: 20000,
      balance: 30000,
      dedupeKey: "pw-grp-1",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("grp-2"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtGroupOk,
      rowIndex: 2,
      txnDate: "2026-11-05",
      description: "TRF Grouped Debit",
      reference: "REF-GRP-2",
      debit: 5000,
      credit: 0,
      balance: 25000,
      dedupeKey: "pw-grp-2",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("grp-3"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtGroupOk,
      rowIndex: 3,
      txnDate: "2026-11-05",
      description: "RAAST CR Grouped Credit 2",
      reference: "REF-GRP-3",
      debit: 0,
      credit: 10000,
      balance: 35000,
      dedupeKey: "pw-grp-3",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    // pw-zero-credit.csv
    {
      id: detUuid("zero-1"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtZeroCredit,
      rowIndex: 1,
      txnDate: "2026-11-06",
      description: "TRF Office Rent Debit",
      reference: "REF-ZD-1",
      debit: 10000,
      credit: 0,
      balance: 40000,
      dedupeKey: "pw-zero-1",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("zero-2"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtZeroCredit,
      rowIndex: 2,
      txnDate: "2026-11-06",
      description: "ATM Utility Fee Debit",
      reference: "REF-ZD-2",
      debit: 3000,
      credit: 0,
      balance: 37000,
      dedupeKey: "pw-zero-2",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("zero-3"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtZeroCredit,
      rowIndex: 3,
      txnDate: "2026-11-06",
      description: "POS Stationery Debit",
      reference: "REF-ZD-3",
      debit: 2000,
      credit: 0,
      balance: 35000,
      dedupeKey: "pw-zero-3",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
    // pw-all-applied.csv
    {
      id: detUuid("app-1"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtApplied,
      rowIndex: 1,
      txnDate: "2026-10-20",
      description: "RAAST CR PW Bank Alpha Traders Paid Existing",
      reference: "REF-KEEP-1",
      debit: 0,
      credit: 25000,
      balance: 35000,
      dedupeKey: "pw-app-1",
      flags: "",
      ignored: false,
      matchedReceivableId: BANK_TEST_IDS.rcvKeep,
      matchSource: "manual",
      clientName: "PW Bank Alpha Traders",
      partyId: null,
      receivableId: null,
      paymentId: BANK_TEST_IDS.appliedPayKeep,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("app-2"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtApplied,
      rowIndex: 2,
      txnDate: "2026-10-21",
      description: "IBFT CR Unassigned Lane Credit",
      reference: "REF-LANE-1",
      debit: 0,
      credit: 18000,
      balance: 53000,
      dedupeKey: "pw-app-2",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: BANK_TEST_IDS.appliedLaneRcv,
      paymentId: BANK_TEST_IDS.appliedLanePay,
      applyError: "",
      notes: "",
    },
    {
      id: detUuid("app-3"),
      tenantId: TENANT_ID,
      statementId: BANK_TEST_IDS.stmtApplied,
      rowIndex: 3,
      txnDate: "2026-10-21",
      description: "TRF Bank Charges",
      reference: "REF-APP-3",
      debit: 4000,
      credit: 0,
      balance: 49000,
      dedupeKey: "pw-app-3",
      flags: "",
      ignored: false,
      matchedReceivableId: null,
      matchSource: "",
      clientName: "",
      partyId: null,
      receivableId: null,
      paymentId: null,
      applyError: "",
      notes: "",
    },
  ];

  const { error: txErr } = await sb.from("CollectionBankStatementTransaction").insert([...mixedRows, ...otherRows]);
  if (txErr) throw new Error(`Transaction insert failed: ${txErr.message}`);

  console.log("Seeded PW bank statement edge-case test data for Abdullah Mughal.");
}

const cmd = process.argv[2];
if (cmd === "cleanup") {
  cleanup().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  seed().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
