import { expect, type Page } from "@playwright/test";

export const TEST_EMAIL = "abdullah.mughal.9777@gmail.com";
export const TEST_PASS = "123456789";

export type PageTelemetry = {
  consoleErrors: string[];
  pageErrors: string[];
  serverErrors: { url: string; status: number }[];
  hydrationWarnings: string[];
  assertClean: (contextLabel?: string) => void;
};

export function attachTelemetry(page: Page): PageTelemetry {
  const telemetry: PageTelemetry = {
    consoleErrors: [],
    pageErrors: [],
    serverErrors: [],
    hydrationWarnings: [],
    assertClean(contextLabel = "page") {
      expect(telemetry.pageErrors, `Uncaught page errors (${contextLabel}): ${telemetry.pageErrors.join("; ")}`).toEqual([]);
      expect(telemetry.serverErrors, `5xx responses (${contextLabel}): ${JSON.stringify(telemetry.serverErrors)}`).toEqual([]);
      expect(telemetry.consoleErrors, `Console errors (${contextLabel}): ${telemetry.consoleErrors.join("; ")}`).toEqual([]);
      expect(telemetry.hydrationWarnings, `Hydration warnings (${contextLabel}): ${telemetry.hydrationWarnings.join("; ")}`).toEqual([]);
    },
  };
  page.on("console", (msg) => {
    const text = msg.text();
    if (/hydrat|did not match/i.test(text)) {
      telemetry.hydrationWarnings.push(text);
    }
    if (msg.type() === "error") {
      if (text.includes("Router action dispatched before initialization")) return;
      telemetry.consoleErrors.push(text);
    }
  });
  page.on("pageerror", (err) => {
    if (err.message.includes("Router action dispatched before initialization")) return;
    telemetry.pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 500) {
      telemetry.serverErrors.push({ url: res.url(), status: res.status() });
    }
  });
  return telemetry;
}

export async function dismissCookieBannerIfPresent(page: Page) {
  const btn = page.getByRole("button", { name: /accept|got it|allow|agree/i }).first();
  if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
    await btn.click().catch(() => {});
  }
}

export async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
      diff: doc.scrollWidth - window.innerWidth,
    };
  });
  expect(
    overflow.diff,
    `Horizontal overflow on ${contextLabel}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`,
  ).toBeLessThanOrEqual(2);
}

export async function gotoBoard(page: Page) {
  const t0 = performance.now();
  await page.goto("/collections/board", { waitUntil: "domcontentloaded" });
  const boardRegion = page.getByRole("region", { name: "Collection board columns" });
  await expect(boardRegion).toBeVisible({ timeout: 25_000 });
  const elapsedMs = Math.round(performance.now() - t0);
  await dismissCookieBannerIfPresent(page);
  return { boardRegion, elapsedMs };
}

export async function measureMs<T>(label: string, fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  const ms = Math.round(performance.now() - start);
  console.log(`[TIMING] ${label}: ${ms}ms`);
  return { result, ms };
}

export function cardByRef(page: Page, ref: string) {
  return page.locator("article").filter({ hasText: ref }).first();
}

export async function openCardMenu(page: Page, ref: string) {
  const menuBtn = page.getByRole("button", { name: `Actions and move stage for ${ref}` }).first();
  await menuBtn.scrollIntoViewIfNeeded();
  await menuBtn.click();
  const menu = page.getByRole("menu").last();
  await expect(menu).toBeVisible({ timeout: 5_000 });
  return menu;
}
