export const PWA_WORKER_PATH = "/sw.js";
export const PWA_DISMISS_KEY = "jadeedx-pwa-dismissed-until";
export const PWA_SESSION_KEY = "jadeedx-pwa-suggested";
export const PWA_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
export const COOKIE_CONSENT_STORAGE_KEY = "jadeedx-cookie-consent";
export const COOKIE_CONSENT_RESOLVED_EVENT = "jadeedx-cookie-consent-resolved";

/** Auto-popup only on login (mobile). ERP routes use manual install button if added later. */
export const PWA_SUGGESTION_ROUTES = ["/login"] as const;

export type PwaConfig = { enabled: boolean; allowLocalhost: boolean };
export type InstallPlatform = "ios" | "safari" | "native" | "unavailable";

export function isLocalPwaHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::1" ||
    host === "0.0.0.0" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

export function canEnablePwa(config: PwaConfig, hostname: string, secure: boolean): boolean {
  return config.enabled && secure && (!isLocalPwaHost(hostname) || config.allowLocalhost);
}

export function isPwaSuggestionRoute(path: string): boolean {
  return (PWA_SUGGESTION_ROUTES as readonly string[]).includes(path);
}

export function cookieConsentBlocksPwa(path: string, storedValue: string | null): boolean {
  const needsConsent =
    path === "/" || path === "/login" || path.startsWith("/login/");
  return needsConsent && storedValue === null;
}

export function isDismissed(value: string | null, now = Date.now()): boolean {
  return value !== null && Number.isFinite(Number(value)) && Number(value) > now;
}

export function installPlatform(
  userAgent: string,
  touchPoints: number,
  native: boolean
): InstallPlatform {
  if (native) return "native";
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) {
    return "ios";
  }
  if (
    /Macintosh/.test(userAgent) &&
    /Safari/.test(userAgent) &&
    !/Chrome|Chromium|Edg|OPR|Firefox/.test(userAgent)
  ) {
    return "safari";
  }
  return "unavailable";
}

/** Login route re-shows the card each visit (session key skipped). */
export function shouldSkipSessionGate(pathname: string): boolean {
  return pathname === "/login";
}

export function isMobileInstallContext(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPod|Android/i.test(userAgent)) return true;
  if (/iPad/.test(userAgent)) return true;
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return true;
  return maxTouchPoints > 0 && /Mobile|Android/i.test(userAgent);
}

export function isIosDevice(userAgent: string, maxTouchPoints: number): boolean {
  return (
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  );
}

/** True when iOS user is in Safari (not Chrome/Firefox/Edge on iOS, not in-app webviews). */
export function isIosSafariBrowser(userAgent: string, maxTouchPoints: number): boolean {
  if (!isIosDevice(userAgent, maxTouchPoints)) return false;
  if (!/Safari/.test(userAgent)) return false;
  return !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
}

/** Instagram, Facebook, LinkedIn, etc. — must open in Safari before Add to Home Screen. */
export function isIosInAppBrowser(userAgent: string, maxTouchPoints: number): boolean {
  if (!isIosDevice(userAgent, maxTouchPoints)) return false;
  if (isIosSafariBrowser(userAgent, maxTouchPoints)) return false;
  if (/GSA\//.test(userAgent)) return false; // Google app search
  return true;
}

export type PwaInstallInstruction =
  | "native"
  | "ios-safari"
  | "ios-in-app"
  | "desktop-safari";

export function pwaInstallInstruction(
  platform: InstallPlatform,
  userAgent: string,
  maxTouchPoints: number
): PwaInstallInstruction | null {
  if (platform === "native") return "native";
  if (platform === "safari") return "desktop-safari";
  if (platform === "ios") {
    return isIosInAppBrowser(userAgent, maxTouchPoints) ? "ios-in-app" : "ios-safari";
  }
  return null;
}

/** Manual install + auto-suggest eligibility (not installed, PWA enabled). */
export function canShowPwaInstall(
  enabled: boolean,
  installed: boolean,
  platform: InstallPlatform
): boolean {
  return enabled && !installed && platform !== "unavailable";
}

/** Bottom install card: mobile contexts only. */
export function canAutoSuggestPwaInstall(
  enabled: boolean,
  installed: boolean,
  platform: InstallPlatform,
  userAgent: string,
  maxTouchPoints: number
): boolean {
  return (
    canShowPwaInstall(enabled, installed, platform) &&
    isMobileInstallContext(userAgent, maxTouchPoints)
  );
}
