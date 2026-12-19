"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { AuthLanguageSwitch, AuthMarketingPanel, type AuthPanelKey } from "@/components/auth-marketing-panel";
import { GridPulse } from "@/components/ui/grid-pulse";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";
import { localeToHtmlLang } from "@/lib/i18n/locale";
import { AUTH_DESKTOP_LAYOUT } from "@/lib/auth/auth-layout-mode";
import "./auth-page.css";
import "./auth-minimal-desktop.css";

export type AuthMinimalBannerKind = "signInRequired" | "resetSuccess";

/**
 * Minimal desktop shell for /login and /signup.
 * Below 1024px it renders the exact same DOM and styles as AuthSplitPage so mobile stays untouched.
 * At >= 1024px it displays the centered white card over a subtle JadeedX-token geometric canvas.
 */
export function AuthMinimalPage({
  children,
  panel = "login",
  switchTo,
  bannerKind,
}: {
  children: React.ReactNode;
  panel?: AuthPanelKey;
  switchTo?: "signup" | "login";
  /** Optional soft status shelf peeking above the top edge of the desktop card. */
  bannerKind?: AuthMinimalBannerKind | null;
}) {
  const { locale, dir, copy } = useAuthFlow();

  const banner =
    bannerKind === "resetSuccess"
      ? { text: copy.login.resetSuccess, tone: "success" as const }
      : bannerKind === "signInRequired"
        ? { text: copy.login.minimalSignInRequired, tone: "info" as const }
        : null;

  const switchPrompt = switchTo === "signup" ? copy.switchLinks.notOnJadeedx : copy.switchLinks.alreadyHaveAccount;
  const switchLabel = switchTo === "signup" ? copy.switchLinks.getAccess : copy.switchLinks.signIn;
  const switchHref = switchTo === "signup" ? "/signup" : "/login";

  const actionLink = switchTo ? (
    <Link href={switchHref} className="auth-top-link">
      {switchLabel}
      <ArrowRight className="size-[15px]" strokeWidth={2.4} aria-hidden="true" />
    </Link>
  ) : null;

  const isMinimalDesktop = AUTH_DESKTOP_LAYOUT === "minimal";

  return (
    <div
      className={isMinimalDesktop ? "auth-page auth-minimal-desktop" : "auth-page"}
      dir={dir}
      lang={localeToHtmlLang(locale)}
      data-auth-flow-root=""
    >
      {isMinimalDesktop ? (
        <>
          <GridPulse className="auth-minimal-bg" interactive={false} reach={0} ambient={0} />
          <Link href="/" className="auth-minimal-back" aria-label={copy.brand.homeLabel}>
            <ArrowLeft className="auth-minimal-back-icon size-[15px]" strokeWidth={2.2} aria-hidden="true" />
            <span>{copy.brand.back}</span>
          </Link>
          <div className="auth-minimal-lang">
            <AuthLanguageSwitch />
          </div>
        </>
      ) : null}

      <AuthMarketingPanel panel={panel} mobileAction={actionLink} />

      <div className="auth-scroll-column">
        {switchTo ? (
          <div className="auth-top-bar">
            {switchPrompt}
            {actionLink}
          </div>
        ) : null}

        {isMinimalDesktop && banner ? (
          <p className="auth-minimal-banner" data-tone={banner.tone ?? "info"} role="status">
            {banner.text}
          </p>
        ) : null}

        <main className="auth-main">{children}</main>

        <footer className="auth-page-footer">
          {switchTo ? (
            <p className="auth-footer-start">
              {switchPrompt} <Link href={switchHref}>{switchLabel}</Link>
            </p>
          ) : null}
          <p className="auth-footer-operator">{copy.brand.operator}</p>
          <p data-grid-avoid>
            {copy.brand.agreePrefix}{" "}
            <Link href="/terms" className="auth-inline-link">
              {copy.brand.terms}
            </Link>{" "}
            {copy.brand.and}{" "}
            <Link href="/privacy" className="auth-inline-link">
              {copy.brand.privacy}
            </Link>
            .
          </p>
        </footer>
      </div>
    </div>
  );
}
