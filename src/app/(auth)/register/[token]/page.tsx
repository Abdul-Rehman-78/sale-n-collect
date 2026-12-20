import type { Metadata } from "next";
import { AuthMinimalPage } from "@/components/auth-minimal-page";
import { AuthSplitPage } from "@/components/auth-split-page";
import { RetiredRegisterBody } from "@/components/retired-register-body";
import { AUTH_DESKTOP_LAYOUT } from "@/lib/auth/auth-layout-mode";

export const metadata: Metadata = {
  title: "Registration link retired",
  description: "This registration flow no longer creates companies on Amekit Sales and Collect.",
};

export default function InvitedRegisterPage() {
  if (AUTH_DESKTOP_LAYOUT === "split") {
    return (
      <AuthSplitPage panel="retired">
        <RetiredRegisterBody />
      </AuthSplitPage>
    );
  }

  return (
    <AuthMinimalPage panel="retired">
      <RetiredRegisterBody desktopMinimal />
    </AuthMinimalPage>
  );
}
