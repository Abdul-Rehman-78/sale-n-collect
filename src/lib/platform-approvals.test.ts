import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ value: "[]", id: "queue" }));
vi.mock("@/lib/app-settings", () => ({ getPlatformSetting: vi.fn(async () => settings.value), setPlatformSetting: vi.fn(async (_key, value) => { settings.value = value; }) }));
vi.mock("@/lib/tenant-scope", () => ({ PLATFORM_SETTINGS_TENANT: "platform" }));
vi.mock("@/lib/supabase/server", () => ({ getSupabase: () => ({ from: () => {
  let update: { id: string; value: string } | undefined;
  let expected: string | undefined;
  const query = {
    select: () => query, limit: () => query,
    eq: (key: string, value: string) => { if (key === "id") expected = value; return query; },
    update: (value: { id: string; value: string }) => { update = value; return query; },
    maybeSingle: async () => {
      if (!update) return { data: { id: settings.id, value: settings.value }, error: null };
      if (settings.id !== expected) return { data: null, error: null };
      settings.value = update.value; settings.id = update.id;
      return { data: { id: settings.id }, error: null };
    },
  };
  return query;
} }) }));
import { resolveApprovalRequest, submitApprovalRequest, validateCompanyApprovalRequest } from "./platform-approvals";

const requestInput = { type: "fbr_go_live" as const, companyId: "company-a", companyName: "Company A", initiatedBy: "Admin", initiatedByEmail: "admin@example.com", note: "Please review" };

beforeEach(() => { settings.value = "[]"; });

describe("approval request workflow", () => {
  it("limits new company requests to supported categories and requires account-change context", () => {
    expect(validateCompanyApprovalRequest("payment_gateway_live").ok).toBe(false);
    expect(validateCompanyApprovalRequest("fbr_go_live").ok).toBe(true);
  });
  it("returns the existing pending request and keeps its context", async () => {
    const first = await submitApprovalRequest(requestInput);
    const duplicate = await submitApprovalRequest({ ...requestInput, note: "Changed" });
    expect(duplicate.id).toBe(first.id);
    expect(duplicate.note).toBe("Please review");
    expect(JSON.parse(settings.value)).toHaveLength(1);
  });
  it("deduplicates simultaneous submissions and keeps simultaneous requests from other companies", async () => {
    const [first, duplicate] = await Promise.all([submitApprovalRequest(requestInput), submitApprovalRequest(requestInput)]);
    expect(duplicate.id).toBe(first.id);
    expect(JSON.parse(settings.value)).toHaveLength(1);
    await Promise.all([submitApprovalRequest({ ...requestInput, companyId: "company-b" }), submitApprovalRequest({ ...requestInput, companyId: "company-c" })]);
    expect(JSON.parse(settings.value)).toHaveLength(3);
  });
  it("allows only one simultaneous decision", async () => {
    const request = await submitApprovalRequest(requestInput);
    const decisions = await Promise.allSettled([
      resolveApprovalRequest(request.id, "approved", "reviewer-a"),
      resolveApprovalRequest(request.id, "rejected", "reviewer-b", "Revise the context"),
    ]);
    expect(decisions.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(decisions.filter((result) => result.status === "rejected")).toHaveLength(1);
  });
  it("requires rejection feedback before writing and retains the original request", async () => {
    const first = await submitApprovalRequest(requestInput);
    await expect(resolveApprovalRequest(first.id, "rejected", "reviewer", " ")).rejects.toThrow(/reason/i);
    expect(JSON.parse(settings.value)[0].status).toBe("pending");
    const result = await resolveApprovalRequest(first.id, "rejected", "reviewer", "Fix the NTN");
    expect(result).toMatchObject({ status: "rejected", note: "Please review", reviewNote: "Fix the NTN" });
  });
  it("does not overwrite a resolved decision, and a revision creates a new record", async () => {
    const first = await submitApprovalRequest(requestInput);
    await resolveApprovalRequest(first.id, "approved", "first-reviewer", "Reviewed");
    await expect(resolveApprovalRequest(first.id, "rejected", "second-reviewer", "Changed")).rejects.toThrow(/already/i);
    const revision = await submitApprovalRequest({ ...requestInput, note: "Revised context" });
    expect(revision.id).not.toBe(first.id);
    expect(JSON.parse(settings.value)).toHaveLength(2);
  });
  it("scopes deduplication to a company and keeps legacy records", async () => {
    settings.value = JSON.stringify([{ id: "legacy", type: "seat_cap", companyId: "company-a", status: "approved" }]);
    await submitApprovalRequest(requestInput);
    await submitApprovalRequest({ ...requestInput, companyId: "company-b" });
    expect(JSON.parse(settings.value)).toHaveLength(3);
  });
});
