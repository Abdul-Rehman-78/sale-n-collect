"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { usePathname, useServerInsertedHTML } from "next/navigation";
import { shouldForceDocumentLtr } from "@/lib/i18n/english-only-routes";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import {
  LOCALE_INIT_SCRIPT,
  LOCALE_STORAGE_KEY,
  applyDocumentLocale,
  isRtlLocale,
  normalizeLocale,
  type AppLocale,
} from "@/lib/i18n/locale";
import { saveUserLocale } from "@/actions/user-locale";
import { waitForLocalePaint } from "@/lib/i18n/locale-transition";
import { createTranslator } from "@/lib/i18n/translate";
import type { TFunction } from "@/lib/i18n/types";

type LanguageContextValue = {
  locale: AppLocale;
  dir: "ltr" | "rtl";
  t: TFunction;
  setLocale: (locale: AppLocale) => void;
  switching: boolean;
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function applyLocaleToDocument(locale: AppLocale, pathname: string | null) {
  if (pathname && shouldForceDocumentLtr(pathname)) {
    const root = document.documentElement;
    root.lang = "en";
    root.dir = "ltr";
    root.dataset.locale = locale;
    return;
  }
  applyDocumentLocale(locale);
}

function readStoredLocale(): AppLocale {
  try {
    return normalizeLocale(localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return "en";
  }
}

export function LanguageProvider({
  children,
  initialLocale = "en",
}: {
  children: ReactNode;
  initialLocale?: AppLocale;
}) {
  useServerInsertedHTML(() => (
    <script dangerouslySetInnerHTML={{ __html: LOCALE_INIT_SCRIPT }} />
  ));

  // Must match SSR (cookie-backed `initialLocale`); localStorage is synced in useEffect.
  const [locale, setLocaleState] = useState<AppLocale>(initialLocale);
  const [ready, setReady] = useState(false);
  const [switching, setSwitching] = useState(false);
  const switchingRef = useRef(false);
  const pathname = usePathname();

  useEffect(() => {
    const stored = readStoredLocale();
    setLocaleState(stored);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    applyLocaleToDocument(locale, pathname);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale, ready, pathname]);

  const setLocale = useCallback(
    (next: AppLocale) => {
      if (next === locale || switchingRef.current) return;
      // Public pages (landing, sign-in flow) switch instantly and have no saved profile to update.
      if (document.querySelector("[data-marketing-root], [data-auth-flow-root]")) {
        applyDocumentLocale(next);
        setLocaleState(next);
        return;
      }
      switchingRef.current = true;
      setSwitching(true);
      setLocaleState(next);
      void saveUserLocale(next).catch(() => {});
    },
    [locale]
  );

  useEffect(() => {
    if (!switching) return;
    let active = true;
    void waitForLocalePaint(locale).finally(() => {
      if (active) { switchingRef.current = false; setSwitching(false); }
    });
    return () => { active = false; };
  }, [locale, switching]);

  const t = useMemo(() => createTranslator(locale), [locale]);
  const dir: "ltr" | "rtl" = isRtlLocale(locale) ? "rtl" : "ltr";

  const value = useMemo(
    () => ({
      locale,
      dir,
      t,
      setLocale,
      switching,
    }),
    [locale, dir, t, setLocale, switching]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
      {switching ? <JadeedXLoader variant="overlay" kind="language" messageKey="loading.changingLanguage" /> : null}
    </LanguageContext.Provider>
  );
}

/** Local copy/direction scope without changing the user's saved UI language. */
export function EnglishOnlyContent({ children }: { children: ReactNode }) {
  const parent = useContext(LanguageContext);
  return <LanguageContext.Provider value={{
    locale: "en", dir: "ltr", t: createTranslator("en"),
    setLocale: parent?.setLocale ?? (() => {}), switching: parent?.switching ?? false,
  }}>{children}</LanguageContext.Provider>;
}

export function useI18n(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    const t = createTranslator("en");
    return {
      locale: "en",
      dir: "ltr",
      t,
      setLocale: () => {},
      switching: false,
    };
  }
  return ctx;
}
