import type { Metadata } from "next";
import { AuthMinimalPage } from "@/components/auth-minimal-page";
import { AuthSplitPage } from "@/components/auth-split-page";
import { GetAccessPanel } from "@/components/get-access-panel";
import { AUTH_DESKTOP_LAYOUT } from "@/lib/auth/auth-layout-mode";

export const metadata: Metadata = {
  title: "Get access",
  description: "Join your company on Amekit Sales and Collect with an invitation, or bring your company onto Amekit Sales and Collect.",
};

export default function SignupPage() {
  if (AUTH_DESKTOP_LAYOUT === "split") {
    return (
      <AuthSplitPage panel="getAccess" switchTo="login">
        <GetAccessPanel />
      </AuthSplitPage>
    );
  }

  return (
    <AuthMinimalPage panel="getAccess" switchTo="login">
      <GetAccessPanel desktopMinimal />
    </AuthMinimalPage>
  );
}
