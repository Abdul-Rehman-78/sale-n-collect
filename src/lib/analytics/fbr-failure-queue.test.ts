import { describe, expect, it } from "vitest";
import type { Document, FbrSubmissionLog, Party } from "@/types/database";
import { buildFbrFailureQueue } from "./fbr-failure-queue";
import { fbrErrorGuide } from "./fbr-error-guide";

function doc(id: string, number: string, date: string, partyId: string | null = "p1") {
  return { id, number, date, partyId, type: "sale_invoice", fbrStatus: "failed" } as unknown as Document;
}

function log(invoiceId: string, attemptNumber: number, responsePayload: unknown, httpStatus = 200): FbrSubmissionLog {
  return {
    id: `${invoiceId}-${attemptNumber}`,
    invoiceId,
    requestPayload: "{}",
    responsePayload: JSON.stringify(responsePayload),
    httpStatus,
    attemptNumber,
    submittedAt: `2026-09-0${attemptNumber}T10:00:00.000Z`,
  };
}

const coded = (code: string, message = "PRAL message") => ({
  validationResponse: { invoiceStatuses: [{ statusCode: "01", errorCode: code, error: message }] },
});

const parties = [{ id: "p1", name: "Acme Traders" } as unknown as Party];

describe("buildFbrFailureQueue", () => {
  it("groups invoices by the error code of their latest attempt", () => {
    const sales = [doc("a", "SI-1", "2026-09-02"), doc("b", "SI-2", "2026-09-03")];
    const logs = [log("a", 1, coded("0052")), log("b", 1, coded("0052")), log("b", 2, coded("0046"))];
    const queue = buildFbrFailureQueue({ failedSales: sales, parties, logs });

    expect(queue.failed).toBe(2);
    const byCode = Object.fromEntries(queue.codes.map((c) => [c.code, c.invoiceCount]));
    expect(byCode).toEqual({ "0052": 1, "0046": 1 });
    expect(queue.noCode).toBeNull();
  });

  it("lists newest invoices first with customer name and an invoice link", () => {
    const sales = [doc("a", "SI-1", "2026-09-01"), doc("b", "SI-2", "2026-09-05")];
    const logs = [log("a", 1, coded("0053")), log("b", 1, coded("0053"))];
    const [row] = buildFbrFailureQueue({ failedSales: sales, parties, logs }).codes;

    expect(row.invoices.map((i) => i.number)).toEqual(["SI-2", "SI-1"]);
    expect(row.invoices[0]).toMatchObject({ partyName: "Acme Traders", href: "/docs/sale_invoice/SI-2" });
    expect(row.title).toBe(fbrErrorGuide("0053").title);
  });

  it("puts failures without a code in the no-code group, which is the only retryable group", () => {
    const sales = [doc("a", "SI-1", "2026-09-02")];
    const logs = [log("a", 1, { error: "Gateway timeout" }, 0)];
    const queue = buildFbrFailureQueue({ failedSales: sales, parties, logs });

    expect(queue.codes).toEqual([]);
    expect(queue.noCode).not.toBeNull();
    expect(queue.noCode?.retryable).toBe(true);
    expect(queue.noCode?.invoiceCount).toBe(1);
  });

  it("treats invoices with no logs in the window as no-code", () => {
    const queue = buildFbrFailureQueue({ failedSales: [doc("z", "SI-9", "2026-09-02")], parties, logs: [] });
    expect(queue.noCode?.invoices.map((i) => i.number)).toEqual(["SI-9"]);
  });

  it("returns an empty queue when nothing failed", () => {
    expect(buildFbrFailureQueue({ failedSales: [], parties, logs: [] })).toEqual({ failed: 0, codes: [], noCode: null });
  });

  it("caps listed invoices per code and reports the remainder", () => {
    const sales = Array.from({ length: 10 }, (_, i) => doc(`i${i}`, `SI-${i}`, `2026-09-${String(i + 1).padStart(2, "0")}`));
    const logs = sales.map((s) => log(s.id, 1, coded("0052")));
    const [row] = buildFbrFailureQueue({ failedSales: sales, parties, logs }).codes;

    expect(row.invoiceCount).toBe(10);
    expect(row.invoices).toHaveLength(8);
    expect(row.moreCount).toBe(2);
  });

  it("falls back to the PRAL message for codes without a guide entry", () => {
    const guide = fbrErrorGuide("9999", "Something PRAL said");
    expect(guide.title).toBe("FBR error 9999");
    expect(guide.meaning).toBe("Something PRAL said");
  });
});
