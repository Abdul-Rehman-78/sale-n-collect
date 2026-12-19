import { vi } from "vitest";

// Send suites assert delivery mechanics, not template grants. Every notice counts as granted here.
// The grant read itself is covered by notice-grants.test.ts, which removes this mock for its own file.
vi.mock("@/lib/collections/whatsapp-billing/notice-grants", () => ({
  loadWhatsAppNoticeGrants: async () => new Proxy({} as Record<string, boolean>, { get: () => true }),
}));
