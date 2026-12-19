import { readFile } from "node:fs/promises";
import path from "node:path";
import chromium from "@sparticuz/chromium";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { LOCALE_COOKIE, normalizeLocale } from "@/lib/i18n/locale";
import { meterCpu, type CpuMeterHandle } from "@/lib/cpu-meter";
import { treeCpuMs } from "@/lib/cpu-meter-proc";

export type InvoicePdfCookie = {
  name: string;
  value: string;
  url: string;
  path: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Lax";
};

export function invoicePdfCookies(
  origin: string,
  sessionCookieValue: string,
  localeCookieValue: string | undefined,
): InvoicePdfCookie[] {
  const secure = origin.startsWith("https:");
  return [
    {
      name: SESSION_COOKIE,
      value: sessionCookieValue,
      url: origin,
      path: "/",
      httpOnly: true,
      secure,
      sameSite: "Lax",
    },
    {
      name: LOCALE_COOKIE,
      value: normalizeLocale(localeCookieValue),
      url: origin,
      path: "/",
      httpOnly: false,
      secure,
      sameSite: "Lax",
    },
  ];
}

const PRINT_READY_SELECTOR = "[data-invoice-print], main.sheet";

async function launchPdfBrowser() {
  coldLaunches += 1;
  const executablePath = await resolveExecutablePath();
  const launchArgs = process.env.VERCEL ? chromium.args : ["--no-sandbox", "--disable-setuid-sandbox"];
  return puppeteer.launch({
    args: launchArgs,
    defaultViewport: { width: 900, height: 1400, deviceScaleFactor: 1 },
    executablePath,
    headless: true,
  });
}

let sharedBrowser: Promise<Browser> | null = null;
/** Counts fresh Chromium launches so a metered render can tell whether it paid the cold start. */
let coldLaunches = 0;

function reusePdfBrowser(): boolean {
  return process.env.VITEST !== "true";
}

async function acquirePdfBrowser(): Promise<Browser> {
  if (!reusePdfBrowser()) return launchPdfBrowser();
  if (!sharedBrowser) {
    sharedBrowser = launchPdfBrowser().catch((err: unknown) => {
      sharedBrowser = null;
      throw err;
    });
  }
  const browser = await sharedBrowser;
  if (!browser.connected) {
    sharedBrowser = null;
    return acquirePdfBrowser();
  }
  return browser;
}

async function releasePdfBrowser(browser: Browser) {
  if (!reusePdfBrowser()) await browser.close();
}

async function resolveExecutablePath(): Promise<string> {
  if (process.env.VERCEL) {
    return chromium.executablePath();
  }

  const fromEnv = process.env.PUPPETEER_EXECUTABLE_PATH?.trim();
  if (fromEnv) return fromEnv;

  if (process.platform === "darwin") {
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  }
  if (process.platform === "win32") {
    return "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  }
  return "/usr/bin/google-chrome";
}

async function waitForPrintImages(page: Page) {
  // Next/Image can defer the company logo even though Chromium is about to print
  // the whole page. Start it immediately and wait until each image has either
  // loaded or failed; a broken image cannot recover by waiting another 20s.
  await page.evaluate(() => {
    document.querySelectorAll<HTMLImageElement>("[data-invoice-print] img, main.sheet img").forEach((img) => {
      img.loading = "eager";
    });
  });
  await page
    .waitForFunction(
      () => {
        const root = document.querySelector("[data-invoice-print], main.sheet");
        if (!root) return false;
        const images = Array.from(root.querySelectorAll("img"));
        if (!images.length) return true;
        return images.every((img) => img.complete);
      },
      { timeout: 10_000 }
    )
    .catch(() => undefined);
}


/**
 * Runs a Chromium render under the CPU meter. Node's own CPU is measured by `meterCpu`; Chromium
 * runs in child processes, so its CPU (cold start included) is read from /proc and added on top.
 */
async function meteredRender<T>(
  label: string,
  run: (browser: Browser) => Promise<T>,
): Promise<T> {
  return meterCpu(label, async (handle: CpuMeterHandle) => {
    const launchesBefore = coldLaunches;
    const browser = await acquirePdfBrowser();
    const cold = coldLaunches !== launchesBefore;
    const pid = browser.process()?.pid;
    // A cold browser's CPU since process start is the launch cost, so its baseline is zero.
    const baselineMs = cold ? 0 : treeCpuMs(pid);
    handle.meta.coldLaunch = cold;
    try {
      return await run(browser);
    } finally {
      handle.addChildCpuMs(treeCpuMs(pid) - baselineMs);
    }
  });
}

/**
 * Native print PDF from the live `/docs/.../print` page (same output as Print → Save as PDF).
 * Does not rebuild HTML — avoids screenshot text overlap and styling drift.
 */
/** PDF from HTML already in memory. No session cookie, so billing sends can render it. */
export async function renderHtmlToPdf(html: string, options?: { margin?: string }): Promise<Buffer> {
  const withImages = await inlinePublicImages(html);
  return meteredRender("pdf:html", (browser) => renderHtmlToPdfWith(browser, withImages, options?.margin ?? "0"));
}

const PUBLIC_DIR = path.join(process.cwd(), "public");
/** Public folders whose root-relative image URLs an in-memory render must resolve itself. */
const INLINE_PUBLIC_PREFIXES = ["/invoice-templates/"];
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};
const publicImageDataUrls = new Map<string, Promise<string | null>>();

function publicImageDataUrl(urlPath: string): Promise<string | null> {
  let cached = publicImageDataUrls.get(urlPath);
  if (!cached) {
    cached = loadPublicImageDataUrl(urlPath);
    publicImageDataUrls.set(urlPath, cached);
  }
  return cached;
}

async function loadPublicImageDataUrl(urlPath: string): Promise<string | null> {
  const pathname = urlPath.split(/[?#]/)[0];
  const mime = IMAGE_MIME_BY_EXT[path.extname(pathname).toLowerCase()];
  if (!mime) return null;
  const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) return null;
  const bytes = await readFile(filePath).catch(() => null);
  return bytes ? `data:${mime};base64,${bytes.toString("base64")}` : null;
}

/**
 * HTML rendered from memory (`page.setContent`) runs on about:blank, where a root-relative URL such as
 * `/invoice-templates/.../bank-stamp.png` cannot resolve, so those images print as broken. Inline the
 * public files as data URLs before rendering. URL-based renders are untouched.
 */
export async function inlinePublicImages(html: string): Promise<string> {
  const urls = new Set<string>();
  for (const match of html.matchAll(/\ssrc="(\/[^"]+)"/g)) {
    const url = match[1];
    if (INLINE_PUBLIC_PREFIXES.some((prefix) => url.startsWith(prefix))) urls.add(url);
  }
  let out = html;
  for (const url of urls) {
    const dataUrl = await publicImageDataUrl(url);
    if (dataUrl) out = out.split(`src="${url}"`).join(`src="${dataUrl}"`);
  }
  return out;
}

async function waitForStylesheetsAndPaint(page: Page) {
  await page
    .waitForFunction(
      () => {
        const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
        return links.every((link) => Boolean(link.sheet));
      },
      { timeout: 15_000 },
    )
    .catch(() => undefined);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
}

function isSelfContainedHtml(html: string): boolean {
  if (/<link\b[^>]*rel=["']?stylesheet/i.test(html)) return false;
  if (/@import\s+url\(/i.test(html)) return false;
  if (/<img\b[^>]*src=["']https?:/i.test(html)) return false;
  return true;
}

async function renderHtmlToPdfWith(browser: Browser, html: string, margin = "0"): Promise<Buffer> {
  const page = await browser.newPage();
  const selfContained = isSelfContainedHtml(html);
  try {
    await page.setContent(html, {
      waitUntil: selfContained ? "domcontentloaded" : "load",
      timeout: 60_000,
    });
    if (selfContained) {
      await waitForPrintImages(page);
    } else {
      await waitForStylesheetsAndPaint(page);
    }
    await page.emulateMediaType("print");
    // The callback runs inside Chromium, so Node variables must be passed as arguments.
    await page.evaluate(
      (singleFrame: boolean) => new Promise<void>((resolve) => {
        if (singleFrame) {
          requestAnimationFrame(() => resolve());
          return;
        }
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
      selfContained,
    );
    const pdf = await page.pdf({
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: margin, right: margin, bottom: margin, left: margin },
    });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => undefined);
    await releasePdfBrowser(browser);
  }
}

/**
 * The shared Chromium can die between renders (memory pressure, or a serverless instance frozen and
 * thawed), and the next render then fails with "Target closed". Those errors mean the browser itself
 * is gone, not the invoice, so they are worth one retry on a fresh browser.
 */
function isBrowserGoneError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /Target closed|Target\.createTarget|Session closed|Connection closed|Browser was not found/i.test(message);
}

async function discardSharedBrowser(): Promise<void> {
  const pending = sharedBrowser;
  sharedBrowser = null;
  if (!pending) return;
  const browser = await pending.catch(() => null);
  await browser?.close().catch(() => undefined);
}

/** Runs one render; if the shared browser was lost under it, starts a fresh browser and renders once more. */
async function renderWithBrowserRetry<T>(render: () => Promise<T>): Promise<T> {
  try {
    return await render();
  } catch (error) {
    if (!reusePdfBrowser() || !isBrowserGoneError(error)) throw error;
    console.warn(
      "[invoice-pdf-chromium] shared browser lost, retrying on a fresh browser",
      error instanceof Error ? error.message : error,
    );
    await discardSharedBrowser();
    return render();
  }
}

export async function renderInvoicePdfWithChromium(
  printPageUrl: string,
  sessionCookieValue: string,
  localeCookieValue?: string,
): Promise<Buffer> {
  return renderWithBrowserRetry(() =>
    meteredRender("pdf:invoice-print", (browser) =>
      renderInvoicePdfWith(browser, printPageUrl, sessionCookieValue, localeCookieValue),
    ),
  );
}

/**
 * Serializes cookie-bearing renders. The shared Chromium on Vercel runs in single-process mode, where a
 * browser context cannot be created ("Target closed"), so each print page is opened in the default
 * context. That context's cookie jar is shared, so one render at a time sets its session cookie and
 * clears the jar before the next render can start. Nothing leaks between companies or users.
 */
let cookieRenderTail: Promise<unknown> = Promise.resolve();

function runCookieRenderExclusively<T>(render: () => Promise<T>): Promise<T> {
  const run = cookieRenderTail.then(render, render);
  cookieRenderTail = run.catch(() => undefined);
  return run;
}

async function renderInvoicePdfWith(
  browser: Browser,
  printPageUrl: string,
  sessionCookieValue: string,
  localeCookieValue?: string,
): Promise<Buffer> {
  return runCookieRenderExclusively(() =>
    renderPrintPageToPdf(browser, printPageUrl, sessionCookieValue, localeCookieValue),
  );
}

async function clearBrowserCookieJar(page: Page): Promise<void> {
  const session = await page.createCDPSession().catch(() => null);
  if (!session) return;
  await session.send("Network.clearBrowserCookies").catch(() => undefined);
  await session.detach().catch(() => undefined);
}

async function renderPrintPageToPdf(
  browser: Browser,
  printPageUrl: string,
  sessionCookieValue: string,
  localeCookieValue?: string,
): Promise<Buffer> {
  const page = await browser.newPage();
  const origin = new URL(printPageUrl).origin;

  try {
    for (const cookie of invoicePdfCookies(origin, sessionCookieValue, localeCookieValue)) {
      await page.setCookie(cookie);
    }

    // DOM readiness plus the explicit selector below. networkidle0 waited for quiet network, which
    // often added seconds to every render on the print page.
    await page.goto(printPageUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const redirectedToLogin = await page.evaluate(() => {
      const path = window.location.pathname;
      return path === "/login" || path.startsWith("/login/");
    });
    if (redirectedToLogin) {
      throw new Error("PDF render blocked: session not accepted on print page");
    }
    await page.waitForSelector(PRINT_READY_SELECTOR, { timeout: 30_000 });
    await waitForPrintImages(page);
    await waitForStylesheetsAndPaint(page);

    await page.emulateMediaType("print");
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );

    const pdfOptions = {
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    } as const;
    let pdf = await page.pdf(pdfOptions);
    // Chrome headless occasionally returns a ~1.1 KB blank PDF if the compositor frame hasn't committed yet.
    if (pdf.length < 2500) {
      await new Promise((r) => setTimeout(r, 300));
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      );
      pdf = await page.pdf(pdfOptions);
    }

    return Buffer.from(pdf);
  } finally {
    await clearBrowserCookieJar(page);
    await page.close().catch(() => undefined);
    await releasePdfBrowser(browser);
  }
}
