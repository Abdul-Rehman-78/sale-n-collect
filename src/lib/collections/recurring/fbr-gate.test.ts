import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  recurringBillingRun: { findMany: vi.fn() },
  document: { findMany: vi.fn(), findFirst: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ db: m }));

import { awaitingFbrByReceivable, documentAwaitingFbr } from "./fbr-gate";

const run = (over: Record<string, unknown>) => ({ receivableId: "r1", documentId: "d1", fbrOutcome: "pending_submission", fbrMessage: "Buyer address is required for FBR.", ...over });

beforeEach(() => vi.resetAllMocks());

describe("recurring FBR gate", () => {
  it("holds a recurring invoice FBR has not accepted, with the reason", async () => {
    m.recurringBillingRun.findMany.mockResolvedValue([run({})]);
    m.document.findMany.mockResolvedValue([{ id: "d1", fbrStatus: "draft", cancelled: false }]);
    const held = await awaitingFbrByReceivable(["r1"]);
    expect(held.get("r1")).toEqual({ state: "pending", reason: "Buyer address is required for FBR." });
  });

  it("marks a document FBR rejected as failed", async () => {
    m.recurringBillingRun.findMany.mockResolvedValue([run({})]);
    m.document.findMany.mockResolvedValue([{ id: "d1", fbrStatus: "failed", cancelled: false }]);
    expect((await awaitingFbrByReceivable(["r1"])).get("r1")?.state).toBe("failed");
  });

  it("lets a fiscalized, cancelled or not-applicable invoice through", async () => {
    m.recurringBillingRun.findMany.mockResolvedValue([run({}), run({ receivableId: "r2", documentId: "d2" }), run({ receivableId: "r3", documentId: "d3", fbrOutcome: "not_applicable" })]);
    m.document.findMany.mockResolvedValue([{ id: "d1", fbrStatus: "fiscalized", cancelled: false }, { id: "d2", fbrStatus: "draft", cancelled: true }]);
    expect((await awaitingFbrByReceivable(["r1", "r2", "r3"])).size).toBe(0);
  });

  it("never blocks billing when the lookup fails", async () => {
    m.recurringBillingRun.findMany.mockRejectedValue(new Error("42P01 relation does not exist"));
    expect((await awaitingFbrByReceivable(["r1"])).size).toBe(0);
  });

  it("checks a single document before the invoice itself is sent", async () => {
    m.recurringBillingRun.findMany.mockResolvedValue([run({})]);
    m.document.findFirst.mockResolvedValue({ id: "d1", fbrStatus: "draft", cancelled: false });
    expect((await documentAwaitingFbr("d1"))?.state).toBe("pending");
    m.document.findFirst.mockResolvedValue({ id: "d1", fbrStatus: "fiscalized", cancelled: false });
    expect(await documentAwaitingFbr("d1")).toBeNull();
  });
});
