import { describe, expect, it } from "vitest";
import type { OrganizationListRow } from "@/components/superadmin/email-center/view-types";
import {
  filterOrganizations,
  matchesOrgHealth,
  orgMonogram,
  parseOrgHealthFilter,
} from "./organization-list-logic";

function row(partial: Partial<OrganizationListRow> & Pick<OrganizationListRow, "tenantId">): OrganizationListRow {
  return {
    companyName: partial.tenantId,
    activeSendKey: null,
    activeSendHealth: null,
    hasConnections: false,
    inboundCount: 0,
    legacyInboundCount: 0,
    ...partial,
  };
}

const ready = row({ tenantId: "acme", companyName: "Acme Textiles", activeSendKey: "resend_send", activeSendHealth: "ready", inboundCount: 2 });
const waiting = row({ tenantId: "beta", companyName: "Beta Foods", hasConnections: true, activeSendHealth: "verifying" });
const idle = row({ tenantId: "gamma", companyName: "Gamma Labs" });
const legacy = row({ tenantId: "delta", companyName: "Delta Traders", activeSendKey: "smtp_send", activeSendHealth: "ready", legacyInboundCount: 1 });
const broken = row({ tenantId: "eps", companyName: "Epsilon Co", activeSendKey: "smtp_send", activeSendHealth: "blocked", hasConnections: true });
const rows = [ready, waiting, idle, legacy, broken];

describe("parseOrgHealthFilter", () => {
  it("accepts the five filter values and defaults to all", () => {
    expect(parseOrgHealthFilter("Attention")).toBe("attention");
    expect(parseOrgHealthFilter("legacy")).toBe("legacy");
    expect(parseOrgHealthFilter("bogus")).toBe("all");
    expect(parseOrgHealthFilter(null)).toBe("all");
  });
});

describe("matchesOrgHealth", () => {
  it("ready matches only a ready active send route", () => {
    expect(rows.filter((r) => matchesOrgHealth(r, "ready")).map((r) => r.tenantId)).toEqual(["acme", "delta"]);
  });

  it("pending matches a waiting route, or connections with no active send route", () => {
    expect(rows.filter((r) => matchesOrgHealth(r, "pending")).map((r) => r.tenantId)).toEqual(["beta"]);
    expect(matchesOrgHealth(row({ tenantId: "x", hasConnections: true }), "pending")).toBe(true);
    expect(matchesOrgHealth(idle, "pending")).toBe(false);
  });

  it("attention matches a route that is not ready, or any legacy inbound address", () => {
    expect(rows.filter((r) => matchesOrgHealth(r, "attention")).map((r) => r.tenantId)).toEqual(["beta", "delta", "eps"]);
  });

  it("legacy matches only organizations with a legacy inbound address", () => {
    expect(rows.filter((r) => matchesOrgHealth(r, "legacy")).map((r) => r.tenantId)).toEqual(["delta"]);
  });
});

describe("filterOrganizations", () => {
  it("matches the name or the slug, case-insensitively", () => {
    expect(filterOrganizations(rows, { query: "  TEXTILES ", health: "all" }).map((r) => r.tenantId)).toEqual(["acme"]);
    expect(filterOrganizations(rows, { query: "gam", health: "all" }).map((r) => r.tenantId)).toEqual(["gamma"]);
  });

  it("combines the query with the health filter", () => {
    expect(filterOrganizations(rows, { query: "co", health: "attention" }).map((r) => r.tenantId)).toEqual(["eps"]);
  });

  it("returns every row for an empty query and the all filter", () => {
    expect(filterOrganizations(rows, { query: "", health: "all" })).toHaveLength(rows.length);
  });
});

describe("orgMonogram", () => {
  it("uses the initials of the first two words", () => {
    expect(orgMonogram("Acme Textiles Ltd", "acme")).toBe("AT");
    expect(orgMonogram("  jadeedx  ", "x")).toBe("JA");
  });

  it("falls back to the slug when the name is blank", () => {
    expect(orgMonogram("", "zeta-co")).toBe("ZE");
    expect(orgMonogram("", "")).toBe("?");
  });
});
