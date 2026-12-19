"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";

import { COOKIE_CONSENT_RESOLVED_EVENT, COOKIE_CONSENT_STORAGE_KEY } from "@/lib/pwa/policy";

const CONSENT_KEY = COOKIE_CONSENT_STORAGE_KEY;
const CONSENT_EVENT = "jadeedx-consent-change";
let acceptedInMemory = false;

function subscribeToConsent(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CONSENT_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CONSENT_EVENT, onChange);
  };
}

function hasConsent() {
  if (acceptedInMemory) return true;
  try {
    return Boolean(localStorage.getItem(CONSENT_KEY));
  } catch {
    return false;
  }
}

/** The notice is shown only on the public landing page (`/` logged out, `/welcome`). */
function detectLandingRoot() {
  return Boolean(document.querySelector("[data-landing-root]"));
}

export function CookieConsent() {
  const { t } = useI18n();
  const pathname = usePathname();
  const accepted = useSyncExternalStore(subscribeToConsent, hasConsent, () => true);
  const [onLanding, setOnLanding] = useState(false);

  useLayoutEffect(() => {
    setOnLanding(detectLandingRoot());
  }, [pathname]);

  if (accepted || !onLanding) return null;

  function accept() {
    acceptedInMemory = true;
    try {
      localStorage.setItem(
        CONSENT_KEY,
        JSON.stringify({ essential: true, analytics: false, acceptedAt: new Date().toISOString() })
      );
    } catch {
      // Consent can still be dismissed when the browser blocks local storage.
    }
    window.dispatchEvent(new Event(CONSENT_EVENT));
    window.dispatchEvent(new Event(COOKIE_CONSENT_RESOLVED_EVENT));
  }

  return (
    <div
      role="dialog"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-body"
      className="fixed right-4 bottom-4 z-50 w-[calc(100vw-2rem)] max-w-[300px] rounded-2xl border border-[#E7E5E0] bg-white p-4 text-[#131313] shadow-[0_16px_40px_-16px_rgba(19,19,19,0.28)] sm:right-6 sm:bottom-6 sm:p-5"
      style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <div className="flex items-start gap-3">
        <Image src="/branding/cookie.png" alt="" width={36} height={36} className="size-9 shrink-0" />
        <div className="min-w-0">
          <p id="cookie-consent-title" className="text-sm font-semibold leading-snug">
            {t("landing.refresh.cookiesTitle")}
          </p>
          <p id="cookie-consent-body" className="mt-1 text-xs leading-relaxed text-[#6B6A66]">
            {t("landing.refresh.cookiesBody")}
          </p>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <Link
          href="/privacy"
          className="text-xs font-medium text-[#274B3F] underline-offset-2 hover:underline"
        >
          {t("landing.footer.privacy")}
        </Link>
        <button
          type="button"
          onClick={accept}
          className="h-9 min-w-20 rounded-lg bg-[#274B3F] px-4 text-xs font-semibold text-[#F7FAF3] transition-colors hover:bg-[#1F3B31] active:scale-[0.98]"
        >
          {t("landing.refresh.cookiesAccept")}
        </button>
      </div>
    </div>
  );
}
