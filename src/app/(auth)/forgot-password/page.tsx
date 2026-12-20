import type { Metadata } from "next";
import { AuthMinimalPage } from "@/components/auth-minimal-page";
import { AuthSplitPage } from "@/components/auth-split-page";
import { ForgotPasswordForm } from "@/components/forgot-password-form";
import { AUTH_DESKTOP_LAYOUT } from "@/lib/auth/auth-layout-mode";

export const metadata: Metadata = {
  title: "Reset password",
  description: "Request a password reset link for your Amekit Sales and Collect account.",
};

export default function ForgotPasswordPage() {
  if (AUTH_DESKTOP_LAYOUT === "split") {
    return (
      <AuthSplitPage>
        <ForgotPasswordForm />
      </AuthSplitPage>
    );
  }

  return (
    <AuthMinimalPage>
      <ForgotPasswordForm desktopMinimal />
    </AuthMinimalPage>
  );
}
