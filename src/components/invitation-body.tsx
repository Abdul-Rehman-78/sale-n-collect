"use client";

import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { AcceptInvitationForm } from "@/components/accept-invitation-form";
import { AUTH_LOGOS } from "@/components/auth-invoice-artwork";
import { Button } from "@/components/ui/button";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

export type InvitationBodyProps =
  | { ok: true; token: string; email: string; companyName: string; expiresAt: string; desktopMinimal?: boolean }
  | { ok: false; message: string; desktopMinimal?: boolean };

/** Invitation page body: the join form for a valid link, or the reason it cannot be used. */
export function InvitationBody(props: InvitationBodyProps) {
  const { copy, serverMessage } = useAuthFlow();
  const desktopMinimal = Boolean(props.desktopMinimal);

  if (!props.ok) {
    return (
      <div className="auth-form">
        {desktopMinimal ? (
          <div className="auth-minimal-card-head">
            <Link href="/" className="auth-minimal-logo" aria-label={copy.brand.homeLabel}>
              <Image src={AUTH_LOGOS.cube} alt="" width={56} height={56} unoptimized priority />
            </Link>
            <h1 className="auth-minimal-heading">{copy.invite.unavailableTitle}</h1>
            <p className="auth-minimal-sub">{serverMessage(props.message)}</p>
          </div>
        ) : null}
        <div className="auth-form-header">
          <h1 className="auth-heading">{copy.invite.unavailableTitle}</h1>
          <p className="auth-description">{serverMessage(props.message)}</p>
        </div>
        <Button className="auth-submit" nativeButton={false} render={<Link href="/login" />}>
          {copy.switchLinks.goToSignIn} <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  const [before, after = ""] = copy.invite.joinDescription.split("{date}");
  const [titleBefore, titleAfter = ""] = copy.invite.joinTitle.split("{company}");

  return (
    <div className="auth-form">
      {desktopMinimal ? (
        <div className="auth-minimal-card-head">
          <Link href="/" className="auth-minimal-logo" aria-label={copy.brand.homeLabel}>
            <Image src={AUTH_LOGOS.cube} alt="" width={56} height={56} unoptimized priority />
          </Link>
          <h1 className="auth-minimal-heading">
            {titleBefore}
            {props.companyName}
            {titleAfter}
          </h1>
          <p className="auth-minimal-sub">
            {before}
            <time dateTime={props.expiresAt}>{props.expiresAt.slice(0, 16).replace("T", " ")}</time>
            {after}
          </p>
        </div>
      ) : null}

      <div className="auth-form-header">
        <h1 className="auth-heading">
          {titleBefore}
          {props.companyName}
          {titleAfter}
        </h1>
        <p className="auth-description">
          {before}
          <time dateTime={props.expiresAt}>{props.expiresAt.slice(0, 16).replace("T", " ")}</time>
          {after}
        </p>
      </div>
      <AcceptInvitationForm token={props.token} email={props.email} />
    </div>
  );
}
