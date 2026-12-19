import { describe, expect, it, vi, beforeEach } from "vitest";

const findManyUsers = vi.fn();
const findManyCompanies = vi.fn();

vi.mock("@/lib/db", () => ({
  db: {
    appUser: { findMany: (...args: unknown[]) => findManyUsers(...args) },
    company: { findMany: (...args: unknown[]) => findManyCompanies(...args) },
  },
}));

import { findSignupAvailabilityIssues } from "@/lib/signup-availability";

describe("findSignupAvailabilityIssues excludeTenantId", () => {
  beforeEach(() => {
    findManyUsers.mockReset();
    findManyCompanies.mockReset();
    findManyUsers.mockResolvedValue([]);
  });

  it("allows the same tenant NTN and STRN", async () => {
    findManyCompanies.mockResolvedValue([
      { tenantId: "tenant-a", ntn: "1234567-8", strn: "1234567890123" },
    ]);

    const issues = await findSignupAvailabilityIssues({
      email: "new@example.com",
      ntn: "1234567-8",
      strn: "1234567890123",
      excludeTenantId: "tenant-a",
    });

    expect(issues).toEqual([]);
  });

  it("rejects NTN registered to another tenant", async () => {
    findManyCompanies.mockResolvedValue([
      { tenantId: "tenant-a", ntn: "1234567-8", strn: "" },
      { tenantId: "tenant-b", ntn: "7654321-0", strn: "" },
    ]);

    const issues = await findSignupAvailabilityIssues({
      email: "new@example.com",
      ntn: "7654321-0",
      excludeTenantId: "tenant-a",
    });

    expect(issues.some((i) => i.field === "ntn")).toBe(true);
  });
});
