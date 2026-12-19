import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptLlmSecret } from "@/lib/security/llm-secrets-crypto";
import {
  revealCompanyWhatsAppTokenForActor,
  saveCompanyWhatsAppForActor,
  type CompanyWhatsAppActor,
} from "./company-connection";

const state = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  upserts: [] as Record<string, unknown>[],
  duplicates: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => {
        const chain = { eq: () => chain, neq: () => chain, limit: async () => ({ data: state.duplicates, error: null }), maybeSingle: async () => ({ data: state.row, error: null }) };
        return chain;
      },
      upsert: async (payload: Record<string, unknown>) => {
        state.upserts.push(payload);
        state.row = payload;
        return { error: null };
      },
    }),
  }),
}));

const admin: CompanyWhatsAppActor = { id: "admin-1", role: "admin", tenantId: "tenant-a" };
const staff: CompanyWhatsAppActor = { id: "staff-1", role: "staff", tenantId: "tenant-a" };
const superadmin: CompanyWhatsAppActor = { id: "sa-1", role: "superadmin", tenantId: "platform" };

function graphOk() {
  return vi.fn(async () =>
    new Response(JSON.stringify({ display_phone_number: "+92 300 1111111" }), { status: 200 }),
  );
}

describe("company WhatsApp actor writes", () => {
  beforeEach(() => {
    state.row = null;
    state.upserts = [];
    state.duplicates = [];
    vi.stubEnv("LLM_SECRETS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("refuses staff and a company admin when the superadmin manages the account", async () => {
    state.row = { tenantId: "tenant-a", managementMode: "superadmin_managed", accountSource: "platform" };
    const staffResult = await saveCompanyWhatsAppForActor(staff, { tenantId: "tenant-a", accountSource: "platform" });
    expect(staffResult.ok).toBe(false);
    state.row = { tenantId: "tenant-a", managementMode: "superadmin_managed", accountSource: "platform" };
    const adminResult = await saveCompanyWhatsAppForActor(admin, { tenantId: "tenant-a", accountSource: "platform" });
    expect(adminResult.ok).toBe(false);
    expect(state.upserts).toHaveLength(0);
  });

  it("lets a superadmin save while the superadmin manages the account", async () => {
    state.row = { tenantId: "tenant-a", managementMode: "superadmin_managed", accountSource: "own", health: "ready" };
    const result = await saveCompanyWhatsAppForActor(superadmin, {
      tenantId: "tenant-a",
      accountSource: "platform",
      managementMode: "admin_managed",
    });
    expect(result.ok).toBe(true);
    expect(state.upserts.at(-1)).toMatchObject({
      accountSource: "platform",
      managementMode: "admin_managed",
    });
  });

  it("rejects a number already owned by another company", async () => {
    state.duplicates = [{ tenantId: "other-company" }];
    const result = await saveCompanyWhatsAppForActor(admin, { tenantId: "tenant-a", accountSource: "own", phoneNumberId: "999999", wabaId: "888888", accessToken: "token" });
    expect(result).toEqual({ ok: false, message: "This WhatsApp number is already connected to another company." });
    expect(state.upserts).toHaveLength(0);
  });

  it("keeps the stored token when the access token field is left blank", async () => {
    const cipher = encryptLlmSecret("company-token");
    state.row = {
      tenantId: "tenant-a",
      managementMode: "admin_managed",
      accountSource: "platform",
      accessTokenEncrypted: cipher,
      credentialFingerprint: "old",
      wabaId: "888888",
      phoneNumberId: "999999",
      displayPhoneNumber: "03001111111",
    };
    const result = await saveCompanyWhatsAppForActor(
      admin,
      {
        tenantId: "tenant-a",
        accountSource: "own",
        wabaId: "888888",
        phoneNumberId: "999999",
        displayPhoneNumber: "03001111111",
        accessToken: "",
      },
      graphOk(),
    );
    expect(result.ok).toBe(true);
    expect(state.upserts.at(-1)?.accessTokenEncrypted).toBe(cipher);
    const revealed = await revealCompanyWhatsAppTokenForActor(admin, "tenant-a", "secret", async () => true);
    expect(revealed).toEqual({ ok: true, accessToken: "company-token" });
    const denied = await revealCompanyWhatsAppTokenForActor(admin, "tenant-a", "nope", async () => false);
    expect(denied).toMatchObject({ ok: false });
  });

  it("rejects an invalid display phone number before saving", async () => {
    const fetchImpl = vi.fn();
    const result = await saveCompanyWhatsAppForActor(
      admin,
      {
        tenantId: "tenant-a",
        accountSource: "own",
        wabaId: "888888",
        phoneNumberId: "999999",
        displayPhoneNumber: "0211111111",
        accessToken: "company-token",
      },
      fetchImpl,
    );
    expect(result).toMatchObject({ ok: false });
    expect(state.upserts).toHaveLength(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not reveal a token to staff", async () => {
    state.row = {
      tenantId: "tenant-a",
      managementMode: "admin_managed",
      accountSource: "own",
      accessTokenEncrypted: encryptLlmSecret("company-token"),
    };
    const revealed = await revealCompanyWhatsAppTokenForActor(staff, "tenant-a", "secret", async () => true);
    expect(revealed.ok).toBe(false);
  });
});
