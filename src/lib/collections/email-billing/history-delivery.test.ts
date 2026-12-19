import { describe, expect, it, vi } from "vitest";
import type { EmailDb } from "@/lib/email-center/store/shared";
import { loadEmailBillingDeliveryRoutes } from "./history-delivery";

const providers = vi.hoisted(() => ({ credentials: vi.fn() }));
vi.mock("@/lib/email-center/store/provider-store", () => ({
  createProviderStore: () => ({ getCompanyProviderCredentials: providers.credentials }),
}));

function fixture(rows: { id: string; connectionKey: string; usedPlatformFallback: boolean }[], error: { message: string } | null = null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: rows, error }),
  };
  const from = vi.fn(() => query);
  return { db: { from } as unknown as EmailDb, from, query };
}

describe("billing history delivery routes", () => {
  it("loads only linked messages belonging to the billing tenant, preserving historical route and fallback", async () => {
    const { db, from, query } = fixture([
      { id: "m1", connectionKey: "resend_send", usedPlatformFallback: false },
      { id: "m2", connectionKey: "resend_send", usedPlatformFallback: true },
    ]);
    const routes = await loadEmailBillingDeliveryRoutes("tenant-a", ["m1", "", "m2", "m1"], db);
    expect(from).toHaveBeenCalledWith("EmailMessage");
    expect(query.eq).toHaveBeenCalledWith("tenantId", "tenant-a");
    expect(query.in).toHaveBeenCalledWith("id", ["m1", "m2"]);
    expect(routes.get("m1")).toEqual({ connectionKey: "resend_send", usedPlatformFallback: false, host: null });
    expect(routes.get("m2")?.usedPlatformFallback).toBe(true);
    expect(routes.has("missing")).toBe(false);
  });

  it("does not read the ledger when legacy sends have no link", async () => {
    const { db, from } = fixture([]);
    expect(await loadEmailBillingDeliveryRoutes("tenant-a", [""], db)).toEqual(new Map());
    expect(from).not.toHaveBeenCalled();
  });

  it("passes only the SMTP host to the UI, keeping credentials server-side", async () => {
    const { db } = fixture([{ id: "m1", connectionKey: "smtp_send", usedPlatformFallback: false }]);
    providers.credentials.mockResolvedValueOnce({ credentials: { host: "smtp.hostinger.com", password: "private", username: "private" } });
    const routes = await loadEmailBillingDeliveryRoutes("tenant-a", ["m1"], db);
    expect(providers.credentials).toHaveBeenCalledWith("tenant-a", "smtp");
    expect(routes.get("m1")).toEqual({ connectionKey: "smtp_send", usedPlatformFallback: false, host: "smtp.hostinger.com" });
    expect(JSON.stringify([...routes])).not.toContain("private");
  });

  it("rejects an empty tenant before reading privileged data", async () => {
    const { db, from } = fixture([]);
    await expect(loadEmailBillingDeliveryRoutes(" ", ["m1"], db)).rejects.toThrow("tenantId");
    expect(from).not.toHaveBeenCalled();
  });

  it("reports ledger read failures so the caller can retain the history fallback", async () => {
    const { db } = fixture([], { message: "Unavailable" });
    await expect(loadEmailBillingDeliveryRoutes("tenant-a", ["m1"], db)).rejects.toThrow("Unavailable");
  });
});
