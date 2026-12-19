import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { meterCpu } from "@/lib/cpu-meter";
import { treeCpuMs } from "@/lib/cpu-meter-proc";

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

export async function renderBusinessReportPdfWithChromium(html: string): Promise<Buffer> {
  // This path launches a fresh Chromium every call (no shared browser), so every sample is a cold start.
  return meterCpu("pdf:business-report", async (handle) => {
    handle.meta.coldLaunch = true;
    return renderBusinessReportPdf(html, (ms) => handle.addChildCpuMs(ms));
  });
}

async function renderBusinessReportPdf(html: string, addChildCpuMs: (ms: number) => void): Promise<Buffer> {
  const executablePath = await resolveExecutablePath();
  const launchArgs = process.env.VERCEL ? chromium.args : ["--no-sandbox", "--disable-setuid-sandbox"];

  const browser = await puppeteer.launch({
    args: launchArgs,
    defaultViewport: { width: 900, height: 1400, deviceScaleFactor: 1 },
    executablePath,
    headless: true,
  });

  const pid = browser.process()?.pid;
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: 60_000 });
    await page.waitForSelector("[data-business-report]", { timeout: 30_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.emulateMediaType("print");
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: false,
      margin: { top: "12mm", right: "12mm", bottom: "14mm", left: "12mm" },
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="font-size:8px;width:100%;text-align:center;color:#666;margin:0;padding:0;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
    return Buffer.from(pdf);
  } finally {
    // Read before close(): the process tree is gone afterwards. The browser is brand new, so its
    // total CPU since start is exactly this render, launch included.
    addChildCpuMs(treeCpuMs(pid));
    await browser.close();
  }
}
