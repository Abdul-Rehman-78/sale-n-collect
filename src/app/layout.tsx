import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Providers } from "@/components/providers";
import { getSiteUrl } from "@/lib/site";
import { shouldForceDocumentLtr } from "@/lib/i18n/english-only-routes";
import { LOCALE_COOKIE, localeToDir, localeToHtmlLang, normalizeLocale } from "@/lib/i18n/locale";
import { getRequestPathname } from "@/lib/request-pathname";
import "./globals.css";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Amekit Sales and Collect",
    template: "%s | Amekit Sales and Collect",
  },
  description: "FBR-compliant digital invoicing ERP for Pakistani SMEs.",
  applicationName: "Amekit Sales and Collect",
  appleWebApp: {
    capable: true,
    title: "Amekit Sales and Collect",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/icon.svg?v=erp-cube-green-v1", sizes: "any", type: "image/svg+xml" }],
    apple: [{ url: "/apple-icon.png?v=erp-cube-green-v1", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "en_PK",
    url: siteUrl,
    siteName: "Amekit Sales and Collect",
    title: "Amekit Sales and Collect",
    description: "FBR-compliant digital invoicing ERP for Pakistani SMEs.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Amekit Sales and Collect",
    description: "FBR-compliant digital invoicing ERP for Pakistani SMEs.",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#274b3f",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const cookieStore = await cookies();
  const initialLocale = normalizeLocale(cookieStore.get(LOCALE_COOKIE)?.value);
  const pathname = await getRequestPathname();
  const forceLtr = pathname ? shouldForceDocumentLtr(pathname) : false;
  const htmlLang = forceLtr ? "en" : localeToHtmlLang(initialLocale);
  const htmlDir = forceLtr ? "ltr" : localeToDir(initialLocale);

  return (
    <html
      lang={htmlLang}
      dir={htmlDir}
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <body className="min-h-dvh font-sans" suppressHydrationWarning>
        <Providers initialLocale={initialLocale}>{children}</Providers>
      </body>
    </html>
  );
}
