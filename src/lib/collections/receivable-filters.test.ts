import { describe, expect, it } from "vitest";
import type { Receivable } from "@/types/database";
import {
  isPrivateLimitedName,
  matchesReceivableFilter,
  parseReceivableListUrl,
} from "./receivable-filters";

function row(partyName: string): Receivable {
  return {
    id: partyName,
    tenantId: "mabcmas-35f15d84",
    referenceNo: "RCV-2026-000001",
    partyName,
    status: "pending",
    amountTotal: 1000,
    amountPaid: 0,
    dueDate: "2026-12-26",
    deletedAt: null,
    partyType: "company",
    partyId: null,
    description: "",
    projectRef: "",
    contactName: "",
    tags: "",
  } as unknown as Receivable;
}

describe("isPrivateLimitedName", () => {
  it("matches Private Limited and PVT spellings", () => {
    expect(isPrivateLimitedName("M/S. TAG GLOBAL (PRIVATE) LIMITED")).toBe(true);
    expect(isPrivateLimitedName("M/S. ACCOUNTS DIRECT (SMC-PRIVATE) LIMITED")).toBe(true);
    expect(isPrivateLimitedName("M/S. ADVANTURALABS PVT LTD")).toBe(true);
    expect(isPrivateLimitedName("M/S. X PRIVATE LIMITED")).toBe(true);
  });

  it("does not match individuals or other company types", () => {
    expect(isPrivateLimitedName("Muhammad Aslam Bhatti")).toBe(false);
    expect(isPrivateLimitedName("M/S. OMEGA FOOTWEAR LLP")).toBe(false);
    expect(isPrivateLimitedName("M/S. SHOAIB KARWAN E RASHEED")).toBe(false);
  });
});

describe("companyKind filter", () => {
  it("keeps only private limited / PVT clients when set", () => {
    const filter = { companyKind: "private_limited" as const };
    expect(matchesReceivableFilter(row("M/S. TAG GLOBAL (PRIVATE) LIMITED"), filter)).toBe(true);
    expect(matchesReceivableFilter(row("M/S. ADVANTURALABS PVT LTD"), filter)).toBe(true);
    expect(matchesReceivableFilter(row("M/S. OMEGA FOOTWEAR LLP"), filter)).toBe(false);
    expect(matchesReceivableFilter(row("Ulfat Usman"), filter)).toBe(false);
  });

  it("leaves every row when not set", () => {
    expect(matchesReceivableFilter(row("M/S. OMEGA FOOTWEAR LLP"), {})).toBe(true);
  });

  it("reads the company=private URL parameter", () => {
    expect(parseReceivableListUrl(new URLSearchParams("company=private")).filter.companyKind).toBe("private_limited");
    expect(parseReceivableListUrl(new URLSearchParams("company=other")).filter.companyKind).toBeUndefined();
    expect(parseReceivableListUrl(new URLSearchParams("")).filter.companyKind).toBeUndefined();
  });
});
