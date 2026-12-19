import { describe, expect, it } from "vitest";
import {
  canAutoSuggestPwaInstall,
  canEnablePwa,
  canShowPwaInstall,
  cookieConsentBlocksPwa,
  installPlatform,
  isDismissed,
  isIosInAppBrowser,
  isIosSafariBrowser,
  isPwaSuggestionRoute,
  shouldSkipSessionGate,
} from "@/lib/pwa/policy";
import { PWA_SHELL_CACHE, PWA_WORKER_SCRIPT } from "@/lib/pwa/worker-script";

describe("pwa policy", () => {
  it("enables only on secure production hosts", () => {
    const config = { enabled: true, allowLocalhost: false };
    expect(canEnablePwa(config, "app.example.com", true)).toBe(true);
    expect(canEnablePwa(config, "localhost", true)).toBe(false);
    expect(canEnablePwa(config, "app.example.com", false)).toBe(false);
  });

  it("allows localhost when configured", () => {
    const config = { enabled: true, allowLocalhost: true };
    expect(canEnablePwa(config, "localhost", true)).toBe(true);
  });

  it("limits auto-suggest to login", () => {
    expect(isPwaSuggestionRoute("/login")).toBe(true);
    expect(isPwaSuggestionRoute("/")).toBe(false);
    expect(isPwaSuggestionRoute("/docs/sale_invoice")).toBe(false);
  });

  it("blocks PWA until cookie consent on login and home", () => {
    expect(cookieConsentBlocksPwa("/login", null)).toBe(true);
    expect(cookieConsentBlocksPwa("/login", "{}")).toBe(false);
    expect(cookieConsentBlocksPwa("/privacy", null)).toBe(false);
  });

  it("parses dismiss timestamps", () => {
    const future = String(Date.now() + 60_000);
    expect(isDismissed(future)).toBe(true);
    expect(isDismissed(null)).toBe(false);
    expect(isDismissed("not-a-number")).toBe(false);
  });

  it("detects install platforms", () => {
    const ipadUa =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
    expect(installPlatform(ipadUa, 5, false)).toBe("ios");
    expect(installPlatform("Mozilla/5.0 Chrome/120", 0, true)).toBe("native");
    expect(installPlatform("Mozilla/5.0 Chrome/120", 0, false)).toBe("unavailable");
  });

  it("re-shows on each login visit", () => {
    expect(shouldSkipSessionGate("/login")).toBe(true);
    expect(shouldSkipSessionGate("/")).toBe(false);
  });

  it("detects iOS Safari vs in-app browsers", () => {
    const safari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
    const instagram =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0";
    expect(isIosSafariBrowser(safari, 5)).toBe(true);
    expect(isIosInAppBrowser(instagram, 5)).toBe(true);
    expect(isIosInAppBrowser(safari, 5)).toBe(false);
  });

  it("allows desktop native install without mobile context", () => {
    const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120";
    expect(canShowPwaInstall(true, false, "native")).toBe(true);
    expect(canAutoSuggestPwaInstall(true, false, "native", chrome, 0)).toBe(false);
  });

  it("does not cache navigation responses", () => {
    expect(PWA_SHELL_CACHE).toBe("jadeedx-pwa-shell-v5");
    expect(PWA_WORKER_SCRIPT).not.toContain("shell-v2");
    const start = PWA_WORKER_SCRIPT.indexOf("if (isNavigationRequest(request))");
    const end = PWA_WORKER_SCRIPT.indexOf("return;", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const navigationHandler = PWA_WORKER_SCRIPT.slice(start, end);
    expect(navigationHandler).not.toContain("cache.put");
    expect(navigationHandler).toContain("fetch(request)");
    expect(navigationHandler).toContain('caches.match("/offline")');
    expect(navigationHandler).toContain('caches.match("/")');
    expect(navigationHandler).not.toContain("caches.match(request)");
  });
});
