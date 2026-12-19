import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PeriodStack } from "@/components/collections/bank-statements/period-stack";

const render = (row: { periodFrom: string | null; periodTo: string | null }) =>
  renderToStaticMarkup(createElement(PeriodStack, { row }));

describe("PeriodStack", () => {
  it("shows From and To on separate rows with both dates", () => {
    const html = render({ periodFrom: "2026-05-12", periodTo: "2026-06-01" });
    expect(html).toContain(">From<");
    expect(html).toContain(">To<");
    expect(html).toContain(">2026-05-12<");
    expect(html).toContain(">2026-06-01<");
  });

  it("colours From green and To red", () => {
    const html = render({ periodFrom: "2026-05-12", periodTo: "2026-06-01" });
    expect(html).toContain("text-emerald-700");
    expect(html).toContain("text-red-700");
  });

  it("uses a question mark for a missing date and keeps the row", () => {
    const html = render({ periodFrom: null, periodTo: "2026-06-01" });
    expect(html).toContain(">?<");
    expect(html).toContain(">2026-06-01<");
  });

  it("shows a dash when the statement has no period", () => {
    const html = render({ periodFrom: null, periodTo: null });
    expect(html).toContain("—");
    expect(html).not.toContain(">From<");
  });
});
