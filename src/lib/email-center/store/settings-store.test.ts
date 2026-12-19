import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSettingsStore } from "./settings-store";
import { createFakeSupabase, eqFilters, queriesFor, writeOptions, writePayload, type FakeSupabase } from "./test-support";

const state = vi.hoisted(() => ({ client: undefined as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => state.client,
}));

let fake: FakeSupabase;

beforeEach(() => {
  fake = createFakeSupabase();
  state.client = fake.client;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("settings store", () => {
  it("reads one company row scoped by tenantId and maps the array and timestamp columns", async () => {
    fake.enqueue({
      data: {
        tenantId: "tenant-a",
        managementMode: "superadmin_managed",
        allowGmailOAuth: false,
        allowReadyRouteSelection: true,
        senderName: "Acme",
        senderEmail: "billing@acme.test",
        replyTo: "",
        defaultCc: ["cc@acme.test"],
        defaultBcc: null,
        signature: "",
        bankDetails: "",
        syncLookbackMinutes: 60,
        syncKeywords: ["invoice"],
        activeSendKey: "resend_send",
        updatedBy: "u1",
        updatedAt: "2026-11-07T10:00:00+00:00",
      },
    });

    const settings = await createSettingsStore().getCompanySettings("tenant-a");
    const [query] = queriesFor(fake, "CompanyEmailSettings");

    expect(eqFilters(query)).toContainEqual(["tenantId", "tenant-a"]);
    expect(settings).toMatchObject({
      tenantId: "tenant-a",
      managementMode: "superadmin_managed",
      allowGmailOAuth: false,
      defaultCc: ["cc@acme.test"],
      defaultBcc: [],
      syncLookbackMinutes: 60,
      syncKeywords: ["invoice"],
      updatedAt: "2026-11-07T10:00:00.000Z",
    });
  });

  it("returns null when the tenant has no settings row", async () => {
    expect(await createSettingsStore().getCompanySettings("tenant-b")).toBeNull();
  });

  it("upserts on tenantId and writes the row for that tenant only", async () => {
    await createSettingsStore().upsertCompanySettings({
      tenantId: " tenant-a ",
      managementMode: "admin_managed",
      allowGmailOAuth: true,
      allowReadyRouteSelection: true,
      senderName: "Acme",
      senderEmail: "billing@acme.test",
      replyTo: "",
      defaultCc: [],
      defaultBcc: [],
      signature: "",
      bankDetails: "",
      syncLookbackMinutes: 10080,
      syncKeywords: [],
      activeSendKey: "",
      updatedBy: "u1",
      updatedAt: "2026-11-07T10:00:00.000Z",
    });

    const [query] = queriesFor(fake, "CompanyEmailSettings");
    expect(writeOptions(query)).toEqual({ onConflict: "tenantId" });
    expect(writePayload(query)).toMatchObject({ tenantId: "tenant-a", senderEmail: "billing@acme.test" });
  });

  it("refuses a blank tenant before touching the database", async () => {
    await expect(createSettingsStore().getCompanySettings("   ")).rejects.toThrow("tenantId is required");
    expect(fake.queries).toHaveLength(0);
  });
});
