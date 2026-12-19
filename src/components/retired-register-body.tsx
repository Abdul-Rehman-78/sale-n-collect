"use client";

import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { AUTH_LOGOS } from "@/components/auth-invoice-artwork";
import { Button } from "@/components/ui/button";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

/** Shown for old company-registration links, which no longer create tenants. */
export function RetiredRegisterBody({ desktopMinimal = false }: { desktopMinimal?: boolean }) {
  const { copy } = useAuthFlow();
  return (
    <div className="auth-form">
      {desktopMinimal ? (
        <div className="auth-minimal-card-head">
          <Link href="/" className="auth-minimal-logo" aria-label={copy.brand.homeLabel}>
            <Image src={AUTH_LOGOS.cube} alt="" width={56} height={56} unoptimized priority />
          </Link>
          <h1 className="auth-minimal-heading">{copy.retired.title}</h1>
          <p className="auth-minimal-sub">{copy.retired.body}</p>
        </div>
      ) : null}
      <div className="auth-form-header">
        <h1 className="auth-heading">{copy.retired.title}</h1>
        <p className="auth-description">{copy.retired.body}</p>
      </div>
      <Button className="auth-submit" nativeButton={false} render={<Link href="/login" />}>
        {copy.switchLinks.goToSignIn}
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
