import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFakeSupabase,
  eqFilters,
  queriesFor,
  type FakeSupabase,
} from "@/lib/email-center/store/test-support";

const state = vi.hoisted(() => ({
  fake: undefined as unknown as FakeSupabase,
  events: [] as string[],
}));

vi.mock("@/lib/db", () => {
  const makeDelegate = (model: string) => ({
    findFirst: async () => ({ id: "company-1" }),
    findMany: async () => [],
    deleteMany: async () => {
      state.events.push(`db.${model}`);
      return { count: 0 };
    },
    count: async () => 0,
    create: async () => ({ id: "copy-1" }),
    update: async () => ({}),
    createMany: async () => ({ count: 0 }),
  });
  return {
    db: new Proxy({} as Record<string, unknown>, {
      get: (_target, model) => makeDelegate(String(model)),
    }),
  };
});

vi.mock("@/lib/tenant-scope", () => ({
  PLATFORM_TENANT: "platform",
  runUnscoped: <T,>(fn: () => Promise<T>) => fn(),
}));

vi.mock("@/lib/superadmin/platform-company-ops-persist", () => ({
  removeCompanyOpsEntry: vi.fn(async () => undefined),
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabase: () => state.fake.client,
  getSupabaseServiceRole: () => state.fake.client,
}));

import { COMPANY_EMAIL_TABLES, purgeCompanyTenant } from "./delete-company-tenant";

const TARGET = "tenant-acme";

beforeEach(() => {
  state.fake = createFakeSupabase();
  state.events = [];
});

describe("purgeCompanyTenant email tables", () => {
  it("lists the email ledger, control center and log tables", () => {
    expect([...COMPANY_EMAIL_TABLES].sort()).toEqual(
      [
        "CollectionDispatchLog",
        "CompanyEmailImapMailbox",
        "CompanyEmailProvider",
        "CompanyEmailSettings",
        "DocumentEmailLog",
        "EmailBillingAutomation",
        "EmailBillingMessage",
        "EmailBillingTemplate",
        "EmailConnectionState",
        "EmailDailyBucket",
        "EmailInboundRoute",
        "EmailMailboxSyncState",
        "EmailMessage",
        "EmailOauthConnection",
        "EmailOauthPendingState",
        "EmailProviderObservation",
        "EmailQuotaEvent",
        "EmailQuotaPolicy",
        "EmailQuotaReservation",
        "EmailSendWebhookEvent",
        "EmailSuppression",
      ].sort(),
    );
  });

  it("deletes every email table for the company tenant only", async () => {
    await purgeCompanyTenant(TARGET);

    for (const table of COMPANY_EMAIL_TABLES) {
      const queries = queriesFor(state.fake, table);
      expect(queries, table).toHaveLength(1);
      const [query] = queries;
      expect(query.ops.map((op) => op.method), table).toEqual(["delete", "eq"]);
      expect(eqFilters(query), table).toEqual([["tenantId", TARGET]]);
    }
  });

  it("deletes email rows before the company row is removed", async () => {
    const realFrom = state.fake.client.from;
    state.fake.client.from = ((table: string) => {
      state.events.push(`supabase.${table}`);
      return realFrom(table);
    }) as unknown as FakeSupabase["client"]["from"];

    await purgeCompanyTenant(TARGET);

    const emailPositions = COMPANY_EMAIL_TABLES.map((table) => state.events.indexOf(`supabase.${table}`));
    expect(emailPositions.every((index) => index >= 0)).toBe(true);
    const companyPosition = state.events.indexOf("db.company");
    expect(companyPosition).toBeGreaterThan(Math.max(...emailPositions));
  });

  it("stops and reports the error when an email delete fails", async () => {
    state.fake.enqueue({ data: null, error: { message: "permission denied", code: "42501" } });
    await expect(purgeCompanyTenant(TARGET)).rejects.toMatchObject({ message: "permission denied" });
  });

  it("purges storage, activity, and limit override rows for the company tenant", async () => {
    await purgeCompanyTenant(TARGET);

    for (const table of ["CompanyStorageUsage", "UserDailyActivity", "CompanyLimitOverride"] as const) {
      const queries = queriesFor(state.fake, table);
      expect(queries, table).toHaveLength(1);
      const [query] = queries;
      expect(query.ops.map((op) => op.method), table).toEqual(["delete", "eq"]);
      expect(eqFilters(query), table).toEqual([["tenantId", TARGET]]);
    }
  });

  it("refuses to purge the platform account", async () => {
    await expect(purgeCompanyTenant("platform")).rejects.toThrow("This account cannot be deleted.");
    expect(queriesFor(state.fake, "EmailMessage")).toHaveLength(0);
  });
});
