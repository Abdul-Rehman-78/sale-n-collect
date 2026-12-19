import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import {
  freeFormAllowed,
  mediaLimit,
  slots,
  templateUnsupported,
} from "./types";
import { validSignature } from "./signature";
describe("inbox rules", () => {
  it("closes at exactly 24 hours and rejects missing/future inbound dates", () => {
    const now = Date.parse("2026-10-30T12:00:00Z");
    expect(
      freeFormAllowed(new Date(now - 86400000 + 1).toISOString(), now),
    ).toBe(true);
    expect(freeFormAllowed(new Date(now - 86400000).toISOString(), now)).toBe(
      false,
    );
    expect(freeFormAllowed(null, now)).toBe(false);
    expect(freeFormAllowed(new Date(now + 1).toISOString(), now)).toBe(false);
  });
  it("enforces limits per media type", () => {
    expect(mediaLimit("image/png")).toBe(5 * 1024 ** 2);
    expect(mediaLimit("audio/ogg")).toBe(16 * 1024 ** 2);
    expect(mediaLimit("application/pdf")).toBe(100 * 1024 ** 2);
  });
  it("deduplicates repeated named and numbered template slots", () => {
    expect(slots("Hello {{client}}, {{client}} / {{date}}")).toEqual([
      "client",
      "date",
    ]);
    expect(slots("{{1}} {{2}} {{1}}")).toEqual(["1", "2"]);
  });
  it("disables complex templates", () => {
    expect(
      templateUnsupported({
        name: "flow",
        language: "en",
        status: "APPROVED",
        components: [
          { type: "BUTTONS", buttons: [{ type: "FLOW", text: "Open" }] },
        ],
      }),
    ).toBe(true);
  });
  it("authenticates the exact raw webhook body", () => {
    const raw = '{"text":"hello"}';
    const sig =
      "sha256=" +
      createHmac("sha256", "company-secret").update(raw).digest("hex");
    expect(validSignature(raw, sig, "company-secret")).toBe(true);
    expect(validSignature(raw + " ", sig, "company-secret")).toBe(false);
    expect(validSignature(raw, sig, "other-company")).toBe(false);
    expect(validSignature(raw, "", "company-secret")).toBe(false);
  });
});
