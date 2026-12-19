import { describe, expect, it } from "vitest";
import { matchesReceivableFilter, resolveReceivableListView, sortReceivableRows } from "./receivable-filters";
import type { Receivable } from "@/types/database";

describe("Pending Cash List views", () => {
  it("opens unpaid balances by default, including disputed balances", () => {
    const { filter } = resolveReceivableListView(new URLSearchParams());
    expect(filter.openOnly).toBe(true);
    const matches = (status: string, amountPaid = 0) => matchesReceivableFilter({ status, amountTotal: 100, amountPaid, deletedAt: null } as Receivable, filter);
    expect(matches("pending")).toBe(true);
    expect(matches("disputed")).toBe(true);
    expect(matches("paid")).toBe(false);
    expect(matches("written_off")).toBe(false);
    expect(matches("sent", 100)).toBe(false);
  });

  it("keeps explicit All and closed-status links accessible", () => {
    for (const query of ["open=0", "status=paid", "open=1&status=written_off"]) {
      expect(resolveReceivableListView(new URLSearchParams(query)).filter.openOnly).toBeUndefined();
    }
  });

  it("preserves Overview filters rather than silently restricting their datasets", () => {
    const state = resolveReceivableListView(new URLSearchParams("status=sent&dueFrom=2026-10-01&dueTo=2026-10-31&receivableId=r1"));
    expect(state.filter).toMatchObject({ statuses: ["sent"], from: "2026-10-01", to: "2026-10-31" });
    expect(state.filter.openOnly).toBeUndefined();
    expect(state.receivableId).toBe("r1");
    expect(resolveReceivableListView(new URLSearchParams("open=1&ageing=31-60")).filter).toMatchObject({ openOnly: true, ageing: "31-60" });
  });

  it("restores view and ordering from URLs and rejects unknown sorting values", () => {
    expect(resolveReceivableListView(new URLSearchParams("open=0&sort=balance")).sort).toBe("balance");
    expect(resolveReceivableListView(new URLSearchParams("sort=newest")).sort).toBe("newest");
    expect(resolveReceivableListView(new URLSearchParams("sort=invalid")).sort).toBe("priority");
    expect(resolveReceivableListView(new URLSearchParams("receivableId=r1")).filter.openOnly).toBe(true);
  });
});

describe("collection ordering before pagination", () => {
  const rows = [
    { id: "undated", dueDate: null, overdue: false, outstanding: 5000, createdAt: "2026-10-28" },
    { id: "today", dueDate: "2026-10-28", overdue: false, outstanding: 200, createdAt: "2026-10-27" },
    { id: "late", dueDate: "2026-10-15", overdue: true, outstanding: 100, createdAt: "2026-10-10" },
    { id: "older", dueDate: "2026-10-01", overdue: true, outstanding: 300, createdAt: "2026-10-01" },
    { id: "tie", dueDate: "2026-10-01", overdue: true, outstanding: 300, createdAt: "2026-10-02" },
  ];
  it("prioritizes overdue, earliest due, newest ties, then undated", () => {
    expect(sortReceivableRows(rows, "priority").map((row) => row.id)).toEqual(["tie", "older", "late", "today", "undated"]);
    expect(rows[0].id).toBe("undated");
  });
  it("supports newest and highest balance ordering", () => {
    expect(sortReceivableRows(rows, "newest")[0].id).toBe("undated");
    expect(sortReceivableRows(rows, "balance").map((row) => row.id)).toEqual(["undated", "tie", "older", "today", "late"]);
  });
});
