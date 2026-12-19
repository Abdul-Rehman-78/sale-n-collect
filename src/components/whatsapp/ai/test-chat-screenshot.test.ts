import { describe, expect, it } from "vitest";
import {
  buildTestChatScreenshotFileName,
  computeSafeCaptureScale,
  MAX_CHAT_SCREENSHOT_AREA,
  MAX_CHAT_SCREENSHOT_HEIGHT,
} from "./test-chat-screenshot";

describe("buildTestChatScreenshotFileName", () => {
  const fixedDate = new Date(2026, 10, 21, 16, 35); // 2026-11-21 16:35 local

  it("formats company, customer, and local timestamp into a clean PNG name", () => {
    expect(
      buildTestChatScreenshotFileName({
        companyName: "M Aslam Bhatti",
        customerName: "Ali Hassan",
        now: fixedDate,
      }),
    ).toBe("test-chat_m-aslam-bhatti_ali-hassan_2026-11-21_1635.png");
  });

  it("strips special characters and truncates overly long segments without trailing hyphens", () => {
    expect(
      buildTestChatScreenshotFileName({
        companyName: "Al-Noor & Sons Trading Co., Ltd. (Pvt)",
        customerName: "  Customer #42 / VIP!  ",
        now: fixedDate,
      }),
    ).toBe("test-chat_al-noor-sons-trading-co-ltd_customer-42-vip_2026-11-21_1635.png");
  });

  it("falls back cleanly when names are empty or non-ASCII only", () => {
    expect(
      buildTestChatScreenshotFileName({
        companyName: "شركة النور",
        customerName: "   ",
        now: fixedDate,
      }),
    ).toBe("test-chat_2026-11-21_1635.png");

    expect(buildTestChatScreenshotFileName({ now: fixedDate })).toBe(
      "test-chat_2026-11-21_1635.png",
    );
  });
});

describe("computeSafeCaptureScale", () => {
  it("preserves scale=2 for normal chat heights within budget", () => {
    expect(computeSafeCaptureScale(400, 1800, 2)).toBe(2);
    expect(computeSafeCaptureScale(420, 3200, 3)).toBe(2);
  });

  it("scales down tall chats so canvas height stays within 15,000px", () => {
    const scale = computeSafeCaptureScale(400, 9000, 2);
    expect(scale).toBeCloseTo(1.66, 2);
    expect(9000 * scale).toBeLessThanOrEqual(MAX_CHAT_SCREENSHOT_HEIGHT);
    expect(400 * scale * 9000 * scale).toBeLessThanOrEqual(MAX_CHAT_SCREENSHOT_AREA);
  });

  it("clamps extremely tall chats below 1x within 15,000px up to 30,000px height", () => {
    const scale = computeSafeCaptureScale(400, 20_000, 2);
    expect(scale).toBe(0.75);
    expect(20_000 * scale).toBeLessThanOrEqual(MAX_CHAT_SCREENSHOT_HEIGHT);
  });

  it("returns 1 for invalid or zero dimensions", () => {
    expect(computeSafeCaptureScale(0, 1000, 2)).toBe(1);
    expect(computeSafeCaptureScale(400, 0, 2)).toBe(1);
    expect(computeSafeCaptureScale(Number.NaN, 500, 2)).toBe(1);
  });
});
