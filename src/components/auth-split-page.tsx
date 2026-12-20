"use client";

import { ArrowRight } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { AuthMarketingPanel, type AuthPanelKey } from "@/components/auth-marketing-panel";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";
import { localeToHtmlLang } from "@/lib/i18n/locale";
import "./auth-page.css";

/**
 * Two-column sign-in layout. Copy follows the language toggle in the brand panel.
 * `switchTo` adds the "Not on Amekit Sales and Collect yet? Get access" / "Already have an account? Sign in" link.
 */
export function AuthSplitPage({
  children,
  panel = "login",
  switchTo,
}: {
  children: React.ReactNode;
  panel?: AuthPanelKey;
  switchTo?: "signup" | "login";
}) {
  const { locale, dir, copy } = useAuthFlow();

  const switchPrompt = switchTo === "signup" ? copy.switchLinks.notOnJadeedx : copy.switchLinks.alreadyHaveAccount;
  const switchLabel = switchTo === "signup" ? copy.switchLinks.getAccess : copy.switchLinks.signIn;
  const switchHref = switchTo === "signup" ? "/signup" : "/login";

  const actionLink = switchTo ? (
    <Link href={switchHref} className="auth-top-link">
      {switchLabel}
      <ArrowRight className="size-[15px]" strokeWidth={2.4} aria-hidden="true" />
    </Link>
  ) : null;

  return (
    <div className="auth-page" dir={dir} lang={localeToHtmlLang(locale)} data-auth-flow-root="">
      <AuthMarketingPanel panel={panel} mobileAction={actionLink} />
      <div className="auth-scroll-column">
        {switchTo ? (
          <div className="auth-top-bar">
            {switchPrompt}
            {actionLink}
          </div>
        ) : null}
        <main className="auth-main">{children}</main>
        <footer className="auth-page-footer">
          {switchTo ? (
            <p className="auth-footer-start">
              {switchPrompt} <Link href={switchHref}>{switchLabel}</Link>
            </p>
          ) : null}
          <p className="auth-footer-operator">{copy.brand.operator}</p>
          <p>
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
