import { expect, type Page } from "@playwright/test";

export const TEST_EMAIL = "abdullah.mughal.9777@gmail.com";
export const TEST_PASS = "123456789";
export const TENANT_ID = "mia-arabia-df404b6e";

export const REAL_TEST_RECIPIENTS = [
  "andromeda2108977@gmail.com",
  "mars210897@gmail.com",
  "venus210897@gmail.com",
  "pluto210897@gmail.com",
  "mercury210897@gmail.com",
] as const;

export type PageTelemetry = {
  consoleErrors: string[];
  pageErrors: string[];
  serverErrors: { url: string; status: number }[];
  assertClean: (contextLabel?: string) => void;
};

export function attachTelemetry(page: Page): PageTelemetry {
  const telemetry: PageTelemetry = {
    consoleErrors: [],
    pageErrors: [],
    serverErrors: [],
    assertClean(contextLabel = "page") {
      expect(
        telemetry.pageErrors,
        `Uncaught page errors (${contextLabel}): ${telemetry.pageErrors.join("; ")}`,
      ).toEqual([]);
      expect(
        telemetry.serverErrors,
        `5xx responses (${contextLabel}): ${JSON.stringify(telemetry.serverErrors)}`,
      ).toEqual([]);
      expect(
        telemetry.consoleErrors,
        `Console errors (${contextLabel}): ${telemetry.consoleErrors.join("; ")}`,
      ).toEqual([]);
    },
  };

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (text.includes("Router action dispatched before initialization")) return;
      if (text.includes('violates the following Content Security Policy directive: "img-src \'none\'"')) return;
      if (text.includes("Blocked script execution in 'about:srcdoc'")) return;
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

export async function dismissCookieBannerIfPresent(page: Page) {
  const btn = page.getByRole("button", { name: /accept|got it|allow|agree/i }).first();
  if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
    await btn.click().catch(() => {});
  }
}

export async function measureAction<T>(label: string, fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  const ms = Math.round(performance.now() - start);
  console.log(`[PERF] ${label}: ${ms}ms`);
  return { result, ms };
}

export async function waitForLoaderGone(page: Page, timeout = 30_000) {
  const loader = page.locator("[data-global-loader]");
  if (await loader.isVisible({ timeout: 500 }).catch(() => false)) {
    await expect(loader).toBeHidden({ timeout });
  }
}
