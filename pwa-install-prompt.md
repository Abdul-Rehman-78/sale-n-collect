# Custom PWA install prompt (portable playbook)

Use this document to add the same **explicit mobile install popup** used in Enubix to another web app. Chrome/Edge will not show a reliable in-page install banner on their own. iOS Safari has no install event at all. The pattern is: **own the prompt**, show a branded card, then either call the browser install API or teach the user how to Add to Home Screen.

Enubix operations (dev/rollback/offline) stay in [`docs/pwa.md`](./pwa.md). This file is the install-UI contract.

## What the user sees

On a public marketing/login page, on a phone, after any cookie/privacy banner is dismissed:

1. A **bottom overlay card** (same corner as the cookie banner) with brand mark, short title, one-line body, **Install** and **Not now**.
2. **Install** opens the browser’s native install sheet when `beforeinstallprompt` was captured (Android Chrome, Edge, desktop Chromium). Otherwise a **minimal instructions sheet** (iOS Safari: Share → Add to Home Screen; iOS in-app browsers: open in Safari first; desktop Safari: Add to Dock).
3. **Not now** hides the card for the rest of the session and for 30 days. A quieter **Install app** button can still appear in login, footer, sidebar, or a mobile more sheet.
4. Already-installed (standalone) sessions never see the card or the button.

## Why a custom popup is required

| Platform | Browser behavior | What your app must do |
|---|---|---|
| Chromium (Chrome, Edge, Samsung Internet, Android) | Fires `beforeinstallprompt` **once**. If you ignore it, the mini-infobar is unreliable or gone. | `preventDefault()`, keep the event, show your UI, call `event.prompt()` only from a user click. |
| iOS Safari / Chrome-on-iOS (WebKit) | **No** `beforeinstallprompt`. “Add to Home Screen” is a Share-sheet action. | Detect iOS Safari vs in-app browsers (Instagram, etc.); native prompt when Chromium fires the event; minimal instruction sheet only when needed. |
| Desktop Safari | Same: no install event. | Show File → Add to Dock instructions. |
| Already running as installed app | `display-mode: standalone` or `navigator.standalone` | Hide all install UI. |

Do **not** call `prompt()` from a timer, page load, or `useEffect`. Chromium rejects it unless it is a user gesture.

Installability still requires a real PWA: HTTPS, a web app manifest (`display: standalone` or `fullscreen`, 192 and 512 icons, `start_url`), and a service worker that handles `fetch`. Without those, Chromium never fires `beforeinstallprompt`. iOS can still add to home screen with `apple-mobile-web-app-capable` and a 180×180 apple touch icon.

## Architecture

```
                    ┌─────────────────────────────────────┐
                    │  PwaProvider (root, client-only)    │
                    │  fetches /api/pwa/config            │
                    │  registers /sw.js when enabled      │
                    └──────────────┬──────────────────────┘
                                   │
          beforeinstallprompt ─────┤ capture + preventDefault (prod only)
          appinstalled ────────────┤ clear deferred event, hide UI
          display-mode change ─────┤ mark installed
                                   │
                    ┌──────────────▼──────────────────────┐
                    │  Should auto-suggest?               │
                    │  enabled ∧ not installed            │
                    │  ∧ platform ≠ unavailable           │
                    │  ∧ path is a public suggestion route│
                    │  ∧ not dismissed (session / 30d)    │
                    │  ∧ tab visible                      │
                    │  ∧ no modal overlay                 │
                    │  ∧ cookie consent resolved (home)   │
                    └──────────────┬──────────────────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              ▼                    ▼                    ▼
     Suggestion card         Install()              Manual button
     (bottom overlay)        native prompt()        usePwaInstall()
                             or instructions modal
```

Keep policy (routes, keys, platform detection) in a **plain TS module** so it can be unit-tested without React. Keep the overlay in one provider so every page gets the same behavior.

## Porting checklist

Copy the idea, not the Enubix names. Replace every `enubix-*` key, route list, and brand string.

### 1. Manifest and Apple metadata

Next.js App Router: `app/manifest.ts` served at `/manifest.webmanifest`.

Required manifest fields:

- `name`, `short_name`, `start_url`, `scope`, `id`
- `display: "standalone"`
- `icons`: maskable 192 + 512 PNG, plus any/SVG or PNG 180/192/512
- `theme_color`, `background_color`

Root layout metadata:

```ts
export const metadata = {
  applicationName: 'YourApp',
  appleWebApp: { capable: true, title: 'YourApp', statusBarStyle: 'default' },
  icons: {
    apple: [{ url: '/your-app-180.png', sizes: '180x180', type: 'image/png' }],
  },
};
export const viewport = { themeColor: '#ffffff', viewportFit: 'cover' };
```

`appleWebApp.capable: true` is what iOS needs to launch as a standalone app after Add to Home Screen.

### 2. Policy module

Create `lib/pwa/policy.ts` (names are yours):

```ts
export const PWA_WORKER_PATH = '/sw.js';
export const PWA_DISMISS_KEY = 'yourapp-pwa-dismissed-until';
export const PWA_SESSION_KEY = 'yourapp-pwa-suggested';
export const PWA_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
export const COOKIE_CONSENT_STORAGE_KEY = 'yourapp_cookie_consent_v1';
export const COOKIE_CONSENT_RESOLVED_EVENT = 'yourapp-cookie-consent-resolved';

/** Public pages that may auto-popup. Signed-in app chrome should not. */
export const PWA_SUGGESTION_ROUTES = ['/', '/login'] as const;

export type PwaConfig = { enabled: boolean; allowLocalhost: boolean };
export type InstallPlatform = 'ios' | 'safari' | 'native' | 'unavailable';

export function isLocalPwaHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
    host === '::1' || host === '0.0.0.0' || /^127\./.test(host) || /^10\./.test(host) ||
    /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

export function canEnablePwa(config: PwaConfig, hostname: string, secure: boolean): boolean {
  return config.enabled && secure && (!isLocalPwaHost(hostname) || config.allowLocalhost);
}

export function isPwaSuggestionRoute(path: string): boolean {
  return (PWA_SUGGESTION_ROUTES as readonly string[]).includes(path);
}

/** Only the cookie-banner route should wait. Other public routes show immediately. */
export function cookieConsentBlocksPwa(path: string, storedValue: string | null): boolean {
  return path === '/' && storedValue === null;
}

export function isDismissed(value: string | null, now = Date.now()): boolean {
  return value !== null && Number.isFinite(Number(value)) && Number(value) > now;
}

export function installPlatform(userAgent: string, touchPoints: number, native: boolean): InstallPlatform {
  if (native) return 'native';
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'ios';
  if (/Macintosh/.test(userAgent) && /Safari/.test(userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(userAgent)) {
    return 'safari';
  }
  return 'unavailable';
}
```

Platform rules that matter:

- A captured `beforeinstallprompt` always wins (`native`).
- iPadOS desktop UA is `Macintosh` plus `maxTouchPoints > 1` — treat as iOS.
- Desktop Chrome without a captured event is `unavailable` (do not show a fake card).
- iOS is always `ios` even without a native event, so the popup can still appear.

### 3. Runtime config (so you can kill the prompt without a rebuild)

Server-only config, production-gated:

```ts
import 'server-only';
import type { PwaConfig } from './policy';

export function getPwaConfig(): PwaConfig {
  const production = process.env.NODE_ENV === 'production';
  return {
    enabled: production && process.env.PWA_ENABLED !== 'false',
    allowLocalhost: production && process.env.PWA_ALLOW_LOCALHOST === 'true',
  };
}
```

No-store endpoint `GET /api/pwa/config`:

```ts
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json(getPwaConfig(), { headers: { 'Cache-Control': 'no-store' } });
}
```

`next dev` must never register a worker or intercept `beforeinstallprompt`. Enubix hard-disables both in development even if env flags are set. That keeps Fast Refresh and HMR intact.

### 4. Client helpers

```ts
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    !!(navigator as Navigator & { standalone?: boolean }).standalone;
}
```

`navigator.standalone` is the iOS installed-app signal. Chromium uses `display-mode`. Check both.

### 5. Provider behavior (the popup)

Mount `<PwaProvider>` once around the app, **outside** the cookie banner so it can listen for consent, **inside** i18n if you translate copy.

#### Boot (one `useEffect`, empty deps)

1. Subscribe to `beforeinstallprompt`. In **production only**, `preventDefault()` and store the event in a ref. In development, return immediately so the browser keeps its default.
2. Subscribe to `appinstalled` → clear the deferred event, set installed, hide card and instructions.
3. Subscribe to `display-mode: standalone` changes and `online`/`offline`.
4. In development, unregister your known worker and delete only your cache prefix. Never `location.reload()`.
5. In production, `fetch('/api/pwa/config', { cache: 'no-store' })`. If `canEnablePwa(...)` is false, clean up and stop. If true, `navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })`.
6. Failures must be swallowed. PWA must never block app startup.

#### Availability

```ts
const available = enabled && !installed && platform !== 'unavailable';
```

`enabled` comes from the config fetch. `installed` comes from `isStandalone()`. `platform` is `installPlatform(ua, maxTouchPoints, !!deferredEvent)`.

#### Auto-suggestion effect (depends on `available` + pathname)

Hide immediately when any of these is true:

- not `availble'
- path not in `PWA_SUGGESTION_ROUTES`
- in-memory `suppressed` (user already dismissed this mount)
- `localStorage` dismiss timestamp is in the future
- `sessionStorage` already marked this session as suggested

Otherwise `evaluate()` on mount, on `visibilitychange`, on cookie-resolved, and via a `MutationObserver` on `document.body`:

```ts
const obstructed =
  document.visibilityState !== 'visible' ||
  cookieConsentBlocksPwa(pathname, localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY)) ||
  !!document.querySelector('[data-global-modal-overlay], [aria-modal="true"]');
```

If obstructed, hide the card (do not mark the session yet). If clear, show the card and set the session key **once** so a remount in the same tab does not pop again. make sure to follow this without making any errors.

On effect cleanup, if the card was offered, set `suppressed = true` so React Strict Mode / route remounts do not flash it twice.

Cookie handshake: the cookie banner writes its storage key, then `window.dispatchEvent(new Event(COOKIE_CONSENT_RESOLVED_EVENT))`. The provider listens and re-evaluates immediately. On `/` with no stored consent, the PWA card stays hidden so the two overlays never stack.

#### Overlay placement

Share one CSS host with the cookie banner so both occupy the same bottom slot:

```ts
'fixed bottom-3 left-3 right-3 z-[100] mx-auto md:left-auto md:right-5'
```

Mobile: full-width inset card. Desktop: bottom-right, `md:max-w-sm`. `z-[100]` sits above page chrome and below critical system toasts if you need a higher layer.

Card contract:

- `role="region"` and `aria-label` = the Install string (tests and screen readers key off this).
- Brand mark, title, one-line body. No extra helper copy.
- Primary **Install**, ghost **Not now**.
- Honor `dir` for RTL.

#### Dismiss

```ts
suppressed = true;
hide card;
localStorage[PWA_DISMISS_KEY] = Date.now() + PWA_DISMISS_MS;
sessionStorage[PWA_SESSION_KEY] = '1';
```

Wrap storage in `try/catch`. Private mode and blocked storage still have the in-memory `suppressed` flag.

#### Install click

```ts
dismiss(); // hide first so a second click cannot double-prompt
const event = deferred.current;
if (event) {
  deferred.current = null;          // consume before awaiting
  event.prompt()
    .then(() => event.userChoice)
    .then(choice => { if (choice.outcome === 'accepted') setInstalled(true); })
    .catch(() => {});
} else {
  setInstructions(true);            // iOS / Safari copy
}
```

Instructions modal:

- iOS: “Open this page in Safari, tap Share, then Add to Home Screen.”
- Desktop Safari: “In Safari, open File, then choose Add to Dock.”
- Focus the dialog, Trap Tab on the close button, Escape closes, restore previous focus.

#### Context for manual buttons

```ts
{ available, installed, install, dismiss }
```

`PwaInstallButton` renders nothing when `!available`. Click calls the same `install()`. Optional `onInstall` closes a sheet after tap.

Place the button where users already look for “get the app”:

- Login card
- Marketing footer
- Portal sidebar extra action
- Mobile more sheet

Do **not** auto-suggest on signed-in portal routes. The button is enough there.

### 6. Cookie banner contract

If you have a cookie/privacy overlay on the same origin:

1. Show it only on the route that legally needs it (Enubix: `/` only).
2. Persist the choice under the shared storage key.
3. Dispatch the shared resolved event on accept **and** decline.
4. Use the same `fixedNoticeHost` class as the PWA card.
5. Give it `role="dialog"` so the PWA MutationObserver treats it as an obstruction even before storage is written.

If the project has no cookie banner, `cookieConsentBlocksPwa` can always return `false`.

### 7. Copy

Keep strings short. Enubix English:

| Key | Copy |
|---|---|
| `pwa.install` | Install app |
| `pwa.title` | {Brand}, on your device |
| `pwa.body` | Open your workspace straight from your home screen. |
| `pwa.later` | Not now |
| `pwa.ios` | Open this page in Safari, tap Share, then Add to Home Screen. |
| `pwa.safari` | In Safari, open File, then choose Add to Dock. |

Ship RTL translations if the product is bilingual. Set `dir` on the card and modal from i18n, not from CSS alone.

### 8. Tests you should port

Unit-test policy without a browser:

- Local hosts are excluded unless `allowLocalhost`.
- Insecure origins never enable.
- Suggestion routes are an allowlist, not “everything except /app”.
- Home is blocked until cookie storage is set; other public routes are not.
- Dismiss timestamps: future = dismissed, `null` / garbage / past = not dismissed.
- Platform: iPad desktop UA → `ios`; Macintosh Safari → `safari`; Chrome UA with native event → `native`; Chrome UA without event → `unavailable`.

Browser tests (Playwright against a **production** server, not `next dev`):

1. **Native prompt consumption.** Dispatch a fake `beforeinstallprompt` with `prompt()` that increments a counter. Click Install. Assert `prompt()` ran once, the button disappears, dismiss key is in the future.
2. **iOS instructions.** iPhone UA, click Install, dialog contains “Add to Home Screen”, Escape closes it.
3. **Standalone hides UI.** Stub `navigator.standalone = true`. No Install button.
4. **Defer behind modals.** Inject `[aria-modal="true"]`, card absent; remove it, card appears; Not now → reload → card stays gone.
5. **Cookie then PWA.** On `/`, cookie dialog visible, PWA region count 0; Decline/Accept → cookie gone, PWA region visible.

Synthetic events only prove **your** UI. Real Chrome install sheets and real iOS Add to Home Screen still need a device pass.

## Non-negotiable rules

| Rule | Why |
|---|---|
| `preventDefault()` on `beforeinstallprompt` only in production | Dev must not steal the browser prompt or break HMR. |
| Call `event.prompt()` only from a click, and only once | Double-invoke is a Chromium error; timers are ignored. |
| Null the deferred event **before** awaiting `prompt()` | A second click while the sheet is open must be a no-op. |
| Hide auto-suggest on authenticated app routes | Portal users already chose the product; a popup on every dashboard load is spam. |
| One popup at a time | Cookie/privacy first; any `[aria-modal="true"]` wins. |
| Session + 30-day dismiss, keep the manual button | Users who said “later” should not be nags, but can still install. |
| Never reload on worker register/unregister | Reloads destroy form state and look like a crash. |
| PWA failures are non-blocking | Config fetch / register errors must not take down the app. |
| Prefix storage keys and cache names with the product | Two PWAs on one origin must not clobber each other. |

## Common mistakes

- Showing the card on every page, including `/dashboard`. Chromium may still be installable there; **you** should not nag.
- Using `display: browser` or missing 192/512 icons, then wondering why `beforeinstallprompt` never fires.
- Testing the popup on `next dev` / `http://192.168.x.x`. Policy excludes private hosts; Android Chrome also refuses insecure origins.
- Treating Chrome iOS as Chromium. It is WebKit: no native event, use iOS instructions.
- Stacking cookie + PWA cards. They share one slot; PWA waits for the resolved event.
- Detecting install with `window.matchMedia` only. iOS needs `navigator.standalone`.
- Leaving the captured event unused. If you `preventDefault()` and never call `prompt()`, the user cannot install from your UI **or** the browser chrome.

## Enubix file map (reference implementoands)

| Concern | Path |
|---|---|
| Policy, routes, keys, platform | `lib/pwa/policy.ts` |
| Prod/dev enablement | `lib/pwa/config.ts` |
| Standalone + cleanup | `lib/pwa/client.ts` |
| EN/AR copy | `lib/pwa/copy.ts` |
| Popup + context + manual button | `components/pwa/PwaProvider.tsx` |
| Shared overlay slot | `components/landing/landingUi.ts` (`fixedNoticeHost`) |
| Cookie handshake | `components/CookieConsentBanner.tsx` |
| Root wiring | `app/providers.tsx` |
| Manifest | `app/manifest.ts` |
| Apple capable + 180 icon | `app/layout.tsx` |
| Config endpoint | `app/api/pwa/config/route.ts` |
| Worker | `app/sw.js/route.ts`, `lib/pwa/worker.ts` |
| Launch routing after install | `app/pwa/start/route.ts` |
| Manual buttons | `app/(auth)/login/page.tsx`, `components/landing/Footer.tsx`, `components/shell/PortalAppSidebar.tsx`, `components/shell/PortalMobileMoreSheet.tsx` |
| Unit tests | `__tests__/unit/pwa/worker.test.ts`, `__tests__/unit/pwa/client.test.ts` |
| Browser tests | `__tests__/browser/pwa/pwa.spec.ts` |
| Ops (not this playbook) | `docs/pwa.md` |

Suggestion routes in this repo: `/`, `/learning`, `/recruitment`, `/petty-cash`, `/crm`, `/jobs`, `/login`. Cookie blocking is `/` only.

## Minimum slice for another project

If you only need the **mobile popup** and already have a manifest + service worker:

1. Policy module (keys, routes, `installPlatform`, dismiss helpers).
2. `PwaProvider` with capture, suggest, dismiss, install, iOS modal.
3. Cookie event if you have a banner; otherwise skip that gate.
4. One shared bottom-host class.
5. Mount the provider at the root.
6. Optional `PwaInstallButton` on login.

Amekit Sales and Collect also ships a **shell cache** (`jadeedx-pwa-shell-v1`): `/login`, `/offline`, static assets, network-first navigations with offline fallback. Full ERP data sync offline is **not** required — mutations and FBR fiscalization need the network; sale invoice UI blocks FBR actions client-side when `navigator.onLine` is false.

You can add rollback and deeper caching later. The popup only needs “a worker exists” for Chromium installability.

immplement this accuratly