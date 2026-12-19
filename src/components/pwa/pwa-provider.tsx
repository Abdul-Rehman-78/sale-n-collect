"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { JadeedXBrandIcon } from "@/components/jadeedx-brand-icon";
import { useI18n } from "@/components/language-provider";
import { fixedNoticeHost } from "@/components/pwa/fixed-notice-host";
import {
  type BeforeInstallPromptEvent,
  isStandalone,
  unregisterPwaWorker,
} from "@/lib/pwa/client";
import { PWA_COPY } from "@/lib/pwa/copy";
import {
  COOKIE_CONSENT_RESOLVED_EVENT,
  COOKIE_CONSENT_STORAGE_KEY,
  PWA_DISMISS_KEY,
  PWA_SESSION_KEY,
  PWA_DISMISS_MS,
  PWA_WORKER_PATH,
  canAutoSuggestPwaInstall,
  canEnablePwa,
  canShowPwaInstall,
  cookieConsentBlocksPwa,
  installPlatform,
  isDismissed,
  isPwaSuggestionRoute,
  pwaInstallInstruction,
  shouldSkipSessionGate,
  type InstallPlatform,
  type PwaInstallInstruction,
} from "@/lib/pwa/policy";
import { cn } from "@/lib/utils";

type PwaContextValue = {
  available: boolean;
  installed: boolean;
  install: () => void;
  dismiss: () => void;
};

const PwaContext = createContext<PwaContextValue | null>(null);

export function usePwaInstall(): PwaContextValue {
  const ctx = useContext(PwaContext);
  return (
    ctx ?? {
      available: false,
      installed: false,
      install: () => {},
      dismiss: () => {},
    }
  );
}

function readDismissed(): boolean {
  try {
    return isDismissed(localStorage.getItem(PWA_DISMISS_KEY));
  } catch {
    return false;
  }
}

function readSessionSuggested(pathname: string): boolean {
  if (shouldSkipSessionGate(pathname)) return false;
  try {
    return sessionStorage.getItem(PWA_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function instructionCopy(kind: PwaInstallInstruction | null): string {
  if (kind === "desktop-safari") return PWA_COPY.safari;
  if (kind === "ios-in-app") return PWA_COPY.iosInApp;
  if (kind === "ios-safari") return PWA_COPY.iosSafari;
  return PWA_COPY.iosSafari;
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const { dir } = useI18n();
  const deferred = useRef<BeforeInstallPromptEvent | null>(null);
  const suppressed = useRef(false);
  const offeredThisMount = useRef(false);

  const [enabled, setEnabled] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("unavailable");
  const [showCard, setShowCard] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [instructionKind, setInstructionKind] = useState<PwaInstallInstruction | null>(null);

  const refreshPlatform = useCallback(() => {
    const native = !!deferred.current;
    setPlatform(
      installPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0, native)
    );
  }, []);

  const dismiss = useCallback(() => {
    suppressed.current = true;
    setShowCard(false);
    try {
      localStorage.setItem(PWA_DISMISS_KEY, String(Date.now() + PWA_DISMISS_MS));
      sessionStorage.setItem(PWA_SESSION_KEY, "1");
    } catch {
      // ignore
    }
  }, []);

  const install = useCallback(() => {
    setShowCard(false);
    try {
      sessionStorage.setItem(PWA_SESSION_KEY, "1");
    } catch {
      // ignore
    }
    const event = deferred.current;
    if (event) {
      deferred.current = null;
      void event
        .prompt()
        .then(() => event.userChoice)
        .then((choice) => {
          if (choice.outcome === "accepted") setInstalled(true);
        })
        .catch(() => {});
      return;
    }

    const kind = pwaInstallInstruction(
      platform,
      navigator.userAgent,
      navigator.maxTouchPoints ?? 0
    );
    if (kind && kind !== "native") {
      setInstructionKind(kind);
      setInstructionsOpen(true);
    }
  }, [platform]);

  const installAvailable = canShowPwaInstall(enabled, installed, platform);
  const suggestAvailable = canAutoSuggestPwaInstall(
    enabled,
    installed,
    platform,
    typeof navigator !== "undefined" ? navigator.userAgent : "",
    typeof navigator !== "undefined" ? navigator.maxTouchPoints ?? 0 : 0
  );

  const evaluateSuggestion = useCallback(() => {
    if (!suggestAvailable) {
      setShowCard(false);
      return;
    }
    if (!isPwaSuggestionRoute(pathname)) {
      setShowCard(false);
      return;
    }
    if (suppressed.current || readDismissed()) {
      setShowCard(false);
      return;
    }
    if (readSessionSuggested(pathname)) {
      setShowCard(false);
      return;
    }

    let consentStored: string | null = null;
    try {
      consentStored = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    } catch {
      consentStored = null;
    }

    const obstructed =
      document.visibilityState !== "visible" ||
      cookieConsentBlocksPwa(pathname, consentStored) ||
      !!document.querySelector('[data-global-modal-overlay], [aria-modal="true"]');

    if (obstructed) {
      setShowCard(false);
      return;
    }

    setShowCard(true);
    offeredThisMount.current = true;
    if (!shouldSkipSessionGate(pathname)) {
      try {
        sessionStorage.setItem(PWA_SESSION_KEY, "1");
      } catch {
        // ignore
      }
    }
  }, [suggestAvailable, pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone = isStandalone();
    setInstalled(standalone);

    const onBeforeInstall = (e: Event) => {
      if (process.env.NODE_ENV !== "production") return;
      e.preventDefault();
      deferred.current = e as BeforeInstallPromptEvent;
      refreshPlatform();
    };

    const onInstalled = () => {
      deferred.current = null;
      setInstalled(true);
      setShowCard(false);
      setInstructionsOpen(false);
    };

    const onDisplayMode = () => {
      if (isStandalone()) {
        setInstalled(true);
        setShowCard(false);
      }
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener("change", onDisplayMode);

    const isProd = process.env.NODE_ENV === "production";

    void (async () => {
      if (!isProd) {
        await unregisterPwaWorker(PWA_WORKER_PATH);
        refreshPlatform();
        return;
      }

      try {
        const res = await fetch("/api/pwa/config", { cache: "no-store" });
        const config = (await res.json()) as { enabled: boolean; allowLocalhost: boolean };
        const ok = canEnablePwa(config, window.location.hostname, window.location.protocol === "https:");
        if (!ok) {
          await unregisterPwaWorker(PWA_WORKER_PATH);
          setEnabled(false);
          refreshPlatform();
          return;
        }
        setEnabled(true);
        if ("serviceWorker" in navigator) {
          await navigator.serviceWorker.register(PWA_WORKER_PATH, {
            scope: "/",
            updateViaCache: "none",
          });
        }
      } catch {
        setEnabled(false);
      }
      refreshPlatform();
    })();

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      mq.removeEventListener("change", onDisplayMode);
    };
  }, [refreshPlatform]);

  useEffect(() => {
    evaluateSuggestion();

    const onVisibility = () => evaluateSuggestion();
    const onConsent = () => evaluateSuggestion();
    window.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(COOKIE_CONSENT_RESOLVED_EVENT, onConsent);

    const observer = new MutationObserver(() => evaluateSuggestion());
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });

    return () => {
      window.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(COOKIE_CONSENT_RESOLVED_EVENT, onConsent);
      observer.disconnect();
      if (offeredThisMount.current) {
        suppressed.current = true;
      }
    };
  }, [evaluateSuggestion]);

  const value: PwaContextValue = {
    available: installAvailable,
    installed,
    install,
    dismiss,
  };

  return (
    <PwaContext.Provider value={value}>
      {children}
      {showCard ? (
        <div
          role="region"
          aria-label={PWA_COPY.install}
          dir={dir}
          className={cn(
            fixedNoticeHost,
            "rounded-2xl border border-[var(--color-border-subtle)] bg-card p-4 shadow-lg"
          )}
        >
          <div className="flex gap-3">
            <JadeedXBrandIcon className="size-11" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--color-ink)]">{PWA_COPY.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{PWA_COPY.body}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" className="min-h-9" onClick={install}>
                  {PWA_COPY.install}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="min-h-9" onClick={dismiss}>
                  {PWA_COPY.later}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {instructionsOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-instructions-title"
          className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 p-4 sm:items-center"
          onClick={() => setInstructionsOpen(false)}
        >
          <div
            dir={dir}
            className="w-full max-w-sm rounded-2xl bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="pwa-instructions-title" className="text-base font-semibold text-[var(--color-ink)]">
              {PWA_COPY.instructionsTitle}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {instructionCopy(instructionKind)}
            </p>
            <Button
              type="button"
              className="mt-4 w-full min-h-11"
              onClick={() => setInstructionsOpen(false)}
            >
              {PWA_COPY.close}
            </Button>
          </div>
        </div>
      ) : null}
    </PwaContext.Provider>
  );
}

export function PwaInstallButton({
  className,
  onAfterInstall,
}: {
  className?: string;
  onAfterInstall?: () => void;
}) {
  const { available, install } = usePwaInstall();
  if (!available) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={className}
      onClick={() => {
        install();
        onAfterInstall?.();
      }}
    >
      {PWA_COPY.install}
    </Button>
  );
}
