import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  launch: vi.fn(),
  browserClose: vi.fn(),
  cdpSend: vi.fn(),
  cdpDetach: vi.fn(),
  page: {
    setCookie: vi.fn(), goto: vi.fn(), evaluate: vi.fn(), waitForSelector: vi.fn(), waitForFunction: vi.fn(),
    emulateMediaType: vi.fn(), pdf: vi.fn(), close: vi.fn(), createCDPSession: vi.fn(),
  },
  newPage: vi.fn(),
}));
vi.mock("@sparticuz/chromium", () => ({ default: { args: [], executablePath: vi.fn() } }));
vi.mock("puppeteer-core", () => ({ default: { launch: m.launch } }));
vi.mock("@/lib/auth/session", () => ({ SESSION_COOKIE: "session" }));
vi.mock("@/lib/cpu-meter", () => ({ meterCpu: async (_label: string, fn: (handle: unknown) => unknown) => fn({ meta: {}, addChildCpuMs: vi.fn() }) }));
vi.mock("@/lib/cpu-meter-proc", () => ({ treeCpuMs: () => 0 }));

import { renderInvoicePdfWithChromium } from "@/lib/invoice-pdf-chromium";

beforeEach(() => {
  vi.resetAllMocks();
  m.launch.mockResolvedValue({ connected: true, newPage: m.newPage, close: m.browserClose, process: () => null });
  m.browserClose.mockResolvedValue(undefined);
  m.newPage.mockResolvedValue(m.page);
  m.cdpSend.mockResolvedValue(undefined);
  m.cdpDetach.mockResolvedValue(undefined);
  m.page.createCDPSession.mockResolvedValue({ send: m.cdpSend, detach: m.cdpDetach });
  m.page.close.mockResolvedValue(undefined);
  m.page.setCookie.mockResolvedValue(undefined);
  m.page.goto.mockResolvedValue(undefined);
  m.page.waitForSelector.mockResolvedValue(undefined);
  m.page.evaluate.mockImplementation(async (fn: () => unknown) => fn());
  m.page.waitForFunction.mockImplementation(async (fn: () => unknown) => {
    if (!fn()) throw new Error("Image wait would time out");
  });
  m.page.pdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  vi.stubGlobal("window", { location: { pathname: "/docs/sale_invoice/SI-1/print" } });
  vi.stubGlobal("requestAnimationFrame", (callback: (time: number) => void) => {
    callback(0);
    return 0;
  });
});

describe("invoice PDF render", () => {
  it("renders in the default context, waits for DOM readiness, and clears the cookie jar", async () => {
    const brokenImage = { complete: true, naturalHeight: 0, loading: "lazy" };
    const root = { querySelectorAll: () => [brokenImage] };
    vi.stubGlobal("document", { querySelector: () => root, querySelectorAll: () => [brokenImage], fonts: { ready: Promise.resolve() } });
    const pdf = await renderInvoicePdfWithChromium("http://localhost:3000/docs/sale_invoice/SI-1/print?embed=1", "session-value", "en");
    expect(pdf.toString()).toBe("%PDF");
    expect(brokenImage.loading).toBe("eager");
    expect(m.newPage).toHaveBeenCalledOnce();
    expect(m.page.goto).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ waitUntil: "domcontentloaded" }));
    expect(m.page.waitForSelector).toHaveBeenCalledWith("[data-invoice-print], main.sheet", expect.any(Object));
    expect(m.page.waitForFunction).toHaveBeenCalledWith(expect.any(Function), { timeout: 10_000 });
    expect(m.cdpSend).toHaveBeenCalledWith("Network.clearBrowserCookies");
    expect(m.page.close).toHaveBeenCalledOnce();
  });

  it("clears the cookie jar and closes the page when PDF creation fails", async () => {
    vi.stubGlobal("document", { querySelector: () => ({ querySelectorAll: () => [] }), querySelectorAll: () => [], fonts: { ready: Promise.resolve() } });
    m.page.pdf.mockRejectedValue(new Error("render failed"));
    await expect(renderInvoicePdfWithChromium("http://localhost:3000/docs/sale_invoice/SI-1/print?embed=1", "session-value")).rejects.toThrow("render failed");
    expect(m.cdpSend).toHaveBeenCalledWith("Network.clearBrowserCookies");
    expect(m.page.close).toHaveBeenCalledOnce();
  });

  it("runs cookie renders one at a time so one session's cookies never reach another render", async () => {
    vi.stubGlobal("document", { querySelector: () => ({ querySelectorAll: () => [] }), querySelectorAll: () => [], fonts: { ready: Promise.resolve() } });
    let active = 0;
    let maxActive = 0;
    m.page.pdf.mockImplementation(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return new Uint8Array([37, 80, 68, 70]);
    });
    await Promise.all([
      renderInvoicePdfWithChromium("http://localhost:3000/docs/sale_invoice/SI-1/print?embed=1", "session-a"),
      renderInvoicePdfWithChromium("http://localhost:3000/docs/sale_invoice/SI-2/print?embed=1", "session-b"),
    ]);
    expect(maxActive).toBe(1);
    expect(m.page.setCookie).toHaveBeenCalledWith(expect.objectContaining({ value: "session-a" }));
    expect(m.page.setCookie).toHaveBeenCalledWith(expect.objectContaining({ value: "session-b" }));
  });
});

describe("inlinePublicImages", () => {
  it("inlines root-relative bill images as data URLs so an in-memory render can show them", async () => {
    const { inlinePublicImages } = await import("@/lib/invoice-pdf-chromium");
    const html = '<img src="/invoice-templates/inv_fbr_backup_generation_bill/assets/bank-stamp.png" alt="Bank stamp"><img src="/invoice-templates/inv_fbr_backup_generation_bill/assets/bank-stamp.png"><img src="https://example.com/x.png">';
    const out = await inlinePublicImages(html);
    expect(out).not.toContain("/invoice-templates/");
    expect(out).toContain('src="data:image/png;base64,');
    expect(out.match(/data:image\/png;base64,/g)).toHaveLength(2);
    expect(out).toContain('src="https://example.com/x.png"');
  });

  it("leaves URLs it cannot read or that escape public/ untouched", async () => {
    const { inlinePublicImages } = await import("@/lib/invoice-pdf-chromium");
    const html = '<img src="/invoice-templates/missing/none.png"><img src="/invoice-templates/../../package.json">';
    expect(await inlinePublicImages(html)).toBe(html);
  });
});
