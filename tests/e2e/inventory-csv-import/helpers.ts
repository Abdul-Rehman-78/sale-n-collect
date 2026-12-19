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
  dialogs: string[];
  serverErrors: { url: string; status: number }[];
  timings: TimingEntry[];
  assertClean: (contextLabel?: string) => void;
};

export function attachTelemetry(page: Page): PageTelemetry {
  const telemetry: PageTelemetry = {
    consoleErrors: [],
    pageErrors: [],
    dialogs: [],
    serverErrors: [],
    timings: [],
    assertClean(contextLabel = "page") {
      expect(
        telemetry.dialogs,
        `Unexpected alert/confirm/prompt dialogs (${contextLabel}): ${telemetry.dialogs.join("; ")}`,
      ).toEqual([]);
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
  page.on("dialog", async (dialog) => {
    telemetry.dialogs.push(`${dialog.type()}: ${dialog.message()}`);
    await dialog.dismiss().catch(() => {});
  });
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

export async function gotoCsvImport(page: Page) {
  await page.goto("/add-inventory/csv-import", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Import items" })).toBeVisible({ timeout: 20_000 });
}

export function csvBuffer(content: string): Buffer {
  return Buffer.from(content, "utf8");
}

export async function uploadCsvContent(
  page: Page,
  fileName: string,
  content: string | Buffer,
  mimeType = "text/csv",
) {
  const input = page
    .getByRole("button", { name: "Upload CSV file" })
    .locator('input[type="file"]')
    .first();
  await input.setInputFiles({
    name: fileName,
    mimeType,
    buffer: typeof content === "string" ? Buffer.from(content, "utf8") : content,
  });
}
