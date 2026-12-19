import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ session: vi.fn(), resolve: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: m.session }));
vi.mock("@/lib/fbr-hs-lookup", () => ({ resolveHsCodeForItemName: m.resolve }));

import { lookupHsCodesForItemNames } from "@/actions/fbr-hs-lookup";

beforeEach(() => {
  vi.resetAllMocks();
  m.session.mockResolvedValue({ id: "user" });
});

it("resolves a batch in order while isolating a failed lookup", async () => {
  m.resolve.mockImplementation(async (name: string) => {
    if (name === "failed") throw new Error("lookup failed");
    return name === "bolt" ? "7318.1500" : null;
  });
  expect(await lookupHsCodesForItemNames(["bolt", "failed", "unknown"])).toEqual([{ hsCode: "7318.1500" }, null, null]);
  expect(m.session).toHaveBeenCalledOnce();
});

it("requires a session and caps the batch size", async () => {
  m.session.mockResolvedValueOnce(null);
  await expect(lookupHsCodesForItemNames(["bolt"])).rejects.toThrow("Unauthorized");
  await expect(lookupHsCodesForItemNames(Array.from({ length: 101 }, () => "bolt"))).rejects.toThrow("Too many HS lookups");
  expect(m.resolve).not.toHaveBeenCalled();
});
