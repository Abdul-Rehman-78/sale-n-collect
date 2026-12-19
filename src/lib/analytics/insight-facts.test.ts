import { describe, expect, it } from "vitest";
import { buildDeterministicInsightCards, type TenantInsightFacts } from "@/lib/analytics/insight-facts";

describe("buildDeterministicInsightCards", () => {
  it("combines failed and awaiting FBR into one bullet with all-open scope", () => {
    const facts: TenantInsightFacts = {
      period: "monthly",
      from: "2026-10-01",
      to: "2026-10-31",
      sales: {
        grossPosted: 1_000_000,
        invoiceCount: 50,
        fiscalizationRate: 40,
        postedBacklog: 122,
        failedOpen: 101,
        awaitingFiscalization: 21,
        outputTaxFiscalized: 50_000,
        topErrorCode: "0052",
      },
    };
    const card = buildDeterministicInsightCards(facts);
    expect(card.summary).not.toMatch(/purchase/i);
    expect(card.bullets.length).toBeLessThanOrEqual(5);
    const fbrBullet = card.bullets[0];
    expect(fbrBullet.text).toMatch(/101 invoices failed FBR/i);
    expect(fbrBullet.text).toMatch(/21 invoices posted awaiting/i);
    expect(fbrBullet.text).toMatch(/all open/i);
    expect(fbrBullet.actionHref).toBe("/docs/sale_invoice?fbr=failed");
    const texts = card.bullets.map((b) => b.text).join(" ");
    expect(texts).not.toMatch(/still need FBR fiscalization/i);
    expect(texts).toMatch(/0052/);
    expect(texts).toMatch(/sale type/i);
  });

  it("mentions purchases in summary only when purchase bullets are shown", () => {
    const facts: TenantInsightFacts = {
      period: "monthly",
      from: "2026-10-01",
      to: "2026-10-31",
      sales: {
        grossPosted: 0,
        invoiceCount: 0,
        fiscalizationRate: 100,
        postedBacklog: 0,
        failedOpen: 0,
        awaitingFiscalization: 0,
        outputTaxFiscalized: 0,
        topErrorCode: null,
      },
      purchases: {
        netPiSpend: 500_000,
        poCommitted: 200_000,
        openPoCount: 3,
        grnWithoutPi: 0,
        directPiPct: 80,
        importFunnel: { uploaded: 0, extracted: 0, draftLinked: 0, posted: 0 },
      },
    };
    const card = buildDeterministicInsightCards(facts);
    expect(card.summary).toMatch(/purchase/i);
    expect(card.bullets.some((b) => b.text.includes("posted PO"))).toBe(true);
  });
});
