"use client";

import { ThemeProvider } from "@/components/theme-provider";
import { LanguageProvider } from "@/components/language-provider";
import { CookieConsent } from "@/components/cookie-consent";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import { Toaster } from "@/components/ui/sonner";
import { LoadingProvider } from "@/components/loading/loading-provider";
import { GlobalLoadingHost } from "@/components/loading/global-loading-host";
import { NavigationConfirmHost } from "@/components/sale-invoice/navigation-confirm-host";
import type { AppLocale } from "@/lib/i18n/locale";

export function Providers({
  children,
  initialLocale = "en",
}: {
  children: React.ReactNode;
  initialLocale?: AppLocale;
}) {
  return (
    <ThemeProvider defaultTheme="light">
      <LoadingProvider>
        <LanguageProvider initialLocale={initialLocale}>
          <PwaProvider>
            {children}
            <CookieConsent />
            <Toaster />
            <GlobalLoadingHost />
            <NavigationConfirmHost />
          </PwaProvider>
        </LanguageProvider>
      </LoadingProvider>
    </ThemeProvider>
  );
}
