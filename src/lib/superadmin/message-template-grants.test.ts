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
  getMessageTemplateGrants,
  parseMessageTemplateGrants,
  setMessageTemplateGrants,
  TENANT_MESSAGE_TEMPLATE_GRANTS_KEY,
} from "./message-template-grants";

beforeEach(() => {
  dbState.rows = [];
  dbState.writes = [];
});

describe("parseMessageTemplateGrants", () => {
  it("reads malformed JSON as empty", () => {
    expect(parseMessageTemplateGrants("{not-json")).toEqual([]);
    expect(parseMessageTemplateGrants('{"a":1}')).toEqual([]);
  });

  it("strips unknown ids", () => {
    expect(parseMessageTemplateGrants(JSON.stringify(["document-followup", "other", "document-whatsapp"]))).toEqual([
      "document-followup",
      "document-whatsapp",
    ]);
  });
});

describe("message template grant persist", () => {
  it("both grants survive one save", async () => {
    const saved = await setMessageTemplateGrants("tenant-a", ["document-followup", "document-whatsapp", "bogus"]);
    expect(saved).toEqual(["document-followup", "document-whatsapp"]);
    expect(await getMessageTemplateGrants("tenant-a")).toEqual(["document-followup", "document-whatsapp"]);
    expect(dbState.writes[0]?.tenantId).toBe("tenant-a");
    expect(dbState.writes[0]?.key).toBe(TENANT_MESSAGE_TEMPLATE_GRANTS_KEY);
  });

  it("writes use the tenant id argument, not session context", async () => {
    await setMessageTemplateGrants("tenant-a", ["document-followup"]);
    expect(dbState.writes.every((w) => w.tenantId === "tenant-a")).toBe(true);
    dbState.rows.push({
      id: "row-b",
      tenantId: "tenant-b",
      key: TENANT_MESSAGE_TEMPLATE_GRANTS_KEY,
      value: JSON.stringify(["document-whatsapp"]),
    });
    expect(await getMessageTemplateGrants("tenant-b")).toEqual(["document-whatsapp"]);
    expect(await getMessageTemplateGrants("tenant-a")).toEqual(["document-followup"]);
  });
});
