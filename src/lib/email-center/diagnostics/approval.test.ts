import { beforeEach, describe, expect, it } from "vitest";
import { startReceivingObservation } from "./approval";
import { createFakeWorld, json, rowKey, stateRow, type FakeWorld } from "./test-fakes";

const TENANT = "acme-tenant";
const ACTOR = { userId: "u1", email: "admin@acme.com" };

let world: FakeWorld;

function state(key: string) {
  return world.states.get(rowKey(TENANT, key))!;
}

beforeEach(() => {
  world = createFakeWorld();
});

describe("startReceivingObservation", () => {
  it("starts the receiving run and mails the diagnostic to the approved address", async () => {
    world.companyProviders.set(rowKey(TENANT, "resend_receiving"), {
      usePlatformDefaults: false,
      enabled: true,
      credentials: { apiKeys: ["re_receive_key"], webhookSecret: "whsec_test" },
    });
    world.setFetch(() => json({ data: [] }));
    // Approval records the route before the observation starts, so the channel is already approved.
    world.approvedResendChannels.set(TENANT, "resend_org");
    world.states.set(
      rowKey(TENANT, "resend_receiving"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "needs_verification", capabilities: ["webhook_receive"] }),
    );

    const result = await startReceivingObservation(
      { tenantId: TENANT, routeAddress: "Receive@Acme.com", actor: ACTOR },
      world.deps,
    );

    expect(result).toMatchObject({ status: "waiting", waitingFor: "webhook_observation" });
    expect(world.sent).toEqual([
      expect.objectContaining({
        lane: "system",
        purpose: "receiving_diagnostic",
        to: "receive@acme.com",
        subject: "[Amekit Sales and Collect Email Diagnostic] tok-1",
        headers: { "x-jadeedx-email-diagnostic": "tok-1" },
      }),
    ]);
    // Mailing the diagnostic does not complete the step: only the signed webhook does.
    expect(state("resend_receiving")).toMatchObject({ health: "verifying" });
    expect(state("resend_receiving").diagnosticStages.find((stage) => stage.id === "webhook_observation")).toMatchObject({
      status: "running",
    });
  });

  it("starts nothing when the receiving connection has no saved credentials", async () => {
    world.states.set(
      rowKey(TENANT, "resend_receiving"),
      stateRow({ tenantId: TENANT, connectionKey: "resend_receiving", health: "not_configured" }),
    );

    const result = await startReceivingObservation(
      { tenantId: TENANT, routeAddress: "receive@acme.com", actor: ACTOR },
      world.deps,
    );

    expect(result).toMatchObject({ status: "refused", code: "VERIFY_NOT_CONFIGURED" });
    expect(world.sent).toHaveLength(0);
  });
});
