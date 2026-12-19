import { expect, type Page } from "@playwright/test";

export const TEST_EMAIL = "abdullah.mughal.9777@gmail.com";
export const TEST_PASS = "123456789";

export const PURCHASE_DOC_TYPES = [
  { type: "purchase_order", label: "Purchase Order", taxDefault: true, hasRefRow: false },
  { type: "goods_receipt", label: "Goods Receipt", taxDefault: true, hasRefRow: false },
  { type: "purchase_invoice", label: "Purchase Invoice", taxDefault: true, hasRefRow: true },
  { type: "purchase_return", label: "Purchase Return", taxDefault: true, hasRefRow: false },
] as const;

export const GATED_PURCHASE_DOC_TYPES = [
  { type: "purchase_invoice_nontax", label: "Non-Tax Purchase Invoice" },
  { type: "purchase_return_nontax", label: "Non-Tax Purchase Return" },
  { type: "import_purchase", label: "Import Purchase Invoice" },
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
