import type { Metadata } from "next";
import { AuthMinimalPage } from "@/components/auth-minimal-page";
import { AuthSplitPage } from "@/components/auth-split-page";
import { LoginForm } from "@/components/login-form";
import { AUTH_DESKTOP_LAYOUT } from "@/lib/auth/auth-layout-mode";
import { redirectIfAuthenticated } from "@/lib/auth/redirect-if-authenticated";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Amekit Sales and Collect for FBR-compliant digital invoicing.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const { next, reset } = await searchParams;
  await redirectIfAuthenticated(next);

  const resetSuccess = reset === "1";

  if (AUTH_DESKTOP_LAYOUT === "split") {
    return (
      <AuthSplitPage panel="login" switchTo="signup">
        <LoginForm next={next} resetSuccess={resetSuccess} />
      </AuthSplitPage>
    );
  }

  return (
    <AuthMinimalPage
      panel="login"
      switchTo="signup"
      bannerKind={resetSuccess ? "resetSuccess" : next ? "signInRequired" : null}
    >
      <LoginForm next={next} resetSuccess={resetSuccess} desktopMinimal />
    </AuthMinimalPage>
  );
}
