/**
 * Superadmin company delivery block: it shows only for a waiting send route, and every
 * delivery call names the company tenant. The server actions and the router are mocked.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ConnectionView } from "@/components/superadmin/email-center/view-types";

type MockCall = (input: unknown) => Promise<{ ok: boolean; message: string }>;

const mocks = vi.hoisted(() => ({
  confirm: vi.fn<MockCall>(async () => ({ ok: true, message: "" })),
  resend: vi.fn<MockCall>(async () => ({ ok: true, message: "" })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined, back: () => undefined }),
  usePathname: () => "/superadmin/companies",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/actions/email-center/connections", () => ({
  deliveryConfirmAction: (input: unknown) => mocks.confirm(input),
  resendDeliveryCodeAction: (input: unknown) => mocks.resend(input),
}));
vi.mock("@/actions/email-center/superadmin", () => ({
  activateCompanyConnectionAction: async () => ({ ok: true }),
  disconnectCompanyConnectionAction: async () => ({ ok: true }),
  pauseCompanyConnectionAction: async () => ({ ok: true }),
  saveCompanyConnectionDraftAction: async () => ({ ok: true }),
  sendCompanyTestEmailAction: async () => ({ ok: true }),
  verifyCompanyConnectionAction: async () => ({ ok: true }),
}));

const { companyDeliveryCalls, companyDeliveryVisible } = await import("./company-delivery-block");
const { OrgSendingCard } = await import("./organization-routes");
type OrgRouteActions = import("./organization-routes").OrgRouteActions;

const STAMP = "2026-11-01T10:00:00.000Z";

function conn(overrides: Partial<ConnectionView> & { connectionKey: string }): ConnectionView {
  return {
    capabilities: ["send"],
    active: false,
    health: "ready",
    failureCode: "",
    failureMessage: "",
    diagnosticStages: [],
    outboundIdentityEmail: "",
    deliveryInboxEmail: "",
    lastVerifiedAt: null,
    updatedAt: STAMP,
    updatedByEmail: "ops@platform.test",
    ...overrides,
  };
}

const waitingStages: ConnectionView["diagnosticStages"] = [
  { id: "delivery_confirmation", status: "running", checkedAt: STAMP, message: "Code sent to the delivery inbox." },
];

/** Static-render stand-in for the route actions. The markup check does not click. */
const fakeActions = {
  pending: false,
  pendingAction: null,
  setPendingAction: () => undefined,
  replaceKey: null,
  setReplaceKey: () => undefined,
  verify: () => undefined,
  activate: async () => ({ ok: true }),
  confirmReplace: () => undefined,
  toggleActive: () => undefined,
  pause: () => undefined,
  disconnect: () => undefined,
  sendTest: () => undefined,
} as unknown as OrgRouteActions;

function renderSending(connections: ConnectionView[], managedSend: { fromEmail: string } | null = null): string {
  return renderToStaticMarkup(
    createElement(OrgSendingCard, {
      tenantId: "tenant-acme",
      managedByLabel: "Company admin",
      connections,
      providers: [],
      managedSend,
      actions: fakeActions,
    }),
  );
}

function count(html: string, needle: string): number {
  return html.split(needle).length - 1;
}

describe("companyDeliveryVisible", () => {
  it("is true only for a send route whose delivery stage is running", () => {
    expect(companyDeliveryVisible(conn({ connectionKey: "smtp_send", health: "verifying", diagnosticStages: waitingStages }))).toBe(true);
    // Gmail OAuth is ready on connect and has no delivery code step.
    expect(companyDeliveryVisible(conn({ connectionKey: "gmail_send", health: "verifying", diagnosticStages: waitingStages }))).toBe(false);
    expect(companyDeliveryVisible(conn({ connectionKey: "resend_send", health: "ready", diagnosticStages: waitingStages }))).toBe(false);
    expect(
      companyDeliveryVisible(
        conn({
          connectionKey: "smtp_send",
          health: "verifying",
          diagnosticStages: [{ id: "delivery_confirmation", status: "pending", checkedAt: STAMP }],
        }),
      ),
    ).toBe(false);
    expect(
      companyDeliveryVisible(conn({ connectionKey: "resend_receiving", capabilities: ["webhook_receive"], health: "verifying", diagnosticStages: waitingStages })),
    ).toBe(false);
  });
});

describe("companyDeliveryCalls", () => {
  it("passes the company tenant id to the code confirm and the code send", async () => {
    const calls = companyDeliveryCalls("tenant-acme");
    await calls.confirm("resend_send", "123456");
    expect(mocks.confirm).toHaveBeenLastCalledWith({ tenantId: "tenant-acme", connectionKey: "resend_send", code: "123456" });
    await calls.resend("smtp_send", "ops@acme.pk");
    expect(mocks.resend).toHaveBeenLastCalledWith({ tenantId: "tenant-acme", connectionKey: "smtp_send", deliveryInboxEmail: "ops@acme.pk" });
  });
});

describe("superadmin company send rows", () => {
  const block = 'aria-label="Confirm delivery"';
  // The check-mode link reads "Change" (the sent-to line already names the inbox).
  const wrongInbox = ">Change<";

  it("shows the delivery block only on waiting send routes, with wrong inbox except for Outlook", () => {
    const html = renderSending([
      conn({ connectionKey: "resend_send", active: true, health: "verifying", diagnosticStages: waitingStages, deliveryInboxEmail: "ops@acme.pk" }),
      conn({ connectionKey: "smtp_send", health: "ready" }),
      conn({ connectionKey: "outlook_send", health: "verifying", diagnosticStages: waitingStages, deliveryInboxEmail: "ops@acme.pk" }),
    ]);
    // Resend and Outlook are waiting. SMTP is ready, so it has no block.
    expect(count(html, block)).toBe(2);
    // Wrong inbox is offered for Resend. Outlook keeps it hidden.
    expect(count(html, wrongInbox)).toBe(1);
    // Resend submits itself at six digits, so only the Outlook row shows Confirm code.
    expect(count(html, ">Confirm code<")).toBe(1);
  });

  it("renders no delivery block when no send route is waiting", () => {
    const html = renderSending([conn({ connectionKey: "resend_send", active: true, health: "ready" })]);
    expect(count(html, block)).toBe(0);
  });

  it("shows the active managed platform row instead of the empty state when the company sends through it", () => {
    const html = renderSending([], { fromEmail: "noreply@salesandcollect.com" });
    expect(html).toContain("Managed platform route");
    expect(html).toContain(">Active<");
    expect(html).not.toContain("No email routes are set up for this company.");
  });

  it("keeps the empty state when managed sending is not in use", () => {
    const html = renderSending([]);
    expect(html).toContain("No email routes are set up for this company.");
    expect(html).not.toContain("Managed platform route");
  });
});
