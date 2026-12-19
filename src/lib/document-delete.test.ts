import { describe, expect, it } from "vitest";
import {
  canDeleteDocumentListRow,
  canRoleDeleteSalesDocuments,
  documentDeleteError,
  isEligibleForLineExportPurge,
  isSandboxFiscalDeletable,
} from "@/lib/document-delete";

describe("canRoleDeleteSalesDocuments", () => {
  it("allows only superadmin and company admin", () => {
    expect(canRoleDeleteSalesDocuments("superadmin")).toBe(true);
    expect(canRoleDeleteSalesDocuments("admin")).toBe(true);
    expect(canRoleDeleteSalesDocuments("staff")).toBe(false);
    expect(canRoleDeleteSalesDocuments(null)).toBe(false);
  });
});

describe("sandbox fiscal delete", () => {
  it("lets only superadmin or a company admin delete a sandbox-fiscalized invoice", () => {
    expect(isSandboxFiscalDeletable({ fbrEnvironment: "sandbox" }, "admin")).toBe(true);
    expect(isSandboxFiscalDeletable({ fbrEnvironment: "sandbox" }, "superadmin")).toBe(true);
    expect(isSandboxFiscalDeletable({ fbrEnvironment: "sandbox" }, "staff")).toBe(false);
    expect(isSandboxFiscalDeletable({ fbrEnvironment: "production" }, "admin")).toBe(false);
  });

  it("keeps production fiscalized invoices blocked for admins", () => {
    expect(
      documentDeleteError({ status: "posted", fbrStatus: "fiscalized", cancelled: false, sandboxFiscalDeletable: true }),
    ).toBeNull();
    expect(
      canDeleteDocumentListRow({ status: "posted", fbrStatus: "fiscalized", cancelled: false }, caps),
    ).toBe(false);
  });
});

const caps = { delete: true };
const noDeleteCaps = { delete: false };

describe("documentDeleteError", () => {
  it("allows draft and posted when FBR is not fiscalized or pending", () => {
    expect(documentDeleteError({ status: "draft", fbrStatus: "draft", cancelled: false })).toBeNull();
    expect(documentDeleteError({ status: "posted", fbrStatus: "draft", cancelled: false })).toBeNull();
    expect(documentDeleteError({ status: "posted", fbrStatus: "failed", cancelled: false })).toBeNull();
    expect(documentDeleteError({ status: "posted", fbrStatus: "provisional", cancelled: false })).toBeNull();
  });

  it("blocks cancelled, fiscalized, and pending FBR", () => {
    expect(documentDeleteError({ status: "draft", fbrStatus: "draft", cancelled: true })).toContain(
      "Cancelled",
    );
    expect(documentDeleteError({ status: "posted", fbrStatus: "fiscalized", cancelled: false })).toContain(
      "Fiscalized",
    );
    expect(documentDeleteError({ status: "posted", fbrStatus: "pending", cancelled: false })).toContain(
      "pending",
    );
  });
});

describe("canDeleteDocumentListRow", () => {
  it("requires delete permission", () => {
    expect(
      canDeleteDocumentListRow({ status: "draft", fbrStatus: "draft", cancelled: false }, noDeleteCaps),
    ).toBe(false);
    expect(
      canDeleteDocumentListRow({ status: "draft", fbrStatus: "draft", cancelled: false }, caps),
    ).toBe(true);
  });

  it("allows posted non-fiscalized when permitted", () => {
    expect(
      canDeleteDocumentListRow({ status: "posted", fbrStatus: "failed", cancelled: false }, caps),
    ).toBe(true);
    expect(
      canDeleteDocumentListRow({ status: "posted", fbrStatus: "fiscalized", cancelled: false }, caps),
    ).toBe(false);
  });
});

describe("isEligibleForLineExportPurge", () => {
  it("matches delete eligibility for line export purge", () => {
    expect(isEligibleForLineExportPurge({ status: "draft", fbrStatus: "draft", cancelled: false })).toBe(
      true,
    );
    expect(
      isEligibleForLineExportPurge({ status: "posted", fbrStatus: "fiscalized", cancelled: false }),
    ).toBe(false);
    expect(
      isEligibleForLineExportPurge({ status: "posted", fbrStatus: "pending", cancelled: false }),
    ).toBe(false);
  });
});
