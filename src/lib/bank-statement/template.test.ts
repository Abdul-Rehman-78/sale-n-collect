import { describe, expect, it } from "vitest";
import { parseStatementAmount } from "@/lib/bank-statement/core";
import { extractStatement, headerCellsOf, markdownToSource, sheetToSource } from "@/lib/bank-statement/extract";
import { matchClientByName, nameWords } from "@/lib/bank-statement/match";
import {
  HBL_LAKECITY_DEFINITION,
  mapOptionsOf,
  parseTemplateDefinition,
  pickTemplateByFingerprint,
} from "@/lib/bank-statement/template";

const HBL_ROWS = [
  ["Date", "Description", "Reference Number", "Amount", "Balance"],
  ["12 May 2026", "IBFT CR MZB IZBAH 0512", "", "PKR123,194.00Cr", "PKR123,194.00"],
  ["", "May12-06:33:16 P-892071-202600", "", "", ""],
  ["", "02470106857364-MZB STYLISH", "", "", ""],
  ["", "ASSOCIATE SMC PVT LTD INTERNET PK OTHERS Onelink R2 VALUE DATE:12 May 2026", "", "", ""],
  ["12 May 2026", "RAAST P2P FT 2026-05-12 090011", "4825182324", "PKR120,079.00Cr", "PKR243,273.00"],
  ["", "HBL PK83HABB0053117000211803 AL-NASAR TRADER", "", "", ""],
  ["12 May 2026", "Utility bill K-Electric", "", "PKR3,273.00Dr", "PKR240,000.00"],
];

describe("Cr/Dr suffix without a space", () => {
  it("reads PKR123,194.00Cr as a credit and ...Dr as a debit", () => {
    expect(parseStatementAmount("PKR123,194.00Cr")).toMatchObject({ value: 123194, side: "cr" });
    expect(parseStatementAmount("PKR3,273.00Dr")).toMatchObject({ value: 3273, side: "dr" });
    expect(parseStatementAmount("PKR243,273.00")).toMatchObject({ value: 243273, side: null });
  });
});

describe("HBL template extraction", () => {
  const options = mapOptionsOf(HBL_LAKECITY_DEFINITION);
  const result = extractStatement(sheetToSource(HBL_ROWS), options);

  it("joins multi-line descriptions and splits credits from debits", () => {
    expect(result.transactions).toHaveLength(3);
    const [first, second, third] = result.transactions;
    expect(first).toMatchObject({ txnDate: "2026-05-12", credit: 123194, debit: 0, balance: 123194 });
    expect(first!.description).toContain("STYLISH ASSOCIATE SMC PVT LTD");
    expect(second).toMatchObject({ credit: 120079, reference: "4825182324", balance: 243273 });
    expect(second!.description).toContain("AL-NASAR TRADER");
    expect(third).toMatchObject({ debit: 3273, credit: 0, balance: 240000 });
  });

  it("passes the running balance check with the opening balance derived", () => {
    expect(result.reconciliation.checks.find((c) => c.code === "running_balance")?.pass).toBe(true);
    expect(result.reconciliation.openingBalance).toBe(0);
  });
});

describe("client name matching", () => {
  const clients = [
    { id: "a", name: "Stylish Associate (SMC-Private) Limited" },
    { id: "b", name: "Al-Nasar Traders" },
    { id: "c", name: "Said Naam Pvt Ltd" },
    { id: "d", name: "Izbah" },
  ];

  it("ignores numbers, codes and bank words when reading a narration", () => {
    const words = nameWords("IBFT CR MZB IZBAH 0512 May12-06:33:16 P-892071 STYLISH ASSOCIATE SMC PVT LTD INTERNET PK OTHERS");
    expect(words).toContain("STYLISH");
    expect(words).toContain("ASSOCIATE");
    expect(words).not.toContain("IBFT");
    expect(words).not.toContain("0512");
  });

  it("finds the client whose name words appear in the description", () => {
    const text = "IBFT CR MZB IZBAH 0512 02470106857364-MZB STYLISH ASSOCIATE SMC PVT LTD INTERNET PK OTHERS";
    expect(matchClientByName(text, clients)?.id).toBe("a");
  });

  it("does not match on a single word of a multi-word name", () => {
    expect(matchClientByName("RAAST P2P FT HBL PK83 NASAR", clients)).toBeNull();
  });

  it("returns null when two clients fit equally", () => {
    const twins = [{ id: "x", name: "Green Valley Foods" }, { id: "y", name: "Green Valley Mills" }];
    expect(matchClientByName("transfer GREEN VALLEY", twins)).toBeNull();
  });
});

describe("template selection", () => {
  it("picks the template whose header fingerprint is present", () => {
    const templates = [
      { id: "generic", definition: parseTemplateDefinition({ fingerprint: ["Date", "Narration"] }) },
      { id: "hbl", definition: HBL_LAKECITY_DEFINITION },
    ];
    expect(pickTemplateByFingerprint(templates, headerCellsOf(sheetToSource(HBL_ROWS)))?.id).toBe("hbl");
    expect(pickTemplateByFingerprint(templates, ["Foo", "Bar"])).toBeNull();
  });
});

// Real layout from the LAKECITY_MALL_HBL PDF as returned by Firecrawl (descriptions shortened, numbers unchanged).
const HBL_MARKDOWN = `
# Opening Balance : PKR0.00 | Closing Balance : PKR0.00

| Account Statement |  |  |  |  |
| --- | --- | --- | --- | --- |
| Date | Description | Reference Number | Amount | Balance |
| 12 May 2026 | IBFT CR MZB IZBAH 0512 MZB STYLISH ASSOCIATE SMC PVT LTD VALUE DATE:12 May 2026 |  | PKR123,194.00Cr | PKR123,194.00 |
| 12 May 2026 | RAAST P2P AL-NASAR TRADER VALUE DATE:12 May 2026 | 4825182324 | PKR120,079.00Cr | PKR243,273.00 |
| 12 May 2026 | IBFT CR MZB 13BAH MZB S.M ENTERPRISES ISLAMABAD PK | PKR84,843.00Cr | PKR328,116.00 |  |
| Date | Description | Reference Number | Amount | Balance |
| 20 May 2026 | FT CR 19258121-FFP21 5307 |  | PKR157,228.00Cr | PKR485,344.00 |
| 20 May 2026 | 2488224617 ALHABIB PAYMENT |  |  |  |
| 20 May 2026 | SYSTEM ITED INTERNT PK R2 |  |  |  |
| 20 May 2026 | S FAISAL BR VALUE DATE:20 May 2026 |  |  |  |
| 20 May 2026 | TRF T.CALL DR TRANSFER |  | PKR485,344.00Dr | PKR0.00 |
| 20 May 2026 | AMOUNT 1173030884010 VALUE |  |  |  |
| 21 May 2026 | TRANSFER DEBIT COURIER |  | PKR69.60Dr | -PKR69.60 |
| 21 May 2026 | CHG CHQ#00002209 AMT:69.60 |  |  |  |
| 21 May 2026 | TRNSFERS CHQ DR | 11339050 | PKR853,206.00Dr | -PKR853,275.60 |
| 21 May 2026 | R2 VALUE DATE:21 May 2026 |  |  |  |
`;

describe("HBL PDF as returned by Firecrawl", () => {
  const result = extractStatement(markdownToSource(HBL_MARKDOWN), mapOptionsOf(HBL_LAKECITY_DEFINITION));
  const rows = result.transactions;

  it("has one transaction per dated row with an amount, not one per wrapped fragment", () => {
    expect(rows).toHaveLength(7);
    expect(rows.every((row) => !row.flags.includes("no_amount"))).toBe(true);
  });

  it("reads Amount and Balance when an empty Reference cell shifted them left", () => {
    expect(rows[2]).toMatchObject({ credit: 84843, debit: 0, balance: 328116, reference: "" });
  });

  it("folds wrapped fragments into the description of the row above", () => {
    const wrapped = rows.find((row) => row.credit === 157228)!;
    expect(wrapped.description).toContain("2488224617 ALHABIB PAYMENT");
    expect(wrapped.description).toContain("S FAISAL BR VALUE DATE:20 May 2026");
    expect(rows.find((row) => row.debit === 485344)!.description).toContain("AMOUNT 1173030884010");
  });

  it("keeps negative balances negative and still reconciles the running balance", () => {
    expect(rows.find((row) => row.debit === 69.6)!.balance).toBe(-69.6);
    expect(rows.find((row) => row.debit === 853206)!.balance).toBe(-853275.6);
    expect(result.reconciliation.checks.find((check) => check.code === "running_balance")?.pass).toBe(true);
  });

  it("counts transaction lines the same way as rows read", () => {
    expect(result.reconciliation.checks.find((check) => check.code === "dates")?.pass).toBe(true);
    expect(result.reconciliation.checks.find((check) => check.code === "amounts")?.pass).toBe(true);
  });
});
