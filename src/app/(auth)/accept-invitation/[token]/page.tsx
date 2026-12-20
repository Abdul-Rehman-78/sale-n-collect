import type { Metadata } from "next";
import { AuthMinimalPage } from "@/components/auth-minimal-page";
import { AuthSplitPage } from "@/components/auth-split-page";
import { InvitationBody } from "@/components/invitation-body";
import { getAcceptInvitationDetails } from "@/actions/invitations";
import { AUTH_DESKTOP_LAYOUT } from "@/lib/auth/auth-layout-mode";

export const metadata: Metadata = {
  title: "Accept invitation",
  description: "Join your company on Amekit Sales and Collect.",
};

export default async function AcceptInvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invitation = await getAcceptInvitationDetails(token);

  const isMinimal = AUTH_DESKTOP_LAYOUT === "minimal";
  const body = invitation.ok ? (
    <InvitationBody
      ok
      token={token}
      email={invitation.email}
      companyName={invitation.companyName}
      expiresAt={invitation.expiresAt}
      desktopMinimal={isMinimal}
    />
  ) : (
    <InvitationBody ok={false} message={invitation.message} desktopMinimal={isMinimal} />
  );

  if (!isMinimal) {
    return <AuthSplitPage panel="invite">{body}</AuthSplitPage>;
  }

  return <AuthMinimalPage panel="invite">{body}</AuthMinimalPage>;
}
