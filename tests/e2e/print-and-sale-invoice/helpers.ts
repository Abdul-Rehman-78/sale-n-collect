import { expect, type Page } from "@playwright/test";

export const TEST_EMAIL = "abdullah.mughal.9777@gmail.com";
export const TEST_PASS = "123456789";

export type TimingEntry = {
  label: string;
  ms: number;
};

export type PageTelemetry = {
  consoleErrors: string[];
  pageErrors: string[];
  serverErrors: { url: string; status: number }[];
  timings: TimingEntry[];
  assertClean: (contextLabel?: string) => void;
};

export function attachTelemetry(page: Page): PageTelemetry {
  const telemetry: PageTelemetry = {
    consoleErrors: [],
    pageErrors: [],
    serverErrors: [],
    timings: [],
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

export async function measureAction<T>(
  telemetry: PageTelemetry,
  label: string,
  fn: () => Promise<T>,
): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  const ms = Math.round(performance.now() - start);
  telemetry.timings.push({ label, ms });
  console.log(`[TIMING] ${label}: ${ms}ms`);
  return { result, ms };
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
  if (await btn.isVisible({ timeout: 800 }).catch(() => false)) {
    await btn.click().catch(() => {});
  }
}

export async function waitForSaleInvoiceLookupsReady(page: Page) {
  const clientBtn = page.getByRole("button", { name: /^client$/i }).first();
  await expect(clientBtn).toBeVisible({ timeout: 20_000 });
  // Lookups are ready once primary action (Review invoice for drafts, Update invoice for posted edits) is enabled
  const primaryAction = page.getByRole("button", { name: /review invoice|update invoice/i }).first();
  await expect(primaryAction).toBeEnabled({ timeout: 20_000 });
}

export async function selectClientFromDropdown(page: Page, clientSearchOrName: string) {
  const clientBtn = page.getByRole("button", { name: /^client$/i }).first();
  await expect(clientBtn).toBeVisible({ timeout: 15_000 });
  await clientBtn.click();

  const searchInput = page
    .getByRole("combobox", { name: /search clients/i })
    .or(page.getByPlaceholder(/search clients/i))
    .first();
  await expect(searchInput).toBeVisible({ timeout: 10_000 });
  await searchInput.fill(clientSearchOrName);

  const option = page.getByRole("option", { name: new RegExp(clientSearchOrName, "i") }).first();
  await expect(option).toBeVisible({ timeout: 15_000 });
  await option.click();
}
