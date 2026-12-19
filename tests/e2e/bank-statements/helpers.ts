import { expect, type Page } from "@playwright/test";

export const TEST_EMAIL = "abdullah.mughal.9777@gmail.com";
export const TEST_PASS = "123456789";

export type NetworkHit = { url: string; method: string; status: number; durationMs: number };

export type PageTelemetry = {
  consoleErrors: string[];
  pageErrors: string[];
  serverErrors: { url: string; status: number }[];
  hydrationWarnings: string[];
  requests: NetworkHit[];
  resetRequests: () => void;
  assertClean: (contextLabel?: string) => void;
};

export function attachTelemetry(page: Page): PageTelemetry {
  const inflight = new Map<unknown, number>();
  const telemetry: PageTelemetry = {
    consoleErrors: [],
    pageErrors: [],
    serverErrors: [],
    hydrationWarnings: [],
    requests: [],
    resetRequests() {
      telemetry.requests.length = 0;
    },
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
  page.on("request", (req) => {
    inflight.set(req, performance.now());
  });
  page.on("response", (res) => {
    const start = inflight.get(res.request());
    const durationMs = start ? Math.round(performance.now() - start) : 0;
    telemetry.requests.push({
      url: res.url(),
      method: res.request().method(),
      status: res.status(),
      durationMs,
    });
    if (res.status() >= 500) {
      telemetry.serverErrors.push({ url: res.url(), status: res.status() });
    }
  });
  return telemetry;
}

export async function dismissCookieBannerIfPresent(page: Page) {
  const banner = page.locator('[aria-labelledby="cookie-consent-title"]');
  const btn = banner.getByRole("button", { name: /accept|got it|allow|agree/i }).first();
  if (await btn.isVisible({ timeout: 500 }).catch(() => false)) {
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

export async function measureMs<T>(label: string, fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  const ms = Math.round(performance.now() - start);
  console.log(`[TIMING] ${label}: ${ms}ms`);
  return { result, ms };
}

export async function gotoBankStatementsHub(page: Page) {
  const t0 = performance.now();
  await page.goto("/collections/bank-statements", { waitUntil: "domcontentloaded" });
  const heading = page.getByRole("heading", { name: "Statements" });
  await expect(heading).toBeVisible({ timeout: 25_000 });
  const elapsedMs = Math.round(performance.now() - t0);
  await dismissCookieBannerIfPresent(page);
  console.log(`[TIMING] /collections/bank-statements load: ${elapsedMs}ms`);
  return { elapsedMs };
}

export async function gotoBankStatementReview(page: Page, fileName: string) {
  const t0 = performance.now();
  await page.goto(`/collections/bank-statements/${encodeURIComponent(fileName)}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: fileName })).toBeVisible({ timeout: 25_000 });
  const elapsedMs = Math.round(performance.now() - t0);
  await dismissCookieBannerIfPresent(page);
  console.log(`[TIMING] /collections/bank-statements/${fileName} load: ${elapsedMs}ms`);
  return { elapsedMs };
}
