import { expect, type Page } from "@playwright/test";

export const TEST_EMAIL = "abdullah.mughal.9777@gmail.com";
export const TEST_PASS = "123456789";

export const SALES_DOC_TYPES = [
  { type: "sale_quotation", label: "Quotation", fiscalize: false, taxDefault: false },
  { type: "sale_order", label: "Sale Order", fiscalize: false, taxDefault: true },
  { type: "delivery_challan", label: "Delivery Challan", fiscalize: false, taxDefault: true },
  { type: "sale_invoice", label: "Sale Invoice", fiscalize: true, taxDefault: true },
  { type: "sale_invoice_nontax", label: "Non-Tax Sale Invoice", fiscalize: true, taxDefault: false },
  { type: "sale_return", label: "Sale Return", fiscalize: true, taxDefault: true },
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
      expect(telemetry.pageErrors, `Uncaught page errors (${contextLabel}): ${telemetry.pageErrors.join("; ")}`).toEqual([]);
      expect(telemetry.serverErrors, `5xx responses (${contextLabel}): ${JSON.stringify(telemetry.serverErrors)}`).toEqual([]);
      expect(telemetry.consoleErrors, `Console errors (${contextLabel}): ${telemetry.consoleErrors.join("; ")}`).toEqual([]);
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

export function assertClean(telemetry: PageTelemetry, contextLabel?: string) {
  telemetry.assertClean(contextLabel);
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

/**
 * Selects a client from the searchable ErpDropdown (`aria-label="Client"`).
 */
export async function selectClientFromDropdown(page: Page, clientSearchOrName = "PW Sales Enterprise") {
  const clientBtn = page.getByRole("button", { name: /^client$/i }).first();
  await expect(clientBtn).toBeVisible({ timeout: 15_000 });
  await clientBtn.click();

  const searchInput = page.getByRole("combobox", { name: /search clients/i }).or(
    page.getByPlaceholder(/search clients/i),
  ).first();
  await expect(searchInput).toBeVisible({ timeout: 10_000 });
  await searchInput.fill(clientSearchOrName);

  const option = page.getByRole("option", { name: new RegExp(clientSearchOrName, "i") }).first();
  await expect(option).toBeVisible({ timeout: 10_000 });
  await option.click();
}
