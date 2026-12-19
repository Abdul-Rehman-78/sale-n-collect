import { beforeEach, describe, expect, it, vi } from "vitest";

const dbState = vi.hoisted(() => ({
  rows: [] as { id: string; tenantId: string; key: string; value: string }[],
  writes: [] as { tenantId: string; key: string; value: string }[],
}));

vi.mock("@/lib/db", () => ({
  db: {
    appSetting: {
      findFirst: async ({ where }: { where: { tenantId: string; key: string } }) =>
        dbState.rows.find((r) => r.tenantId === where.tenantId && r.key === where.key) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { value: string } }) => {
        const row = dbState.rows.find((r) => r.id === where.id);
        if (row) row.value = data.value;
      },
      create: async ({ data }: { data: { tenantId: string; key: string; value: string } }) => {
        dbState.writes.push(data);
        dbState.rows.push({ id: `row-${dbState.rows.length + 1}`, ...data });
      },
    },
  },
}));

import {
  getCollectionFlyerGrant,
  parseCollectionFlyerGrant,
  setCollectionFlyerGrant,
  TENANT_COLLECTION_FLYER_GRANT_KEY,
} from "./collection-flyer-grants";

beforeEach(() => {
  dbState.rows = [];
  dbState.writes = [];
});

describe("parseCollectionFlyerGrant", () => {
  it("reads missing and malformed JSON as no flyer", () => {
    expect(parseCollectionFlyerGrant(null)).toBeNull();
    expect(parseCollectionFlyerGrant("")).toBeNull();
    expect(parseCollectionFlyerGrant("{not-json")).toBeNull();
    expect(parseCollectionFlyerGrant("[]")).toBeNull();
    expect(parseCollectionFlyerGrant("null")).toBeNull();
  });

  it("strips unknown ids", () => {
    expect(parseCollectionFlyerGrant(JSON.stringify("other-flyer"))).toBeNull();
    expect(parseCollectionFlyerGrant(JSON.stringify("mab-consultancy"))).toBe("mab-consultancy");
  });
});

describe("collection flyer grant persist", () => {
  it("stores one flyer and replaces it", async () => {
    const saved = await setCollectionFlyerGrant("tenant-a", "mab-consultancy");
    expect(saved).toBe("mab-consultancy");
    expect(await getCollectionFlyerGrant("tenant-a")).toBe("mab-consultancy");
    expect(dbState.writes[0]?.tenantId).toBe("tenant-a");
    expect(dbState.writes[0]?.key).toBe(TENANT_COLLECTION_FLYER_GRANT_KEY);

    const replaced = await setCollectionFlyerGrant("tenant-a", "other-flyer");
    expect(replaced).toBeNull();
    expect(await getCollectionFlyerGrant("tenant-a")).toBeNull();

    await setCollectionFlyerGrant("tenant-a", "mab-consultancy");
    expect(await setCollectionFlyerGrant("tenant-a", null)).toBeNull();
    expect(await getCollectionFlyerGrant("tenant-a")).toBeNull();
  });

  it("writes use the tenant id argument, not session context", async () => {
    await setCollectionFlyerGrant("tenant-a", "mab-consultancy");
    expect(dbState.writes.every((w) => w.tenantId === "tenant-a")).toBe(true);
    dbState.rows.push({
      id: "row-b",
      tenantId: "tenant-b",
      key: TENANT_COLLECTION_FLYER_GRANT_KEY,
      value: JSON.stringify(null),
    });
    expect(await getCollectionFlyerGrant("tenant-b")).toBeNull();
    expect(await getCollectionFlyerGrant("tenant-a")).toBe("mab-consultancy");
  });

  it("reads an empty company as no flyer", async () => {
    expect(await getCollectionFlyerGrant("tenant-a")).toBeNull();
  });

  it("rejects the platform tenant", async () => {
    await expect(getCollectionFlyerGrant("platform")).rejects.toThrow("Company is required.");
    await expect(setCollectionFlyerGrant("", "mab-consultancy")).rejects.toThrow("Company is required.");
  });
});
