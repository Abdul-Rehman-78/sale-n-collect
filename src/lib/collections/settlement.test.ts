import { describe, expect, it } from "vitest";
import { isSettlementKind, resolveSettlement, settlementAdjustmentsEnabled } from "@/lib/collections/settlement";

describe("receivable settlement rules", () => {
  it("accepts a plain cash payment up to the balance", () => {
    expect(resolveSettlement(1000, { kind: "payment", cash: 400, adjustment: 0 })).toEqual({ ok: true, cash: 400, adjustment: 0, total: 400 });
    expect(resolveSettlement(1000, { kind: "payment", cash: 1000, adjustment: 0 }).ok).toBe(true);
  });

  it("rejects a payment with no cash or with a discount attached", () => {
    expect(resolveSettlement(1000, { kind: "payment", cash: 0, adjustment: 0 }).ok).toBe(false);
    expect(resolveSettlement(1000, { kind: "payment", cash: 400, adjustment: 50 }).ok).toBe(false);
  });

  it("settles a balance with cash plus discount, exactly to the outstanding amount", () => {
    expect(resolveSettlement(1000, { kind: "discount", cash: 900, adjustment: 100 })).toEqual({ ok: true, cash: 900, adjustment: 100, total: 1000 });
  });

  it("allows a discount with no cash received", () => {
    expect(resolveSettlement(1000, { kind: "discount", cash: 0, adjustment: 250 }).ok).toBe(true);
  });

  it("requires a discount amount for a discount", () => {
    expect(resolveSettlement(1000, { kind: "discount", cash: 500, adjustment: 0 }).ok).toBe(false);
  });

  it("waives the balance with zero payment", () => {
    expect(resolveSettlement(1000, { kind: "waiver", cash: 0, adjustment: 1000 })).toEqual({ ok: true, cash: 0, adjustment: 1000, total: 1000 });
  });

  it("rejects a waiver that also takes cash, or waives nothing", () => {
    expect(resolveSettlement(1000, { kind: "waiver", cash: 100, adjustment: 900 }).ok).toBe(false);
    expect(resolveSettlement(1000, { kind: "waiver", cash: 0, adjustment: 0 }).ok).toBe(false);
  });

  it("never lets cash plus adjustment exceed the outstanding balance", () => {
    expect(resolveSettlement(1000, { kind: "discount", cash: 800, adjustment: 300 }).ok).toBe(false);
    expect(resolveSettlement(1000, { kind: "waiver", cash: 0, adjustment: 1000.5 }).ok).toBe(false);
    expect(resolveSettlement(1000, { kind: "waiver", cash: 0, adjustment: 1000.004 }).ok).toBe(true);
  });

  it("rejects settling a receivable that has nothing outstanding", () => {
    expect(resolveSettlement(0, { kind: "waiver", cash: 0, adjustment: 10 }).ok).toBe(false);
  });

  it("rejects non-numeric and negative amounts", () => {
    expect(resolveSettlement(1000, { kind: "discount", cash: Number.NaN, adjustment: 10 }).ok).toBe(false);
    expect(resolveSettlement(1000, { kind: "discount", cash: -5, adjustment: 10 }).ok).toBe(false);
  });

  it("recognises only the three settlement kinds", () => {
    expect(isSettlementKind("discount")).toBe(true);
    expect(isSettlementKind("refund")).toBe(false);
    expect(isSettlementKind(undefined)).toBe(false);
  });

  it("enables settlements for every company", () => {
    expect(settlementAdjustmentsEnabled()).toBe(true);
  });
});
