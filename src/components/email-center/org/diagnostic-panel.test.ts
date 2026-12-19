import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createTranslator } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/message-keys";

import type { OrgDiagnosticStage } from "./view-model";
import {
  DiagnosticPanel,
  RouteDiagnostics,
  diagnosticAnnouncement,
  diagnosticFailureLine,
  diagnosticsVisible,
  formatDiagnosticTime,
} from "./diagnostic-panel";
import type { Tr } from "./org-primitives";
import { RouteRow } from "./route-row";

const enT = createTranslator("en");
const t: Tr = (key, params) => enT(key as MessageKey, params);

const CHECKED = "2026-11-08T10:15:00.000Z";

function stage(id: string, status: OrgDiagnosticStage["status"], message?: string): OrgDiagnosticStage {
  return { id, status, checkedAt: CHECKED, ...(message ? { message } : {}) };
}

describe("diagnosticsVisible", () => {
  it("is false for a route with no stages and no failure code", () => {
    expect(diagnosticsVisible([], "")).toBe(false);
    expect(diagnosticsVisible([], "   ")).toBe(false);
  });

  it("is true when there are stages or a failure code", () => {
    expect(diagnosticsVisible([stage("credentials", "passed")], "")).toBe(true);
    expect(diagnosticsVisible([], "AUTH_EXPIRED")).toBe(true);
  });
});

describe("diagnosticAnnouncement", () => {
  it("names the latest failed stage", () => {
    const stages = [stage("credentials", "passed"), stage("connection", "failed"), stage("test_send", "failed")];
    expect(diagnosticAnnouncement(stages, t)).toBe("Failed: Test email");
  });

  it("says verification is in progress for a running stage", () => {
    expect(diagnosticAnnouncement([stage("credentials", "passed"), stage("connection", "running")], t)).toBe(
      "Verification in progress",
    );
  });

  it("is empty when nothing failed or runs, so nothing is announced", () => {
    expect(diagnosticAnnouncement([stage("credentials", "passed"), stage("connection", "pending")], t)).toBe("");
    expect(diagnosticAnnouncement([], t)).toBe("");
  });
});

describe("diagnosticFailureLine", () => {
  it("returns null for no failure code", () => {
    expect(diagnosticFailureLine("", [], t)).toBeNull();
  });

  it("uses the failure copy for a known code", () => {
    expect(diagnosticFailureLine("AUTH_EXPIRED", [], t)).toBe("Sign-in expired. Reconnect to continue.");
  });

  it("falls back to the generic line for an unknown code, including prototype names", () => {
    expect(diagnosticFailureLine("NOT_A_REAL_CODE", [], t)).toBe("This step did not finish. Try again.");
    expect(diagnosticFailureLine("constructor", [], t)).toBe("This step did not finish. Try again.");
  });

  it("shows the six-digit code copy only while the delivery stage is pending", () => {
    const code = "DELIVERY_CONFIRMATION_PENDING";
    expect(diagnosticFailureLine(code, [stage("delivery_confirmation", "pending")], t)).toBe(
      "Enter the six-digit code from the test email to confirm delivery.",
    );
    expect(diagnosticFailureLine(code, [stage("delivery_confirmation", "failed")], t)).toBe(
      "This step did not finish. Try again.",
    );
    expect(diagnosticFailureLine(code, [], t)).toBe("This step did not finish. Try again.");
  });
});

describe("formatDiagnosticTime", () => {
  it("returns null for a missing or invalid time", () => {
    expect(formatDiagnosticTime(null, "en")).toBeNull();
    expect(formatDiagnosticTime("not-a-date", "en")).toBeNull();
  });

  it("formats a time with a clock in English", () => {
    expect(formatDiagnosticTime(CHECKED, "en")).toMatch(/\d{1,2}:\d{2}/);
  });

  it("uses Western digits in Arabic-script Urdu", () => {
    const text = formatDiagnosticTime(CHECKED, "ur-ar");
    expect(text).not.toBeNull();
    expect(text).toMatch(/\d{1,2}:\d{2}/);
    expect(/[٠-٩۰-۹]/.test(text ?? "")).toBe(false);
  });
});

describe("DiagnosticPanel markup", () => {
  const stages = [stage("credentials", "passed", "Key accepted"), stage("test_send", "failed")];

  it("shows stage titles, translated statuses and messages", () => {
    const html = renderToStaticMarkup(
      createElement(DiagnosticPanel, { stages, failureCode: "", health: "ready" }),
    );
    expect(html).toContain("Credentials");
    expect(html).toContain("Passed");
    expect(html).toContain("Failed");
    expect(html).toContain("Key accepted");
    expect(html).not.toContain("emailOrg.");
  });

  it("offers Repair only when health is blocked or needs verification and onRepair is supplied", () => {
    const onRepair = () => undefined;
    const blocked = renderToStaticMarkup(
      createElement(DiagnosticPanel, { stages, failureCode: "", health: "blocked", onRepair }),
    );
    expect(blocked).toContain("Repair connection");

    const ready = renderToStaticMarkup(
      createElement(DiagnosticPanel, { stages, failureCode: "", health: "ready", onRepair }),
    );
    expect(ready).not.toContain("Repair connection");

    const noHandler = renderToStaticMarkup(
      createElement(DiagnosticPanel, { stages, failureCode: "", health: "blocked" }),
    );
    expect(noHandler).not.toContain("Repair connection");
  });

  it("renders its own live region by default and none when the caller provides one", () => {
    const own = renderToStaticMarkup(createElement(DiagnosticPanel, { stages, failureCode: "", health: "ready" }));
    expect(own).toContain('role="status"');
    expect(own).toContain('aria-live="polite"');

    const shared = renderToStaticMarkup(
      createElement(DiagnosticPanel, { stages, failureCode: "", health: "ready", liveRegion: false }),
    );
    expect(shared).not.toContain('role="status"');
  });
});

describe("RouteDiagnostics disclosure", () => {
  it("renders nothing for a route with no stages and no failure code", () => {
    expect(renderToStaticMarkup(createElement(RouteDiagnostics, { stages: [], failureCode: "", health: "ready" }))).toBe("");
  });

  it("is collapsed by default, keeps the live region mounted, and does not mount the stage list", () => {
    const html = renderToStaticMarkup(
      createElement(RouteDiagnostics, {
        stages: [stage("credentials", "passed"), stage("test_send", "failed")],
        failureCode: "",
        health: "blocked",
        onRepair: () => undefined,
      }),
    );
    expect(html).toContain("Diagnostics");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="');
    expect(html).toContain('role="status"');
    expect(html).toContain("Failed: Test email");
    expect(html).not.toContain("Repair connection");
    expect(html).not.toContain(">Credentials<");
  });

  it("is shown on a route row only when diagnostics are passed", () => {
    const base = {
      provider: "smtp" as const,
      title: "Hostinger",
      tone: "ready" as const,
      statusLabel: "Ready",
      subline: "",
    };
    const without = renderToStaticMarkup(createElement(RouteRow, base));
    expect(without).not.toContain("Diagnostics");

    const withDiagnostics = renderToStaticMarkup(
      createElement(RouteRow, {
        ...base,
        diagnostics: { stages: [stage("connection", "failed")], failureCode: "SMTP_AUTH_FAILED", health: "blocked" },
      }),
    );
    expect(withDiagnostics).toContain("Diagnostics");
    expect(withDiagnostics).toContain('aria-expanded="false"');
  });
});
