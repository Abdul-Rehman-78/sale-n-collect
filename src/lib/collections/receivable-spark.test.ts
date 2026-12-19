import { describe, expect, it } from "vitest";
import {
  buildReceivableSparkSeries,
  receivableBookDate,
  receivableSparkAsOfDates,
  type ReceivableSparkInput,
} from "@/lib/collections/receivable-spark";

const TODAY = "2026-10-25";

function row(partial: Partial<ReceivableSparkInput> & Pick<ReceivableSparkInput, "id" | "amountTotal">): ReceivableSparkInput {
  const amountPaid = partial.amountPaid ?? 0;
  const amountTotal = partial.amountTotal;
  const status = partial.status ?? "sent";
  const dueDate = partial.dueDate ?? "2026-11-01";
  const outstanding = partial.outstanding ?? Math.max(0, amountTotal - amountPaid);
  const overdue =
    partial.overdue ??
    (Boolean(dueDate) && dueDate < TODAY && status !== "paid" && status !== "written_off" && outstanding > 0);
  return {
    invoiceDate: partial.invoiceDate ?? "2026-10-20",
    createdAt: partial.createdAt ?? "2026-10-20T08:00:00.000Z",
    dueDate,
    amountPaid,
    status,
    outstanding,
    overdue,
    invoiceIssueDates: partial.invoiceIssueDates,
    ...partial,
    amountTotal,
    id: partial.id,
  };
}

function onDay(series: { value: number }[], earliest: string, day: string) {
  const dates = receivableSparkAsOfDates(earliest, TODAY);
  const index = dates.indexOf(day);
  expect(index).toBeGreaterThanOrEqual(0);
  return series[index]!.value;
}

describe("collections receivable sparklines", () => {
  it("returns a flat zero series when the tenant has no receivables", () => {
    const series = buildReceivableSparkSeries([], [], [], TODAY);
    expect(series.outstanding).toHaveLength(15);
    expect(series.outstanding.every((point) => point.value === 0)).toBe(true);
    expect(series.overdue.every((point) => point.value === 0)).toBe(true);
    expect(series.openItems.every((point) => point.value === 0)).toBe(true);
    expect(series.collected.every((point) => point.value === 0)).toBe(true);
  });

  it("keeps the last point equal to the headline outstanding, overdue, open count, and collected", () => {
    const rows = [
      row({ id: "open", amountTotal: 1_000, dueDate: "2026-10-22", status: "sent" }),
      row({
        id: "part",
        amountTotal: 500,
        amountPaid: 200,
        dueDate: "2026-12-01",
        status: "in_process",
        invoiceDate: "2026-10-21",
      }),
      row({
        id: "closed",
        amountTotal: 50,
        amountPaid: 50,
        status: "paid",
        dueDate: "2026-10-01",
        invoiceDate: "2026-10-18",
        outstanding: 0,
        overdue: false,
      }),
    ];
    const series = buildReceivableSparkSeries(
      rows,
      [
        { receivableId: "part", amount: 200, paidOn: "2026-10-24", approvalStatus: "approved" },
        { receivableId: "closed", amount: 50, paidOn: "2026-10-19", approvalStatus: "approved" },
      ],
      [],
      TODAY,
    );
    expect(series.outstanding.at(-1)?.value).toBe(1_300);
    expect(series.overdue.at(-1)?.value).toBe(1_000);
    expect(series.openItems.at(-1)?.value).toBe(2);
    expect(series.collected.at(-1)?.value).toBe(250);
  });

  it("steps outstanding, overdue, and collected on invoice, due, and payment dates", () => {
    const series = buildReceivableSparkSeries(
      [
        row({
          id: "a",
          amountTotal: 1_000,
          amountPaid: 400,
          outstanding: 600,
          invoiceDate: "2026-10-20",
          dueDate: "2026-10-22",
          status: "in_process",
        }),
      ],
      [{ receivableId: "a", amount: 400, paidOn: "2026-10-24", approvalStatus: "approved" }],
      [],
      TODAY,
    );
    expect(onDay(series.outstanding, "2026-10-20", "2026-10-19")).toBe(0);
    expect(onDay(series.outstanding, "2026-10-20", "2026-10-20")).toBe(1_000);
    expect(onDay(series.outstanding, "2026-10-20", "2026-10-24")).toBe(600);
    expect(onDay(series.overdue, "2026-10-20", "2026-10-22")).toBe(0);
    expect(onDay(series.overdue, "2026-10-20", "2026-10-23")).toBe(1_000);
    expect(onDay(series.overdue, "2026-10-20", "2026-10-24")).toBe(600);
    expect(onDay(series.collected, "2026-10-20", "2026-10-23")).toBe(0);
    expect(onDay(series.collected, "2026-10-20", "2026-10-24")).toBe(400);
    expect(onDay(series.openItems, "2026-10-20", "2026-10-24")).toBe(1);
    expect(series.outstanding.at(-1)?.value).toBe(600);
    expect(series.collected.at(-1)?.value).toBe(400);
  });

  it("does not copy one created-day peak onto every card", () => {
    const created = "2026-10-20T08:00:00.000Z";
    const series = buildReceivableSparkSeries(
      [
        row({
          id: "unpaid",
          amountTotal: 1_000,
          createdAt: created,
          invoiceDate: "2026-10-20",
          dueDate: "2026-10-01",
          status: "sent",
        }),
        row({
          id: "paid",
          amountTotal: 50,
          amountPaid: 50,
          createdAt: created,
          invoiceDate: "2026-10-20",
          dueDate: "2026-12-01",
          status: "paid",
          outstanding: 0,
          overdue: false,
        }),
      ],
      [{ receivableId: "paid", amount: 50, paidOn: "2026-10-24", approvalStatus: "approved" }],
      [],
      TODAY,
    );
    const shapes = [series.outstanding, series.overdue, series.openItems, series.collected].map((points) =>
      points.map((point) => point.value).join(","),
    );
    expect(new Set(shapes).size).toBe(4);
    expect(series.collected.filter((point) => point.value > 0).length).toBeGreaterThan(0);
    expect(series.collected.some((point) => point.value === 0)).toBe(true);
    expect(series.outstanding.at(-1)?.value).not.toBe(series.collected.at(-1)?.value);
  });

  it("drops open and overdue when a receivable is written off, and keeps its balance in outstanding", () => {
    const series = buildReceivableSparkSeries(
      [
        row({
          id: "wo",
          amountTotal: 300,
          status: "written_off",
          dueDate: "2026-10-21",
          invoiceDate: "2026-10-20",
          outstanding: 300,
          overdue: false,
        }),
      ],
      [],
      [{ receivableId: "wo", toStatus: "written_off", changedAt: "2026-10-23T10:00:00.000Z" }],
      TODAY,
    );
    expect(onDay(series.openItems, "2026-10-20", "2026-10-22")).toBe(1);
    expect(onDay(series.openItems, "2026-10-20", "2026-10-23")).toBe(0);
    expect(onDay(series.overdue, "2026-10-20", "2026-10-22")).toBe(300);
    expect(onDay(series.overdue, "2026-10-20", "2026-10-23")).toBe(0);
    expect(onDay(series.outstanding, "2026-10-20", "2026-10-23")).toBe(300);
    expect(series.openItems.at(-1)?.value).toBe(0);
    expect(series.overdue.at(-1)?.value).toBe(0);
    expect(series.outstanding.at(-1)?.value).toBe(300);
  });

  it("ignores rejected payments and still matches collected when payment rows do not sum to amount paid", () => {
    const series = buildReceivableSparkSeries(
      [
        row({
          id: "mismatch",
          amountTotal: 1_000,
          amountPaid: 100,
          status: "in_process",
          invoiceDate: "2026-10-21",
          dueDate: "2026-12-01",
          outstanding: 900,
          overdue: false,
        }),
      ],
      [
        { receivableId: "mismatch", amount: 40, paidOn: "2026-10-22", approvalStatus: "approved" },
        { receivableId: "mismatch", amount: 500, paidOn: "2026-10-22", approvalStatus: "rejected" },
      ],
      [],
      TODAY,
    );
    expect(onDay(series.collected, "2026-10-21", "2026-10-21")).toBe(100);
    expect(series.collected.at(-1)?.value).toBe(100);
    expect(series.outstanding.at(-1)?.value).toBe(900);
  });

  it("uses a linked invoice issue date when the receivable has no invoice date", () => {
    const sample = row({
      id: "issued",
      amountTotal: 10,
      invoiceDate: null,
      invoiceIssueDates: ["2026-09-02", "2026-09-15"],
      createdAt: "2026-10-01T00:00:00.000Z",
    });
    expect(receivableBookDate(sample, TODAY)).toBe("2026-09-02");
  });

  it("changes the series when a payment is recorded", () => {
    const open = row({ id: "a", amountTotal: 800, dueDate: "2026-10-10", status: "sent" });
    const before = buildReceivableSparkSeries([open], [], [], TODAY);
    const after = buildReceivableSparkSeries(
      [{ ...open, amountPaid: 800, outstanding: 0, status: "paid", overdue: false }],
      [{ receivableId: "a", amount: 800, paidOn: TODAY, approvalStatus: "approved" }],
      [{ receivableId: "a", toStatus: "paid", changedAt: `${TODAY}T12:00:00.000Z` }],
      TODAY,
    );
    expect(before.outstanding.at(-1)?.value).toBe(800);
    expect(before.overdue.at(-1)?.value).toBe(800);
    expect(before.openItems.at(-1)?.value).toBe(1);
    expect(after.outstanding.at(-1)?.value).toBe(0);
    expect(after.overdue.at(-1)?.value).toBe(0);
    expect(after.openItems.at(-1)?.value).toBe(0);
    expect(after.collected.at(-1)?.value).toBe(800);
    expect(before.collected.at(-1)?.value).toBe(0);
  });
});
