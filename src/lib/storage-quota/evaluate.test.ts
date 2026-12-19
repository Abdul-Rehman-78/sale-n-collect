import { describe, expect, it } from "vitest";
import {
  BYTES_PER_GB,
  BYTES_PER_MB,
  dataUrlByteLength,
  evaluateStorageStatus,
  formatStorageBytes,
  formatStorageMb,
  resolveEffectiveStorageLimit,
} from "./evaluate";

describe("storage formatting helpers", () => {
  it("formats bytes across B, KB, MB, and GB", () => {
    expect(formatStorageBytes(0)).toBe("0 B");
    expect(formatStorageBytes(512)).toBe("512 B");
    expect(formatStorageBytes(512 * 1024)).toBe("512 KB");
    expect(formatStorageBytes(842 * BYTES_PER_MB)).toBe("842 MB");
    expect(formatStorageBytes(1.25 * BYTES_PER_GB)).toBe("1.25 GB");
  });

  it("formats plan MB limits cleanly", () => {
    expect(formatStorageMb(null)).toBe("Unlimited");
    expect(formatStorageMb(500)).toBe("500 MB");
    expect(formatStorageMb(1024)).toBe("1 GB");
    expect(formatStorageMb(1536)).toBe("1.5 GB");
  });

  it("computes decoded byte length from base64 data URLs", () => {
    expect(dataUrlByteLength(null)).toBe(0);
    expect(dataUrlByteLength("https://example.com/logo.png")).toBe(0);
    // "abcd" = 4 base64 chars => ~3 decoded bytes
    expect(dataUrlByteLength("data:image/png;base64,abcd")).toBe(3);
  });
});

describe("resolveEffectiveStorageLimit", () => {
  it("uses plan limit when overrideMode is plan", () => {
    expect(
      resolveEffectiveStorageLimit({ planLimitMb: 1024, overrideMode: "plan", overrideLimitMb: 512 }),
    ).toEqual({
      limitMb: 1024,
      limitBytes: BYTES_PER_GB,
      source: "plan",
    });
  });

  it("lets custom override replace plan limit", () => {
    expect(
      resolveEffectiveStorageLimit({ planLimitMb: 1024, overrideMode: "custom", overrideLimitMb: 2048 }),
    ).toEqual({
      limitMb: 2048,
      limitBytes: 2 * BYTES_PER_GB,
      source: "override",
    });
  });

  it("lets unlimited override remove plan limit", () => {
    expect(
      resolveEffectiveStorageLimit({ planLimitMb: 1024, overrideMode: "unlimited", overrideLimitMb: null }),
    ).toEqual({
      limitMb: null,
      limitBytes: null,
      source: "unlimited",
    });
  });

  it("treats plan null as unlimited", () => {
    expect(resolveEffectiveStorageLimit({ planLimitMb: null, overrideMode: "plan" })).toEqual({
      limitMb: null,
      limitBytes: null,
      source: "unlimited",
    });
  });
});

describe("evaluateStorageStatus", () => {
  const cap = 1000;

  it("returns ok for unlimited caps", () => {
    expect(evaluateStorageStatus(999_999_999, null)).toEqual({
      level: "ok",
      percentUsed: null,
      remainingBytes: null,
    });
  });

  it("transitions across ok (<80%), warning (80-94%), critical (95-99%), and full (>=100%)", () => {
    expect(evaluateStorageStatus(799, cap)).toMatchObject({ level: "ok", percentUsed: 79.9, remainingBytes: 201 });
    expect(evaluateStorageStatus(800, cap)).toMatchObject({ level: "warning", percentUsed: 80, remainingBytes: 200 });
    expect(evaluateStorageStatus(949, cap)).toMatchObject({ level: "warning", percentUsed: 94.9, remainingBytes: 51 });
    expect(evaluateStorageStatus(950, cap)).toMatchObject({ level: "critical", percentUsed: 95, remainingBytes: 50 });
    expect(evaluateStorageStatus(999, cap)).toMatchObject({ level: "critical", percentUsed: 99.9, remainingBytes: 1 });
    expect(evaluateStorageStatus(1000, cap)).toMatchObject({ level: "full", percentUsed: 100, remainingBytes: 0 });
    expect(evaluateStorageStatus(1250, cap)).toMatchObject({ level: "full", percentUsed: 125, remainingBytes: 0 });
  });
});
