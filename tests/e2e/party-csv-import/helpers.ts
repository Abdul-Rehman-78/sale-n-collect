import { expect, type Locator, type Page } from "@playwright/test";

export const TEST_EMAIL = "abdullah.mughal.9777@gmail.com";
export const TEST_PASS = "123456789";
export const TEST_TENANT_ID = "mia-arabia-df404b6e";
export const CSV_HEADER = "Name,NTN,CNIC,STRN,Registration,Province,Phone,Address";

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

export async function gotoPartiesPage(
  page: Page,
  kind: "clients" | "vendors",
  telemetry?: PageTelemetry,
) {
  const urlPath = `/maintain/${kind}`;
  const run = async () => {
    await page.goto(urlPath, { waitUntil: "domcontentloaded" });
    await dismissCookieBannerIfPresent(page);
    await expect(page.getByRole("button", { name: /Import CSV/i }).first()).toBeVisible({
      timeout: 20_000,
    });
  };
  if (telemetry) {
    return measureAction(telemetry, `goto ${urlPath}`, run);
  }
  await run();
  return undefined;
}

export async function openImportWizard(
  page: Page,
  kind: "clients" | "vendors",
  telemetry?: PageTelemetry,
): Promise<Locator> {
  const isMobile = (page.viewportSize()?.width ?? 1440) < 768;
  const open = async () => {
    const buttons = page.getByRole("button", { name: /Import CSV|درآمد CSV/i });
    const count = await buttons.count();
    let clicked = false;
    for (let i = 0; i < count; i += 1) {
      const btn = buttons.nth(i);
      if (await btn.isVisible()) {
        await btn.click();
        clicked = true;
        break;
      }
    }
    if (!clicked) throw new Error(`Import CSV button not visible on /maintain/${kind} (mobile=${isMobile})`);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    return dialog;
  };
  if (telemetry) {
    const { result } = await measureAction(telemetry, `open Import CSV modal (${kind})`, open);
    return result;
  }
  return open();
}

export function csvBuffer(lines: string[], opts?: { bom?: boolean; crlf?: boolean }): Buffer {
  const sep = opts?.crlf ? "\r\n" : "\n";
  const prefix = opts?.bom ? "\uFEFF" : "";
  return Buffer.from(`${prefix}${lines.join(sep)}`, "utf8");
}

export async function uploadCsvBuffer(
  dialog: Locator,
  name: string,
  content: string | Buffer,
  mimeType = "text/csv",
) {
  const buffer = typeof content === "string" ? Buffer.from(content, "utf8") : content;
  await dialog.locator('input[type="file"]').setInputFiles({
    name,
    mimeType,
    buffer,
  });
}

export async function advanceToServerPreview(
  dialog: Locator,
  telemetry?: PageTelemetry,
  label = "wizard step2->step3",
) {
  // Step 1 -> Step 2
  await dialog.getByRole("button", { name: /^Next$/i }).click();
  await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /2\./);
  // Step 2 -> Step 3
  const step3 = async () => {
    await dialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /3\./, {
      timeout: 30_000,
    });
  };
  if (telemetry) {
    await measureAction(telemetry, label, step3);
  } else {
    await step3();
  }
}

export async function commitFromReview(
  dialog: Locator,
  telemetry?: PageTelemetry,
  label = "wizard step4->commit",
) {
  await dialog.getByRole("button", { name: /^Next$/i }).click();
  await expect(dialog.locator('[aria-current="step"]')).toHaveAttribute("aria-label", /4\./);
  const runCommit = async () => {
    await dialog.getByRole("button", { name: /^Import$/i }).click();
    await expect(async () => {
      const visible = await dialog.isVisible().catch(() => false);
      if (!visible) return;
      const step5 = await dialog
        .locator('[aria-current="step"]')
        .getAttribute("aria-label", { timeout: 400 })
        .catch(() => "");
      expect(step5).toMatch(/5\./);
    }).toPass({ timeout: 60_000 });
  };
  if (telemetry) {
    await measureAction(telemetry, label, runCommit);
  } else {
    await runCommit();
  }
}
